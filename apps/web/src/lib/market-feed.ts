import {
  BCT_ITEM_ID,
  COUNTRY_MAP,
  DEFAULT_BCT_PRICE,
  EXTERNAL_APIS,
  mergeStockSources,
  normalizeWeav3rPrices,
  type CountryCode,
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
  bctPrice: number;
  source: 'supabase' | 'live-fallback';
  fetchedAtIso: string;
  notice?: string;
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

  return { items, foreignCatalog: [], bctPrice, source: 'live-fallback', fetchedAtIso: nowIso, notice };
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

  const [marketRes, bctRes, foreignRes, profileRes] = await Promise.all([
    client.from('v_travel_market').select('*').order('country_sort_order', { ascending: true }),
    client
      .from('market_prices')
      .select('market_price, bazaar_average')
      .eq('item_id', BCT_ITEM_ID)
      .maybeSingle(),
    client.from('v_foreign_sell_catalog').select('*'),
    client.from('demand_hour_profile').select('scope, scope_key, utc_hour, drain_multiplier'),
  ]);

  let demandHourProfile: DemandHourProfileMap | null = null;
  if (!profileRes.error && Array.isArray(profileRes.data) && profileRes.data.length > 0) {
    const globalArr = new Array<number>(24).fill(1);
    const byCountry: Partial<Record<CountryCode, number[]>> = {};
    for (const row of profileRes.data) {
      const h = Number(row.utc_hour);
      const m = Number(row.drain_multiplier);
      if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isFinite(m) || m <= 0) continue;
      if (row.scope === 'global') globalArr[h] = m;
      else if (row.scope === 'country' && typeof row.scope_key === 'string') {
        const cc = row.scope_key as CountryCode;
        if (!byCountry[cc]) byCountry[cc] = new Array<number>(24).fill(1);
        byCountry[cc]![h] = m;
      }
    }
    demandHourProfile = { global: globalArr, byCountry };
  }

  if (marketRes.error || !marketRes.data || marketRes.data.length === 0) {
    return fetchLiveFallback(
      marketRes.error ? `Direct feed fallback (${marketRes.error.message})` : 'Direct feed fallback.',
    );
  }

  const bctPrice = Number(
    bctRes.data?.market_price ?? bctRes.data?.bazaar_average ?? DEFAULT_BCT_PRICE,
  );

  return {
    items: marketRes.data.map((row) => ({
      ...row,
      cost: Number(row.cost ?? 0),
      market_price: row.market_price !== null ? Number(row.market_price) : null,
      bazaar_average: row.bazaar_average !== null ? Number(row.bazaar_average) : null,
      lowest_price: row.lowest_price !== null ? Number(row.lowest_price) : null,
      trader_price: row.trader_price !== null && row.trader_price !== undefined ? Number(row.trader_price) : null,
      flightclub_price: row.flightclub_price !== null && row.flightclub_price !== undefined ? Number(row.flightclub_price) : null,
      city_shop_price: row.city_shop_price !== null && row.city_shop_price !== undefined ? Number(row.city_shop_price) : null,
      avg_drain_per_min: Number(row.avg_drain_per_min ?? 0),
      avg_restock_qty: Number(row.avg_restock_qty ?? 0),
      last_restock_qty: row.last_restock_qty !== null && row.last_restock_qty !== undefined ? Number(row.last_restock_qty) : null,
      restock_interval_stddev_min:
        row.restock_interval_stddev_min !== null && row.restock_interval_stddev_min !== undefined
          ? Number(row.restock_interval_stddev_min)
          : null,
      avg_stock_duration_min:
        row.avg_stock_duration_min !== null && row.avg_stock_duration_min !== undefined
          ? Number(row.avg_stock_duration_min)
          : null,
      last_stock_duration_min:
        row.last_stock_duration_min !== null && row.last_stock_duration_min !== undefined
          ? Number(row.last_stock_duration_min)
          : null,
      cycle_samples: Number(row.cycle_samples ?? 0),
      confidence: Number(row.confidence ?? 0),
      oos_cooldown_p20_min:
        row.oos_cooldown_p20_min !== null && row.oos_cooldown_p20_min !== undefined
          ? Number(row.oos_cooldown_p20_min)
          : null,
      oos_cooldown_p50_min:
        row.oos_cooldown_p50_min !== null && row.oos_cooldown_p50_min !== undefined
          ? Number(row.oos_cooldown_p50_min)
          : null,
      oos_cooldown_p80_min:
        row.oos_cooldown_p80_min !== null && row.oos_cooldown_p80_min !== undefined
          ? Number(row.oos_cooldown_p80_min)
          : null,
      oos_cooldown_mad_min:
        row.oos_cooldown_mad_min !== null && row.oos_cooldown_mad_min !== undefined
          ? Number(row.oos_cooldown_mad_min)
          : null,
      oos_samples: Number(row.oos_samples ?? 0),
      peak_p90_qty:
        row.peak_p90_qty !== null && row.peak_p90_qty !== undefined
          ? Number(row.peak_p90_qty)
          : null,
      restock_qty_censored: Boolean(row.restock_qty_censored),
      model_mae_min:
        row.model_mae_min !== null && row.model_mae_min !== undefined
          ? Number(row.model_mae_min)
          : null,
      interval_mae_min:
        row.interval_mae_min !== null && row.interval_mae_min !== undefined
          ? Number(row.interval_mae_min)
          : null,
      prombot_mae_min:
        row.prombot_mae_min !== null && row.prombot_mae_min !== undefined
          ? Number(row.prombot_mae_min)
          : null,
      prombot_blend_weight: Number(row.prombot_blend_weight ?? 0),
    })) as TravelMarketItem[],
    demandHourProfile,
    foreignCatalog: (foreignRes.data ?? []).map((row) => ({
      ...row,
      shop_buy_price: row.shop_buy_price !== null ? Number(row.shop_buy_price) : null,
      static_sell_price: Number(row.static_sell_price ?? 0),
      live_cost: row.live_cost !== null ? Number(row.live_cost) : null,
      live_stock: row.live_stock !== null ? Number(row.live_stock) : null,
      market_price: row.market_price !== null ? Number(row.market_price) : null,
      bazaar_average: row.bazaar_average !== null ? Number(row.bazaar_average) : null,
      lowest_price: row.lowest_price !== null ? Number(row.lowest_price) : null,
      city_buy_price: row.city_buy_price !== null ? Number(row.city_buy_price) : null,
    })) as ForeignSellCatalogItem[],
    bctPrice: Number.isFinite(bctPrice) && bctPrice > 0 ? bctPrice : DEFAULT_BCT_PRICE,
    source: 'supabase',
    fetchedAtIso: new Date().toISOString(),
  };
}
