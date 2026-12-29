import {
  ALLOWED_ANALYTICS_EVENTS,
  COUNTRY_CODES,
  EXTERNAL_APIS,
  classifyItemCategory,
  computeMarketFingerprint,
  computeStockFingerprint,
  mergeStockSources,
  normalizeWeav3rPrices,
  resolveCountryCode,
} from '@torn-travel/core';
import type { RawTravelResponse, RawWeav3rResponse } from '@torn-travel/core';

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ADMIN_SECRET?: string;
  TORN_PUBLIC_API_KEY?: string;
  TORN_EXCHANGE_API_KEY?: string;
  ALLOWED_ORIGINS?: string;
  RESEND_API_KEY?: string;
  ALERT_EMAIL_TO?: string;
  ALERT_EMAIL_FROM?: string;
  RAW_RETENTION_DAYS?: string;
  MAX_STOCK_EVENTS?: string;
  RUNS_RETENTION_DAYS?: string;
}

const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT = 'TornTravelPlanner/2.0';
const ALLOWED_EVENT_SET = new Set<string>(ALLOWED_ANALYTICS_EVENTS);
const ALLOWED_COUNTRY_SET = new Set<string>(COUNTRY_CODES);
const ALLOWED_OUTCOMES = new Set(['hit', 'miss_replaced', 'miss_empty', 'partial_split']);
const ALLOWED_STOCK_BUCKETS = new Set(['unknown', '0', '1-25', '26-100', '101-500', '500+']);
const ALLOWED_AGE_BUCKETS = new Set(['unknown', '0-2m', '3-5m', '6-15m', '16m+']);
const ALLOWED_METHODS = new Set(['standard', 'airstrip', 'private', 'business']);
const MAX_TELEMETRY_BYTES = 512;
const MAX_RATE_IPS = 500;
const DB_ALERT_BYTES = 400 * 1024 * 1024; // 400 MB (80% of 500 MB Free Plan)
const ADMIN_TORN_ID = 3815420; // Lithium69
const TOP_TRADERS_COUNT = 20;
const encoder = new TextEncoder();

let stockFailureStreak = 0;
let telemetryHits: number[] = [];
const telemetryHitsByIp = new Map<string, number[]>();
const adminHitsByIp = new Map<string, number[]>();
const lastAlertSentMs: Record<string, number> = {};

function redactSecrets(input: string): string {
  return input
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]')
    .replace(/sb_secret_[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]');
}

async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = a.length ^ b.length;
  for (let i = 0; i < bytesA.length; i++) diff |= bytesA[i] ^ bytesB[i];
  return diff === 0;
}

function allowIpHit(store: Map<string, number[]>, ip: string, limitPerMin: number): boolean {
  const now = Date.now();
  const key = ip.slice(0, 64) || 'unknown';
  if (store.size >= MAX_RATE_IPS && !store.has(key)) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
  const fresh = (store.get(key) ?? []).filter((t) => now - t < 60_000);
  if (fresh.length >= limitPerMin) {
    store.set(key, fresh);
    return false;
  }
  fresh.push(now);
  store.set(key, fresh);
  return true;
}
// Polite 60s caching: skip redundant Supabase RPC writes when upstream feeds haven't changed.
let lastStockFingerprint: string | null = null;
let lastMarketFingerprint: string | null = null;
const etagCache: Record<string, string> = {};

async function fetchJsonWithEtag<T>(url: string): Promise<{ notModified: boolean; data: T | null; ok: boolean; status: number }> {
  const headers: Record<string, string> = {};
  if (etagCache[url]) headers['If-None-Match'] = etagCache[url];
  const res = await fetchWithTimeout(url, { headers });
  if (res.status === 304) return { notModified: true, data: null, ok: true, status: 304 };
  if (!res.ok) return { notModified: false, data: null, ok: false, status: res.status };
  const etag = res.headers.get('ETag');
  if (etag) etagCache[url] = etag;
  return { notModified: false, data: (await res.json()) as T, ok: true, status: res.status };
}

function getSupabaseServerKey(env: Env): string | null {
  return env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || null;
}

function buildSupabaseHeaders(key: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
  };
  if (!key.startsWith('sb_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      headers: { 'User-Agent': USER_AGENT, ...(init.headers ?? {}) },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function callSupabaseRpc<T = unknown>(
  env: Env,
  fnName: string,
  body: Record<string, unknown>,
): Promise<T> {
  const key = getSupabaseServerKey(env);
  if (!key) throw new Error('Missing SUPABASE_SECRET_KEY.');
  const res = await fetchWithTimeout(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: buildSupabaseHeaders(key),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Supabase RPC ${fnName} failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function logPollerError(env: Env, job: string, err: unknown, durationMs: number): Promise<void> {
  const msg = redactSecrets(err instanceof Error ? err.message : String(err));
  try {
    await callSupabaseRpc(env, 'log_poller_error', {
      p_job: job,
      p_error_message: msg.slice(0, 500),
      p_duration_ms: durationMs,
    });
  } catch (logErr) {
    console.error(`Failed to record poller error for ${job}:`, redactSecrets(String(logErr)));
  }
}

async function syncForeignStocks(env: Env) {
  const started = Date.now();
  try {
    const [promSettled, yataSettled] = await Promise.allSettled([
      fetchJsonWithEtag<RawTravelResponse>(EXTERNAL_APIS.PROMBOT_TRAVEL),
      fetchJsonWithEtag<RawTravelResponse>(EXTERNAL_APIS.YATA_TRAVEL),
    ]);
    const promRes = promSettled.status === 'fulfilled' ? promSettled.value : null;
    const yataRes = yataSettled.status === 'fulfilled' ? yataSettled.value : null;
    if (promRes?.notModified && yataRes?.notModified) {
      return { ok: true, skipped: true, reason: 'upstream_304' };
    }
    const promData = promRes?.ok ? promRes.data : null;
    const yataData = yataRes?.ok ? yataRes.data : null;
    if (!promData && !yataData) throw new Error('Both Prombot and YATA travel APIs failed.');
    const merged = mergeStockSources(promData, yataData);
    if (merged.length === 0) throw new Error('Merged stock payload was empty.');
    const fp = computeStockFingerprint(merged);
    if (fp === lastStockFingerprint) {
      return { ok: true, skipped: true, reason: 'unchanged_fingerprint', mergedCount: merged.length };
    }
    const result = await callSupabaseRpc<Record<string, unknown>>(env, 'ingest_stock_snapshot', {
      p_items: merged,
      p_duration_ms: Date.now() - started,
    });
    lastStockFingerprint = fp;
    return { ok: true, mergedCount: merged.length, ...result };
  } catch (err) {
    await logPollerError(env, 'stocks', err, Date.now() - started);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function syncMarketPrices(env: Env) {
  const started = Date.now();
  try {
    const res = await fetchJsonWithEtag<RawWeav3rResponse>(EXTERNAL_APIS.WEAV3R_MARKET);
    if (res.notModified) return { ok: true, skipped: true, reason: 'upstream_304' };
    if (!res.ok || !res.data) throw new Error(`Weav3r HTTP ${res.status}`);
    const normalized = normalizeWeav3rPrices(res.data);
    if (normalized.length === 0) throw new Error('Weav3r returned zero valid items.');
    const fp = computeMarketFingerprint(normalized);
    if (fp === lastMarketFingerprint) {
      return { ok: true, skipped: true, reason: 'unchanged_fingerprint' };
    }
    const result = await callSupabaseRpc<Record<string, unknown>>(env, 'upsert_market_prices', {
      p_items: normalized,
      p_duration_ms: Date.now() - started,
    });
    lastMarketFingerprint = fp;
    return { ok: true, ...result };
  } catch (err) {
    await logPollerError(env, 'market', err, Date.now() - started);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function syncFlightClubPrices(env: Env) {
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(EXTERNAL_APIS.FLIGHTCLUB_ITEMS);
    if (!res.ok) throw new Error(`FlightClub HTTP ${res.status}`);
    const json = (await res.json()) as {
      items?: Array<{ item_id?: number; item_name?: string; fc_value?: number }>;
    };
    const rows = (json.items ?? [])
      .filter((x) => typeof x.item_id === 'number' && x.item_id > 0 && typeof x.fc_value === 'number' && x.fc_value > 0)
      .map((x) => ({
        item_id: x.item_id!,
        item_name: String(x.item_name ?? '').trim() || `Item #${x.item_id}`,
        flightclub_price: Math.round(x.fc_value!),
      }));
    if (rows.length === 0) throw new Error('FlightClub returned zero items.');
    const result = await callSupabaseRpc<Record<string, unknown>>(env, 'upsert_flightclub_prices', {
      p_items: rows,
      p_duration_ms: Date.now() - started,
    });
    return { ok: true, ...result };
  } catch (err) {
    await logPollerError(env, 'flightclub', err, Date.now() - started);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function syncTraderPrices(env: Env) {
  if (!env.TORN_EXCHANGE_API_KEY) {
    return { ok: true, skipped: true, reason: 'TORN_EXCHANGE_API_KEY not configured' };
  }
  const started = Date.now();
  try {
    const k = encodeURIComponent(env.TORN_EXCHANGE_API_KEY);
    const [bestRes, allRes] = await Promise.allSettled([
      fetchWithTimeout(`${EXTERNAL_APIS.TORN_EXCHANGE_ALL_BEST}?key=${k}`),
      fetchWithTimeout(`${EXTERNAL_APIS.TORN_EXCHANGE_ALL_PRICES}?key=${k}`),
    ]);
    const rowsById = new Map<number, { item_id: number; item_name: string; trader_price: number }>();

    if (allRes.status === 'fulfilled' && allRes.value.ok) {
      const j = (await allRes.value.json()) as {
        data?: Array<{ item_id?: number; item_name?: string; te_price?: number }>;
      };
      for (const it of j.data ?? []) {
        if (it.item_id && it.item_id > 0 && it.te_price && it.te_price > 0) {
          rowsById.set(it.item_id, {
            item_id: it.item_id,
            item_name: String(it.item_name ?? '').trim() || `Item #${it.item_id}`,
            trader_price: Math.round(it.te_price),
          });
        }
      }
    }

    if (bestRes.status === 'fulfilled' && bestRes.value.ok) {
      const j = (await bestRes.value.json()) as {
        data?: Record<string, { item?: string; traders?: Array<{ price?: number }> }>;
      };
      for (const [idStr, entry] of Object.entries(j.data ?? {})) {
        const id = Number(idStr);
        // Take the top 20 traders (highest buying prices) and average them — never simple (min+max)/2.
        const topPrices = (entry.traders ?? [])
          .map((t) => Number(t.price))
          .filter((p) => Number.isFinite(p) && p > 0)
          .sort((a, b) => b - a)
          .slice(0, TOP_TRADERS_COUNT);
        if (id > 0 && topPrices.length > 0) {
          const avg = Math.round(topPrices.reduce((a, b) => a + b, 0) / topPrices.length);
          rowsById.set(id, {
            item_id: id,
            item_name: String(entry.item ?? '').trim() || `Item #${id}`,
            trader_price: avg,
          });
        }
      }
    }

    const rows = [...rowsById.values()];
    if (rows.length === 0) throw new Error('Torn Exchange returned zero valid trader prices.');
    const result = await callSupabaseRpc<Record<string, unknown>>(env, 'upsert_trader_prices', {
      p_items: rows,
      p_duration_ms: Date.now() - started,
    });
    return { ok: true, ...result };
  } catch (err) {
    await logPollerError(env, 'traders', err, Date.now() - started);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function syncCityShopPrices(env: Env) {
  if (!env.TORN_PUBLIC_API_KEY) {
    return { ok: true, skipped: true, reason: 'TORN_PUBLIC_API_KEY not configured' };
  }
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(
      `${EXTERNAL_APIS.TORN_API_V2}/torn/items?key=${encodeURIComponent(env.TORN_PUBLIC_API_KEY)}`,
    );
    if (!res.ok) throw new Error(`Torn items HTTP ${res.status}`);
    const json = (await res.json()) as {
      items?: Array<{
        id?: number;
        name?: string;
        value?: { shops?: Array<{ country?: string; shop?: string; sell_price?: number | null }> };
      }>;
      error?: { error?: string };
    };
    if (json.error) throw new Error(json.error.error || 'Torn items API error');
    const cityRows: Array<{
      item_id: number;
      item_name: string;
      city_shop_price: number | null;
      city_shop_name: string | null;
      city_buy_price: number | null;
      city_buy_shop_name: string | null;
    }> = [];
    const foreignRows: Array<{
      country_code: string;
      item_id: number;
      item_name: string;
      category: string;
      shop_name: string;
      is_black_market: boolean;
      buy_price: number | null;
      sell_price: number;
    }> = [];
    for (const it of json.items ?? []) {
      if (!it.id || it.id <= 0) continue;
      const itemName = String(it.name ?? '').trim() || `Item #${it.id}`;
      const shops = (it.value?.shops ?? []) as Array<{
        country?: string;
        shop?: string;
        buy_price?: number | null;
        sell_price?: number | null;
      }>;
      const tornSell = shops.find(
        (s) => s.country === 'Torn' && typeof s.sell_price === 'number' && s.sell_price > 0,
      );
      const tornBuy = shops.find(
        (s) => s.country === 'Torn' && typeof s.buy_price === 'number' && s.buy_price > 0,
      );
      if (tornSell || tornBuy) {
        cityRows.push({
          item_id: it.id,
          item_name: itemName,
          city_shop_price: tornSell?.sell_price ? Math.round(tornSell.sell_price) : null,
          city_shop_name: tornSell?.shop || null,
          city_buy_price: tornBuy?.buy_price ? Math.round(tornBuy.buy_price) : null,
          city_buy_shop_name: tornBuy?.shop || null,
        });
      }
      const cat = classifyItemCategory(it.id);
      for (const s of shops) {
        if (s.country === 'Torn' || !s.sell_price || s.sell_price <= 0) continue;
        const cc = resolveCountryCode(s.country);
        if (!cc) continue;
        foreignRows.push({
          country_code: cc,
          item_id: it.id,
          item_name: itemName,
          category: cat,
          shop_name: s.shop || 'Shop',
          is_black_market: s.shop === 'Black Market',
          buy_price: s.buy_price && s.buy_price > 0 ? Math.round(s.buy_price) : null,
          sell_price: Math.round(s.sell_price),
        });
      }
    }
    if (cityRows.length === 0 && foreignRows.length === 0) {
      throw new Error('Torn items returned zero shop records.');
    }
    const elapsed = Date.now() - started;
    const [cityResult, foreignResult] = await Promise.all([
      cityRows.length > 0
        ? callSupabaseRpc<Record<string, unknown>>(env, 'upsert_city_shop_prices', {
            p_items: cityRows,
            p_duration_ms: elapsed,
          })
        : Promise.resolve({ upserted: 0 }),
      foreignRows.length > 0
        ? callSupabaseRpc<Record<string, unknown>>(env, 'upsert_foreign_shop_prices', {
            p_items: foreignRows,
            p_duration_ms: elapsed,
          })
        : Promise.resolve({ upserted: 0 }),
    ]);
    return { ok: true, cityShop: cityResult, foreignShop: foreignResult };
  } catch (err) {
    await logPollerError(env, 'cityshop', err, Date.now() - started);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function runRetentionPrune(env: Env) {
  const started = Date.now();
  try {
    const result = await callSupabaseRpc<Record<string, unknown>>(env, 'prune_stock_history', {
      p_raw_days: Number(env.RAW_RETENTION_DAYS ?? 60) || 60,
      p_max_events: Number(env.MAX_STOCK_EVENTS ?? 2_500_000) || 2_500_000,
      p_runs_days: Number(env.RUNS_RETENTION_DAYS ?? 3) || 3,
    });
    return { ok: true, ...result };
  } catch (err) {
    await logPollerError(env, 'prune', err, Date.now() - started);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function sendEmailAlert(env: Env, kind: string, subject: string, text: string): Promise<void> {
  if (!env.RESEND_API_KEY || !env.ALERT_EMAIL_TO) return;
  const now = Date.now();
  if (lastAlertSentMs[kind] && now - lastAlertSentMs[kind] < 3_600_000) return;
  lastAlertSentMs[kind] = now;
  try {
    const res = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.ALERT_EMAIL_FROM || 'torn.travel Alerts <onboarding@resend.dev>',
        to: [env.ALERT_EMAIL_TO],
        subject: `[torn.travel] ${subject}`,
        text,
      }),
    });
    if (!res.ok) {
      console.error(JSON.stringify({ event: 'alert_email_failed', status: res.status }));
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'alert_email_error', error: String(err) }));
  }
}

function isAllowedOrigin(origin: string | null, env: Env): boolean {
  if (!origin) return false;
  if (origin === 'http://localhost:3005' || origin === 'http://localhost:3000') return true;
  if (/^https:\/\/torn-travel-free(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) return true;
  if (env.ALLOWED_ORIGINS) {
    const list = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim().replace(/\/$/, ''));
    if (list.includes(origin.replace(/\/$/, ''))) return true;
  }
  return false;
}

function corsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin ?? '',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
}

function allowTelemetryHit(ip: string): boolean {
  const now = Date.now();
  telemetryHits = telemetryHits.filter((t) => now - t < 60_000);
  if (telemetryHits.length >= 120) return false;
  if (!allowIpHit(telemetryHitsByIp, ip, 30)) return false;
  telemetryHits.push(now);
  return true;
}

async function handleTelemetry(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (!isAllowedOrigin(origin, env)) {
    return new Response(null, { status: 403 });
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: corsHeaders(origin) });
  }
  const clientIp = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!allowTelemetryHit(clientIp)) {
    return new Response(null, { status: 429, headers: corsHeaders(origin) });
  }
  const declaredLen = Number(request.headers.get('Content-Length') ?? 0);
  if (declaredLen > MAX_TELEMETRY_BYTES) {
    return new Response(null, { status: 413, headers: corsHeaders(origin) });
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return new Response(null, { status: 400, headers: corsHeaders(origin) });
  }
  const rawByteLen = encoder.encode(rawText).byteLength;
  if (rawByteLen === 0 || rawByteLen > MAX_TELEMETRY_BYTES) {
    return new Response(null, { status: 413, headers: corsHeaders(origin) });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return new Response(null, { status: 400, headers: corsHeaders(origin) });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return new Response(null, { status: 400, headers: corsHeaders(origin) });
  }

  try {
    if (body.kind === 'event') {
      const eventName = typeof body.eventName === 'string' ? body.eventName : '';
      if (!ALLOWED_EVENT_SET.has(eventName)) {
        return new Response(null, { status: 400, headers: corsHeaders(origin) });
      }
      const variant =
        typeof body.variant === 'string' ? body.variant.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 32) : '';
      await callSupabaseRpc(env, 'increment_analytics_event', {
        p_event_name: eventName,
        p_variant: variant,
      });
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (body.kind === 'trip_outcome') {
      const cc = typeof body.countryCode === 'string' ? body.countryCode : '';
      const suggested = Number(body.suggestedItemId);
      const actualRaw = body.actualItemId === null || body.actualItemId === undefined ? null : Number(body.actualItemId);
      const outcome = typeof body.outcome === 'string' ? body.outcome : '';
      const stockBucket = typeof body.predictedStockBucket === 'string' ? body.predictedStockBucket : 'unknown';
      const ageBucket = typeof body.dataAgeBucket === 'string' ? body.dataAgeBucket : 'unknown';
      const mode = body.plannerMode === 'beta' ? 'beta' : body.plannerMode === 'classic' ? 'classic' : '';
      const method = typeof body.travelMethod === 'string' ? body.travelMethod : '';
      const timeIso = typeof body.timeBucketIso === 'string' ? body.timeBucketIso : '';
      const timeMs = Date.parse(timeIso);

      if (
        !ALLOWED_COUNTRY_SET.has(cc) ||
        !Number.isInteger(suggested) || suggested <= 0 || suggested >= 100000 ||
        (actualRaw !== null && (!Number.isInteger(actualRaw) || actualRaw <= 0 || actualRaw >= 100000)) ||
        !ALLOWED_OUTCOMES.has(outcome) ||
        !ALLOWED_STOCK_BUCKETS.has(stockBucket) ||
        !ALLOWED_AGE_BUCKETS.has(ageBucket) ||
        !mode ||
        !ALLOWED_METHODS.has(method) ||
        !Number.isFinite(timeMs)
      ) {
        return new Response(null, { status: 400, headers: corsHeaders(origin) });
      }

      await callSupabaseRpc(env, 'record_trip_outcome', {
        p_country_code: cc,
        p_suggested_item_id: suggested,
        p_actual_item_id: actualRaw,
        p_outcome: outcome,
        p_predicted_stock_bucket: stockBucket,
        p_data_age_bucket: ageBucket,
        p_planner_mode: mode,
        p_travel_method: method,
        p_time_bucket: new Date(Math.floor(timeMs / 900_000) * 900_000).toISOString(),
      });
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    return new Response(null, { status: 400, headers: corsHeaders(origin) });
  } catch (err) {
    console.error(JSON.stringify({ event: 'telemetry_rpc_error', error: String(err).slice(0, 200) }));
    return new Response(null, { status: 500, headers: corsHeaders(origin) });
  }
}

async function callSupabaseGet<T = unknown>(env: Env, pathAndQuery: string): Promise<T> {
  const key = getSupabaseServerKey(env);
  if (!key) throw new Error('Missing SUPABASE_SECRET_KEY.');
  const res = await fetchWithTimeout(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${pathAndQuery}`, {
    method: 'GET',
    headers: buildSupabaseHeaders(key),
  });
  if (!res.ok) {
    throw new Error(`Supabase GET ${pathAndQuery} failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

function adminCorsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin ?? '',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Torn-Api-Key',
    'Access-Control-Max-Age': '3600',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
}

/**
 * Verifies the caller's Torn API key directly with api.torn.com (never logged or stored)
 * and restricts access strictly to Lithium69 (player_id === 3815420).
 */
async function handleAdminSummary(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (!isAllowedOrigin(origin, env)) {
    return new Response(null, { status: 403 });
  }
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: adminCorsHeaders(origin) });
  }
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: adminCorsHeaders(origin) });
  }
  const clientIp = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!allowIpHit(adminHitsByIp, clientIp, 15)) {
    return Response.json({ error: 'Too many requests.' }, { status: 429, headers: adminCorsHeaders(origin) });
  }

  const tornKey = (request.headers.get('X-Torn-Api-Key') ?? '').trim();
  if (!tornKey || tornKey.length < 8) {
    return Response.json({ error: 'Missing Torn API key.' }, { status: 401, headers: adminCorsHeaders(origin) });
  }

  try {
    const basicRes = await fetchWithTimeout(
      `${EXTERNAL_APIS.TORN_API_V1}/user/?selections=basic&key=${encodeURIComponent(tornKey)}`,
    );
    if (!basicRes.ok) {
      return Response.json({ error: 'Failed to verify key with Torn.' }, { status: 502, headers: adminCorsHeaders(origin) });
    }
    const basic = (await basicRes.json()) as { player_id?: number; name?: string; error?: { error?: string } };
    if (basic.error) {
      return Response.json({ error: basic.error.error || 'Invalid Torn API key.' }, { status: 401, headers: adminCorsHeaders(origin) });
    }
    if (Number(basic.player_id) !== ADMIN_TORN_ID) {
      return Response.json({ error: 'Forbidden — admin access restricted.' }, { status: 403, headers: adminCorsHeaders(origin) });
    }

    const sinceDay = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const [dbHealth, analytics, accuracy, restockStats, itemsList, shadowScores, stockCyclesRows] = await Promise.all([
      callSupabaseRpc<Record<string, unknown>>(env, 'get_db_health', {}),
      callSupabaseGet<Array<{ day: string; event_name: string; variant: string; hit_count: number }>>(
        env,
        `analytics_daily_events?day=gte.${sinceDay}&order=day.desc,hit_count.desc&limit=500`,
      ),
      callSupabaseGet<Array<Record<string, unknown>>>(env, 'v_prediction_accuracy?limit=200'),
      callSupabaseGet<Array<{
        country_code: string;
        item_id: number;
        restock_samples: number;
        cycle_samples: number;
        avg_restock_qty: number;
        avg_restock_interval_min: number | null;
        restock_interval_stddev_min: number | null;
        avg_stock_duration_min: number | null;
        avg_drain_per_min: number;
        confidence: number;
        predicted_next_restock_at: string | null;
        oos_cooldown_p20_min?: number | null;
        oos_cooldown_p50_min?: number | null;
        oos_cooldown_p80_min?: number | null;
        oos_cooldown_mad_min?: number | null;
        oos_samples?: number;
        peak_p90_qty?: number | null;
        restock_qty_censored?: boolean;
        model_mae_min?: number | null;
        interval_mae_min?: number | null;
        prombot_mae_min?: number | null;
        prombot_blend_weight?: number;
        weibull_shape_k?: number | null;
        weibull_scale_lam?: number | null;
        conformal_q_low_min?: number | null;
        conformal_q_high_min?: number | null;
        conformal_coverage_pct?: number | null;
        ewma_drain_ratio?: number | null;
      }>>(
        env,
        'stock_restock_stats?order=oos_samples.desc,cycle_samples.desc&limit=500',
      ),
      callSupabaseGet<Array<{ id: number; name: string }>>(env, 'items?select=id,name&limit=1000'),
      callSupabaseGet<Array<{
        v2_err_min: number | null;
        v1_err_min: number | null;
        prombot_err_min: number | null;
      }>>(
        env,
        `prediction_shadow_scores?select=v2_err_min,v1_err_min,prombot_err_min&recorded_at=gte.${new Date(Date.now() - 14 * 86_400_000).toISOString()}&limit=2000`,
      ).catch(() => []),
      callSupabaseGet<Array<{ restock_at: string }>>(env, 'stock_cycles?select=restock_at&limit=5000').catch(() => []),
    ]);

    const aggErr = (vals: Array<number | null>) => {
      const clean = vals.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      if (clean.length === 0) return { count: 0, maeMin: null, hit5mPct: null, hit10mPct: null };
      const maeMin = Math.round((clean.reduce((a, b) => a + b, 0) / clean.length) * 100) / 100;
      const hit5mPct = Math.round((clean.filter((v) => v <= 5).length / clean.length) * 100);
      const hit10mPct = Math.round((clean.filter((v) => v <= 10).length / clean.length) * 100);
      return { count: clean.length, maeMin, hit5mPct, hit10mPct };
    };
    const safeShadowScores = Array.isArray(shadowScores) ? shadowScores : [];
    const shadowLeaderboard = {
      semiMarkovV2: aggErr(safeShadowScores.map((s) => s.v2_err_min)),
      legacyIntervalV1: aggErr(safeShadowScores.map((s) => s.v1_err_min)),
      prombot: aggErr(safeShadowScores.map((s) => s.prombot_err_min)),
    };

    const nameMap = new Map(itemsList.map((i) => [i.id, i.name]));
    const conformalSamples = restockStats
      .map((rs) => rs.conformal_coverage_pct)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const v3Models = {
      stockCyclesCount: Array.isArray(stockCyclesRows) ? stockCyclesRows.length : 0,
      weibullCalibratedItems: restockStats.filter((rs) => rs.weibull_shape_k !== null && rs.weibull_shape_k !== undefined).length,
      conformalCalibratedItems: conformalSamples.length,
      avgConformalCoveragePct:
        conformalSamples.length > 0
          ? Math.round((conformalSamples.reduce((a, b) => a + b, 0) / conformalSamples.length) * 10) / 10
          : null,
    };
    const velocity = restockStats.map((rs) => {
      const avgInt = rs.avg_restock_interval_min;
      const std = rs.restock_interval_stddev_min;
      const cv = avgInt && avgInt > 0 && std !== null ? std / avgInt : null;
      const sampleFactor = Math.min(1, (rs.cycle_samples || 0) / 10);
      const stability = cv !== null ? Math.max(0.25, Math.min(1, 1 - cv * 0.65)) : 0.5;
      const calibratedConf = Math.round(sampleFactor * stability * 100) / 100;
      return {
        ...rs,
        item_name: nameMap.get(rs.item_id) ?? `#${rs.item_id}`,
        category: classifyItemCategory(rs.item_id),
        calibrated_confidence: calibratedConf,
      };
    });

    return Response.json(
      {
        admin: { playerId: basic.player_id, name: basic.name },
        generatedAtIso: new Date().toISOString(),
        dbHealth,
        analytics,
        accuracy,
        shadowLeaderboard,
        v3Models,
        velocity,
      },
      { headers: { ...adminCorsHeaders(origin), 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const safeMsg = redactSecrets(String(err)).slice(0, 200);
    console.error(JSON.stringify({ event: 'admin_summary_error', error: safeMsg }));
    return Response.json({ error: 'Internal admin summary error.' }, { status: 500, headers: adminCorsHeaders(origin) });
  }
}

export default {
  async scheduled(event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    if (!env.SUPABASE_URL || !getSupabaseServerKey(env)) {
      console.error(JSON.stringify({ event: 'missing_env' }));
      return;
    }
    const scheduledDate = new Date(event.scheduledTime);
    const minute = scheduledDate.getUTCMinutes();
    const hour = scheduledDate.getUTCHours();

    const stockPromise = syncForeignStocks(env);
    const tasks: Array<Promise<unknown>> = [stockPromise];
    if (minute % 10 === 0) tasks.push(syncMarketPrices(env));
    if (minute % 30 === 0) {
      tasks.push(syncFlightClubPrices(env));
      tasks.push(syncTraderPrices(env));
    }
    if (hour === 0 && minute === 15) tasks.push(syncCityShopPrices(env));
    if (hour === 3 && minute === 27) tasks.push(runRetentionPrune(env));

    const results = await Promise.all(tasks);
    const stockRes = (await stockPromise) as { ok?: boolean; error?: string };
    if (stockRes?.ok) {
      stockFailureStreak = 0;
    } else {
      stockFailureStreak += 1;
      if (stockFailureStreak >= 3) {
        await sendEmailAlert(
          env,
          'stocks_down',
          `Stock poller failing (${stockFailureStreak}× streak)`,
          `torn-poller-cloudflare failed ${stockFailureStreak} consecutive stock syncs.\nLast error: ${stockRes?.error ?? 'unknown'}\nTime: ${scheduledDate.toISOString()}`,
        );
      }
    }

    if (minute === 42) {
      try {
        const health = await callSupabaseRpc<{ db_bytes?: number }>(env, 'get_db_health', {});
        const dbBytes = Number(health?.db_bytes ?? 0);
        if (dbBytes > DB_ALERT_BYTES) {
          const mb = (dbBytes / (1024 * 1024)).toFixed(1);
          await sendEmailAlert(
            env,
            'db_high',
            `Supabase DB at ${mb} MB (> 400 MB)`,
            `torn-travel-db reached ${mb} MB of the 500 MB Free Plan limit at ${scheduledDate.toISOString()}. Check prune_stock_history() and stock_events retention.`,
          );
        }
      } catch (err) {
        console.error(JSON.stringify({ event: 'db_health_check_error', error: String(err).slice(0, 200) }));
      }
    }

    console.log(
      JSON.stringify({ event: 'worker_cycle_complete', scheduledAt: scheduledDate.toISOString(), results }),
    );
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/telemetry') {
      return handleTelemetry(request, env);
    }
    if (url.pathname === '/admin/summary') {
      return handleAdminSummary(request, env);
    }

    if (url.pathname === '/health' || url.pathname === '/') {
      const activeKey = getSupabaseServerKey(env);
      return Response.json({
        service: 'torn-poller-cloudflare',
        status: 'ok',
        configured: Boolean(env.SUPABASE_URL && activeKey),
        keyFormat: activeKey ? (activeKey.startsWith('sb_') ? 'sb_secret' : 'legacy_jwt') : 'missing',
        retention: {
          rawDays: Number(env.RAW_RETENTION_DAYS ?? 60),
          maxEvents: Number(env.MAX_STOCK_EVENTS ?? 2_500_000),
          runsDays: Number(env.RUNS_RETENTION_DAYS ?? 3),
        },
        pricing: {
          marketEveryMin: 10,
          bazaarEveryMin: 10,
          flightClubEveryMin: 30,
          tradersEnabled: Boolean(env.TORN_EXCHANGE_API_KEY),
          cityShopDailyEnabled: Boolean(env.TORN_PUBLIC_API_KEY),
        },
        telemetryEnabled: true,
        alertsEnabled: Boolean(env.RESEND_API_KEY && env.ALERT_EMAIL_TO),
      });
    }

    if (url.pathname === '/trigger') {
      if (!env.ADMIN_SECRET) {
        return Response.json({ error: 'ADMIN_SECRET not configured; manual trigger disabled.' }, { status: 403 });
      }
      const authHeader = request.headers.get('Authorization') ?? '';
      if (!(await timingSafeEqual(authHeader, `Bearer ${env.ADMIN_SECRET}`))) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const job = url.searchParams.get('job') ?? 'stocks';
      if (job === 'stocks') return Response.json(await syncForeignStocks(env));
      if (job === 'market') return Response.json(await syncMarketPrices(env));
      if (job === 'flightclub') return Response.json(await syncFlightClubPrices(env));
      if (job === 'traders') return Response.json(await syncTraderPrices(env));
      if (job === 'cityshop') return Response.json(await syncCityShopPrices(env));
      if (job === 'prune') return Response.json(await runRetentionPrune(env));
      return Response.json({ error: 'Unknown job' }, { status: 400 });
    }

    return Response.json({ error: 'Not found' }, { status: 404 });
  },
};
