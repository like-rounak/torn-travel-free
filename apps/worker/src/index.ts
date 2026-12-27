import {
  EXTERNAL_APIS,
  classifyItemCategory,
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
  RAW_RETENTION_DAYS?: string;
  MAX_STOCK_EVENTS?: string;
  RUNS_RETENTION_DAYS?: string;
}

const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT = 'TornTravelPlanner/2.0';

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
  const msg = err instanceof Error ? err.message : String(err);
  try {
    await callSupabaseRpc(env, 'log_poller_error', {
      p_job: job,
      p_error_message: msg.slice(0, 500),
      p_duration_ms: durationMs,
    });
  } catch (logErr) {
    console.error(`Failed to record poller error for ${job}:`, logErr);
  }
}

async function syncForeignStocks(env: Env) {
  const started = Date.now();
  try {
    const [promSettled, yataSettled] = await Promise.allSettled([
      fetchWithTimeout(EXTERNAL_APIS.PROMBOT_TRAVEL),
      fetchWithTimeout(EXTERNAL_APIS.YATA_TRAVEL),
    ]);
    const promData =
      promSettled.status === 'fulfilled' && promSettled.value.ok
        ? ((await promSettled.value.json()) as RawTravelResponse)
        : null;
    const yataData =
      yataSettled.status === 'fulfilled' && yataSettled.value.ok
        ? ((await yataSettled.value.json()) as RawTravelResponse)
        : null;
    if (!promData && !yataData) throw new Error('Both Prombot and YATA travel APIs failed.');
    const merged = mergeStockSources(promData, yataData);
    if (merged.length === 0) throw new Error('Merged stock payload was empty.');
    const result = await callSupabaseRpc<Record<string, unknown>>(env, 'ingest_stock_snapshot', {
      p_items: merged,
      p_duration_ms: Date.now() - started,
    });
    return { ok: true, mergedCount: merged.length, ...result };
  } catch (err) {
    await logPollerError(env, 'stocks', err, Date.now() - started);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function syncMarketPrices(env: Env) {
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(EXTERNAL_APIS.WEAV3R_MARKET);
    if (!res.ok) throw new Error(`Weav3r HTTP ${res.status}`);
    const normalized = normalizeWeav3rPrices((await res.json()) as RawWeav3rResponse);
    if (normalized.length === 0) throw new Error('Weav3r returned zero valid items.');
    const result = await callSupabaseRpc<Record<string, unknown>>(env, 'upsert_market_prices', {
      p_items: normalized,
      p_duration_ms: Date.now() - started,
    });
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
        const prices = (entry.traders ?? [])
          .map((t) => Number(t.price))
          .filter((p) => Number.isFinite(p) && p > 0);
        if (id > 0 && prices.length > 0) {
          const avg = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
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
      p_raw_days: Number(env.RAW_RETENTION_DAYS ?? 30) || 30,
      p_max_events: Number(env.MAX_STOCK_EVENTS ?? 1_500_000) || 1_500_000,
      p_runs_days: Number(env.RUNS_RETENTION_DAYS ?? 3) || 3,
    });
    return { ok: true, ...result };
  } catch (err) {
    await logPollerError(env, 'prune', err, Date.now() - started);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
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

    const tasks: Array<Promise<unknown>> = [syncForeignStocks(env)];
    if (minute % 10 === 0) tasks.push(syncMarketPrices(env));
    if (minute % 30 === 0) {
      tasks.push(syncFlightClubPrices(env));
      tasks.push(syncTraderPrices(env));
    }
    if (hour === 0 && minute === 15) tasks.push(syncCityShopPrices(env));
    if (hour === 3 && minute === 27) tasks.push(runRetentionPrune(env));

    const results = await Promise.all(tasks);
    console.log(
      JSON.stringify({ event: 'worker_cycle_complete', scheduledAt: scheduledDate.toISOString(), results }),
    );
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health' || url.pathname === '/') {
      const activeKey = getSupabaseServerKey(env);
      return Response.json({
        service: 'torn-poller-cloudflare',
        status: 'ok',
        configured: Boolean(env.SUPABASE_URL && activeKey),
        keyFormat: activeKey ? (activeKey.startsWith('sb_') ? 'sb_secret' : 'legacy_jwt') : 'missing',
        retention: {
          rawDays: Number(env.RAW_RETENTION_DAYS ?? 30),
          maxEvents: Number(env.MAX_STOCK_EVENTS ?? 1_500_000),
          runsDays: Number(env.RUNS_RETENTION_DAYS ?? 3),
        },
        pricing: {
          marketEveryMin: 10,
          bazaarEveryMin: 10,
          flightClubEveryMin: 30,
          tradersEnabled: Boolean(env.TORN_EXCHANGE_API_KEY),
          cityShopDailyEnabled: Boolean(env.TORN_PUBLIC_API_KEY),
        },
      });
    }

    if (url.pathname === '/trigger') {
      if (!env.ADMIN_SECRET) {
        return Response.json({ error: 'ADMIN_SECRET not configured; manual trigger disabled.' }, { status: 403 });
      }
      if (request.headers.get('Authorization') !== `Bearer ${env.ADMIN_SECRET}`) {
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
