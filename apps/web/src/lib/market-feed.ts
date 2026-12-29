import {
  BCT_ITEM_ID,
  COUNTRY_MAP,
  DEFAULT_BCT_PRICE,
  EXTERNAL_APIS,
  mergeStockSources,
  normalizeWeav3rPrices,
  type CountryCode,
  type DemandDowHourProfile,
  type DemandHourProfileMap,
  type ForeignSellCatalogItem,
  type RawTravelResponse,
  type RawWeav3rResponse,
  type TravelMarketItem,
} from '@torn-travel/core';
import { getSupabasePublicServer } from './supabase-server';

export interface MarketFeedResult {
  items: TravelMarketItem[];
  foreignCatalog: ForeignSellCatalogItem[];
  demandHourProfile?: DemandHourProfileMap | null;
  demandDowHourProfile?: DemandDowHourProfile | null;
  bctPrice: number;
  source: 'supabase' | 'live-fallback';
  fetchedAtIso: string;
  etag?: string;
  notice?: string;
}

function roundNum(val: unknown, decimals = 3): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function optRoundNum(val: unknown, decimals = 3): number | null {
  if (val === null || val === undefined) return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

/** Deterministic FNV-1a weak ETag fingerprint over mutable stock/price/model state (ignores fetchedAtIso). */
function computeFeedEtag(feed: Omit<MarketFeedResult, 'etag'>): string {
  let h = 0x811c9dc5;
  const feedStr = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  feedStr(`${feed.source}|${feed.bctPrice}|${feed.items.length}|${feed.foreignCatalog.length}|`);
  for (const it of feed.items) {
    feedStr(
      `${it.country_code}:${it.item_id}:${it.stock}:${it.cost}:${it.market_price ?? ''}:${it.bazaar_average ?? ''}:${it.trader_price ?? ''}:${it.flightclub_price ?? ''}:${it.ewma_drain_ratio ?? ''}:${it.weibull_shape_k ?? ''}|`,
    );
  }
  for (const fc of feed.foreignCatalog) {
    feedStr(`${fc.country_code}:${fc.item_id}:${fc.live_cost ?? ''}:${fc.market_price ?? ''}|`);
  }
  return `W/"${(h >>> 0).toString(36)}-${feed.items.length}"`;
}

async function fetchLiveFallback(notice?: string): Promise<MarketFeedResult> {
  const headers = { 'User-Agent': 'TornTravelPlanner/2.0' };
  const [promRes, yataRes, weavRes] = await Promise.allSettled([
    fetch(EXTERNAL_APIS.PROMBOT_TRAVEL, { headers, next: { revalidate: 60 } }),
    fetch(EXTERNAL_APIS.YATA_TRAVEL, { headers, next: { revalidate: 60 } }),
    fetch(EXTERNAL_APIS.WEAV3R_MARKET, { headers, next: { revalidate: 300 } }),
  ]);

  const promJson =
    promRes.status === 'fulfilled' && promRes.value.ok
      ? ((await promRes.value.json()) as RawTravelResponse)
      : null;
  const yataJson =
    yataRes.status === 'fulfilled' && yataRes.value.ok
      ? ((await yataRes.value.json()) as RawTravelResponse)
      : null;
  const weavJson =
    weavRes.status === 'fulfilled' && weavRes.value.ok
      ? ((await weavRes.value.json()) as RawWeav3rResponse)
      : null;

  const merged = mergeStockSources(promJson, yataJson);
  const prices = normalizeWeav3rPrices(weavJson);
  const priceMap = new Map(prices.map((p) => [p.item_id, p]));
  const bct = priceMap.get(BCT_ITEM_ID);
  const bctPrice = bct?.market_price ?? bct?.bazaar_average ?? DEFAULT_BCT_PRICE;
  const nowIso = new Date().toISOString();

  const items: TravelMarketItem[] = merged
    .map((s): TravelMarketItem | null => {
      const country = COUNTRY_MAP.get(s.country_code);
      if (!country) return null;
      const mp = priceMap.get(s.item_id);
      return {
        country_code: s.country_code,
        country_name: country.name,
        country_short_name: country.shortName,
        country_tier: country.tier,
        flag_emoji: '',
        standard_min: country.flightMinutes.standard,
        airstrip_min: country.flightMinutes.airstrip,
        private_min: country.flightMinutes.private,
        business_min: country.flightMinutes.business,
        flight_fee: country.flightFee,
        country_sort_order: country.sortOrder,
        item_id: s.item_id,
        item_name: s.item_name,
        category: s.category,
        is_contraband: s.is_contraband,
        stock: s.stock,
        cost: s.cost,
        source: s.source,
        source_updated_at: s.source_updated_at,
        next_restock_at: s.next_restock_at,
        last_changed_at: nowIso,
        stock_updated_at: nowIso,
        market_price: mp?.market_price ?? null,
        bazaar_average: mp?.bazaar_average ?? null,
        lowest_price: mp?.lowest_price ?? null,
        total_bazaars: mp?.total_bazaars ?? 0,
        price_updated_at: nowIso,
        avg_drain_per_min: 0,
        avg_restock_qty: 0,
        avg_restock_interval_min: null,
        last_restock_at: null,
        last_sellout_at: null,
        predicted_next_restock_at: s.next_restock_at,
        predicted_sellout_at: null,
        restock_samples: 0,
        drain_samples: 0,
        confidence: s.next_restock_at ? 0.35 : 0,
      };
    })
    .filter((x): x is TravelMarketItem => x !== null);

  const base: Omit<MarketFeedResult, 'etag'> = {
    items,
    foreignCatalog: [],
    bctPrice,
    source: 'live-fallback',
    fetchedAtIso: nowIso,
    notice,
  };
  return { ...base, etag: computeFeedEtag(base) };
}

const SUPABASE_CACHE_TTL_MS = 20_000;
const FALLBACK_CACHE_TTL_MS = 10_000;

let cachedFeed: { value: MarketFeedResult; expiresAt: number } | null = null;
let inflightFeed: Promise<MarketFeedResult> | null = null;

export async function loadMarketFeed(): Promise<MarketFeedResult> {
  if (cachedFeed && Date.now() < cachedFeed.expiresAt) {
    return cachedFeed.value;
  }
  if (inflightFeed) {
    return inflightFeed;
  }
  inflightFeed = loadMarketFeedUncached()
    .then((result) => {
      const ttl = result.source === 'supabase' ? SUPABASE_CACHE_TTL_MS : FALLBACK_CACHE_TTL_MS;
      cachedFeed = { value: result, expiresAt: Date.now() + ttl };
      return result;
    })
    .finally(() => {
      inflightFeed = null;
    });
  return inflightFeed;
}

async function loadMarketFeedUncached(): Promise<MarketFeedResult> {
  const client = getSupabasePublicServer();
  if (!client) {
    return fetchLiveFallback('Using direct live feeds (Supabase env not configured).');
  }

  const [marketRes, bctRes, foreignRes, profileRes, dowRes] = await Promise.all([
    client.from('v_travel_market').select('*').order('country_sort_order', { ascending: true }),
    client
      .from('market_prices')
      .select('market_price, bazaar_average')
      .eq('item_id', BCT_ITEM_ID)
      .maybeSingle(),
    client.from('v_foreign_sell_catalog').select('*'),
    client.from('demand_hour_profile').select('scope, scope_key, utc_hour, drain_multiplier'),
    client.from('demand_dow_hour_profile').select('utc_dow, utc_hour, drain_multiplier'),
  ]);

  let demandHourProfile: DemandHourProfileMap | null = null;
  if (!profileRes.error && Array.isArray(profileRes.data) && profileRes.data.length > 0) {
    const globalArr = new Array<number>(24).fill(1);
    const byCountry: Partial<Record<CountryCode, number[]>> = {};
    for (const row of profileRes.data) {
      const h = Number(row.utc_hour);
      const m = Number(row.drain_multiplier);
      if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isFinite(m) || m <= 0) continue;
      if (row.scope === 'global') globalArr[h] = roundNum(m, 3);
      else if (row.scope === 'country' && typeof row.scope_key === 'string') {
        const cc = row.scope_key as CountryCode;
        if (!byCountry[cc]) byCountry[cc] = new Array<number>(24).fill(1);
        byCountry[cc]![h] = roundNum(m, 3);
      }
    }
    demandHourProfile = { global: globalArr, byCountry };
  }

  let demandDowHourProfile: DemandDowHourProfile | null = null;
  if (!dowRes.error && Array.isArray(dowRes.data) && dowRes.data.length > 0) {
    const matrix: number[][] = Array.from({ length: 7 }, () => new Array<number>(24).fill(1));
    for (const row of dowRes.data) {
      const d = Number(row.utc_dow);
      const h = Number(row.utc_hour);
      const m = Number(row.drain_multiplier);
      if (!Number.isInteger(d) || d < 0 || d > 6 || !Number.isInteger(h) || h < 0 || h > 23) continue;
      if (Number.isFinite(m) && m >= 0.5 && m <= 2.2) matrix[d][h] = roundNum(m, 3);
    }
    demandDowHourProfile = matrix;
  }

  if (marketRes.error || !marketRes.data || marketRes.data.length === 0) {
    return fetchLiveFallback(
      marketRes.error ? `Direct feed fallback (${marketRes.error.message})` : 'Direct feed fallback.',
    );
  }

  const bctPrice = Number(
    bctRes.data?.market_price ?? bctRes.data?.bazaar_average ?? DEFAULT_BCT_PRICE,
  );

  const base: Omit<MarketFeedResult, 'etag'> = {
    items: marketRes.data.map((row) => ({
      ...row,
      cost: Number(row.cost ?? 0),
      market_price: optRoundNum(row.market_price, 0),
      bazaar_average: optRoundNum(row.bazaar_average, 0),
      lowest_price: optRoundNum(row.lowest_price, 0),
      trader_price: optRoundNum(row.trader_price, 0),
      flightclub_price: optRoundNum(row.flightclub_price, 0),
      city_shop_price: optRoundNum(row.city_shop_price, 0),
      avg_drain_per_min: roundNum(row.avg_drain_per_min, 3),
      avg_restock_qty: roundNum(row.avg_restock_qty, 0),
      last_restock_qty: optRoundNum(row.last_restock_qty, 0),
      restock_interval_stddev_min: optRoundNum(row.restock_interval_stddev_min, 2),
      avg_stock_duration_min: optRoundNum(row.avg_stock_duration_min, 2),
      last_stock_duration_min: optRoundNum(row.last_stock_duration_min, 2),
      cycle_samples: Number(row.cycle_samples ?? 0),
      confidence: roundNum(row.confidence, 2),
      oos_cooldown_p20_min: optRoundNum(row.oos_cooldown_p20_min, 2),
      oos_cooldown_p50_min: optRoundNum(row.oos_cooldown_p50_min, 2),
      oos_cooldown_p80_min: optRoundNum(row.oos_cooldown_p80_min, 2),
      oos_cooldown_mad_min: optRoundNum(row.oos_cooldown_mad_min, 2),
      oos_samples: Number(row.oos_samples ?? 0),
      peak_p90_qty: optRoundNum(row.peak_p90_qty, 0),
      restock_qty_censored: Boolean(row.restock_qty_censored),
      model_mae_min: optRoundNum(row.model_mae_min, 2),
      interval_mae_min: optRoundNum(row.interval_mae_min, 2),
      prombot_mae_min: optRoundNum(row.prombot_mae_min, 2),
      prombot_blend_weight: roundNum(row.prombot_blend_weight, 2),
      weibull_shape_k: optRoundNum(row.weibull_shape_k, 3),
      weibull_scale_lam: optRoundNum(row.weibull_scale_lam, 2),
      conformal_q_low_min: optRoundNum(row.conformal_q_low_min, 2),
      conformal_q_high_min: optRoundNum(row.conformal_q_high_min, 2),
      conformal_coverage_pct: optRoundNum(row.conformal_coverage_pct, 1),
      ewma_drain_ratio: optRoundNum(row.ewma_drain_ratio, 3) ?? 1,
    })) as TravelMarketItem[],
    demandHourProfile,
    demandDowHourProfile,
    foreignCatalog: (foreignRes.data ?? []).map((row) => ({
      ...row,
      shop_buy_price: optRoundNum(row.shop_buy_price, 0),
      static_sell_price: roundNum(row.static_sell_price, 0),
      live_cost: optRoundNum(row.live_cost, 0),
      live_stock: optRoundNum(row.live_stock, 0),
      market_price: optRoundNum(row.market_price, 0),
      bazaar_average: optRoundNum(row.bazaar_average, 0),
      lowest_price: optRoundNum(row.lowest_price, 0),
      city_buy_price: optRoundNum(row.city_buy_price, 0),
    })) as ForeignSellCatalogItem[],
    bctPrice: Number.isFinite(bctPrice) && bctPrice > 0 ? bctPrice : DEFAULT_BCT_PRICE,
    source: 'supabase',
    fetchedAtIso: new Date().toISOString(),
  };
  return { ...base, etag: computeFeedEtag(base) };
}
