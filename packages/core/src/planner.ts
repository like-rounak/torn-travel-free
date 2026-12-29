import { COUNTRY_MAP, DEFAULT_BCT_PRICE, FLIGHT_TIME_VARIANCE, MAX_CITY_SHOP_BUY_PER_DAY } from './constants.js';
import {
  computeHonestStockDot,
  computeLiquidityTier,
  computeMugRiskAdvisory,
  getActiveTornEventNotice,
  getClampedEwmaRatio,
  getDowHourMultiplier,
  resolveWeibullParams,
  weibullConditionalProb,
  weibullSurvival,
} from './prediction-v3.js';
import { getOneWayFlightMinutes } from './travel.js';
import { buildOutboundByCountry, solveCountryOutbound, type SolvedOutboundLeg } from './two-way.js';
import type {
  AlternativeBagItem,
  CarriedItemSaleValue,
  CompanySpecial,
  CountryCode,
  CurrentTravelState,
  DeadlineMarker,
  DemandDowHourProfile,
  DemandHourProfileMap,
  EvaluatedMarketItem,
  ItemCategory,
  PlannedBagItem,
  PlannedTrip,
  PlayerTimingState,
  PlannerOptions,
  PlannerSettings,
  PriceSource,
  ResolvedPriceSource,
  ReturnBeforeKey,
  StockForecastPoint,
  TimelineIndicator,
  TravelMarketItem,
  TravelPlanResult,
} from './types.js';

const ASSURED_PRIORITY_ORDER: Array<Exclude<PriceSource, 'auto'>> = [
  'city_shop',
  'flightclub',
  'trader_price',
  'bazaar_average',
  'market_price',
  'lowest_price',
];

function getRawSourcePrice(
  item: TravelMarketItem,
  src: Exclude<PriceSource, 'auto'>,
): number | null {
  const val =
    src === 'city_shop'
      ? item.city_shop_price
      : src === 'flightclub'
        ? item.flightclub_price
        : src === 'trader_price'
          ? item.trader_price
          : src === 'bazaar_average'
            ? item.bazaar_average
            : src === 'lowest_price'
              ? item.lowest_price
              : item.market_price;
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.round(val) : null;
}

/**
 * Resolves the effective net sell price and chosen source.
 * In `auto` ("Best assured") mode, City Shop and Flight Club take priority whenever
 * their 0%-tax payout is >= the best net alternative (market taxed -5% if enabled).
 */
export function resolveEffectiveSellPrice(
  item: TravelMarketItem,
  source: PriceSource,
  applyMarketTax: boolean,
): { rawPrice: number; effectivePrice: number; resolvedSource: ResolvedPriceSource } {
  const netOf = (src: Exclude<PriceSource, 'auto'>, raw: number) =>
    src === 'market_price' && applyMarketTax ? Math.round(raw * 0.95) : raw;

  if (source === 'auto') {
    const avail: Array<{ src: Exclude<PriceSource, 'auto'>; raw: number; net: number }> = [];
    for (const src of ASSURED_PRIORITY_ORDER) {
      const raw = getRawSourcePrice(item, src);
      if (raw !== null) avail.push({ src, raw, net: netOf(src, raw) });
    }
    if (avail.length === 0) {
      return { rawPrice: 0, effectivePrice: 0, resolvedSource: 'market_price' };
    }

    const bestNet = Math.max(...avail.map((a) => a.net));
    const city = avail.find((a) => a.src === 'city_shop');
    if (city && city.net >= bestNet) {
      return { rawPrice: city.raw, effectivePrice: city.net, resolvedSource: 'city_shop' };
    }
    const fc = avail.find((a) => a.src === 'flightclub');
    if (fc && fc.net >= bestNet) {
      return { rawPrice: fc.raw, effectivePrice: fc.net, resolvedSource: 'flightclub' };
    }
    // Tie-break strictly in ASSURED_PRIORITY_ORDER
    const pick = avail.find((a) => a.net === bestNet) ?? avail[0];
    return { rawPrice: pick.raw, effectivePrice: pick.net, resolvedSource: pick.src };
  }

  // Explicit source chosen, falling back gracefully if that source has no price for this item
  const fallbackOrder: Array<Exclude<PriceSource, 'auto'>> = [
    source,
    ...ASSURED_PRIORITY_ORDER.filter((s) => s !== source),
  ];
  for (const src of fallbackOrder) {
    const raw = getRawSourcePrice(item, src);
    if (raw !== null) {
      return { rawPrice: raw, effectivePrice: netOf(src, raw), resolvedSource: src };
    }
  }
  return { rawPrice: 0, effectivePrice: 0, resolvedSource: source };
}

export function getEffectiveCapacity(
  baseCapacity: number,
  category: ItemCategory,
  companySpecial: CompanySpecial,
): number {
  const cap = Math.max(1, Math.floor(baseCapacity));
  if (companySpecial === 'flowers' && category === 'flower') return cap + 5;
  if (companySpecial === 'plushies' && category === 'plushie') return cap + 5;
  return cap;
}

function bonusCategoryOf(special: CompanySpecial): ItemCategory | null {
  if (special === 'flowers') return 'flower';
  if (special === 'plushies') return 'plushie';
  return null;
}

const QUARTER_HOUR_MS = 15 * 60_000;

/** @deprecated Travel 2.0 restocks are uniform across minutes mod 15 (verified on 1,260+ cycles); retained for export compatibility only. */
export function snapToQuarterHourUtc(ms: number): number {
  return Math.round(ms / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
}

/** Empirical 24h UTC demand multipliers derived from 27,526 live ticks on torn-travel-db (1.68x peak/trough swing). */
export const DEFAULT_GLOBAL_HOUR_PROFILE: number[] = [
  1.37, 0.86, 0.92, 0.97, 1.04, 0.81, 0.82, 0.83,
  0.87, 0.95, 1.02, 1.10, 1.02, 1.02, 1.09, 1.09,
  1.07, 1.11, 1.03, 1.22, 1.00, 0.94, 0.94, 1.01,
];

/** Normalized intra-cycle rush multipliers (quintiles 1..5): +12-15% sniper burst immediately after restock. */
const DEFAULT_RUSH_FACTORS: number[] = [1.12, 0.99, 0.97, 0.94, 0.98];

/** Empirical median out-of-stock cooldown priors (minutes) from 1,049 completed Travel 2.0 cycles. */
const CATEGORY_OOS_PRIOR_MIN: Record<ItemCategory, number> = {
  plushie: 15,
  flower: 48,
  drug: 120,
  contraband: 168,
  other: 60,
};

function getHourMultiplier(
  utcHour: number,
  countryCode: CountryCode,
  profile?: DemandHourProfileMap | null,
): number {
  const h = ((utcHour % 24) + 24) % 24;
  const fromCountry = profile?.byCountry?.[countryCode]?.[h];
  if (typeof fromCountry === 'number' && Number.isFinite(fromCountry) && fromCountry > 0) return fromCountry;
  const fromGlobal = profile?.global?.[h];
  if (typeof fromGlobal === 'number' && Number.isFinite(fromGlobal) && fromGlobal > 0) return fromGlobal;
  return DEFAULT_GLOBAL_HOUR_PROFILE[h] ?? 1;
}

/**
 * Integrates expected stock depletion over `[startMs, endMs]` in 5-minute steps
 * using UTC-hour seasonality and front-loaded post-restock rush multipliers.
 */
function integrateDiurnalDrain(
  baseDrainPerMin: number,
  startMs: number,
  endMs: number,
  countryCode: CountryCode,
  profile: DemandHourProfileMap | null | undefined,
  cycleStartMs: number | null,
  estPeakQty: number,
  applyDiurnal: boolean,
  dowProfile?: DemandDowHourProfile | null,
): number {
  if (baseDrainPerMin <= 0 || endMs <= startMs) return 0;
  if (!applyDiurnal) return baseDrainPerMin * ((endMs - startMs) / 60_000);
  const stepMs = 5 * 60_000;
  const estDurMs = estPeakQty > 0 ? (estPeakQty / baseDrainPerMin) * 60_000 : 60 * 60_000;
  let total = 0;
  for (let t = startMs; t < endMs; t += stepMs) {
    const dtMin = (Math.min(endMs, t + stepMs) - t) / 60_000;
    const mid = t + dtMin * 30_000;
    const d = new Date(mid);
    const hMult = dowProfile
      ? getDowHourMultiplier(d.getUTCDay(), d.getUTCHours(), dowProfile)
      : getHourMultiplier(d.getUTCHours(), countryCode, profile);
    let rMult = 1;
    if (cycleStartMs !== null && estDurMs > 0 && mid >= cycleStartMs) {
      const frac = Math.min(0.999, Math.max(0, (mid - cycleStartMs) / estDurMs));
      rMult = DEFAULT_RUSH_FACTORS[Math.min(4, Math.floor(frac * 5))] ?? 1;
    }
    total += baseDrainPerMin * hMult * rMult * dtMin;
  }
  return total;
}

/**
 * Calibrated confidence (0..1) combining sample count AND interval stability (CV = stddev / mean),
 * avoiding 1.00 confidence on erratic items with huge stddev.
 */
export function computeAdjustedConfidence(
  cycleSamples: number,
  avgIntervalMin: number | null | undefined,
  stddevMin: number | null | undefined,
  modelMaeMin?: number | null,
): number {
  if (!cycleSamples || cycleSamples <= 0) return 0;
  const sampleFactor = Math.min(1, cycleSamples / 10);
  let stability = 0.5;
  if (avgIntervalMin && avgIntervalMin > 0 && stddevMin !== null && stddevMin !== undefined) {
    const cv = Math.max(0, stddevMin) / avgIntervalMin;
    stability = Math.max(0.25, Math.min(1, 1 - cv * 0.65));
  }
  if (typeof modelMaeMin === 'number' && Number.isFinite(modelMaeMin) && modelMaeMin >= 0) {
    const maePenalty = Math.max(0.3, Math.min(1, 1 - modelMaeMin / 30));
    stability = 0.5 * stability + 0.5 * maePenalty;
  }
  return Math.round(sampleFactor * stability * 100) / 100;
}

function getSawtoothParams(item: TravelMarketItem, nowMs: number) {
  const intervalMin =
    item.avg_restock_interval_min && item.avg_restock_interval_min >= 10
      ? item.avg_restock_interval_min
      : null;
  const peakQty = Math.max(
    0,
    Math.round(item.peak_p90_qty || item.avg_restock_qty || item.last_restock_qty || item.stock || 0),
  );
  const rawDrain = Math.max(0, Number(item.avg_drain_per_min) || 0);
  const durDrain =
    item.avg_stock_duration_min && item.avg_stock_duration_min > 0 && peakQty > 0
      ? peakQty / item.avg_stock_duration_min
      : 0;
  const baseDrainPerMin = rawDrain > 0 ? rawDrain : durDrain;
  const drainPerMin = baseDrainPerMin * getClampedEwmaRatio(item);

  // V3 Semi-Markov + Empirical-Bayes Weibull hazard & split-conformal bands.
  const wb = resolveWeibullParams(item);
  const hasOosModel = typeof item.oos_cooldown_p50_min === 'number' && item.oos_cooldown_p50_min >= 7;
  const oosP50 = hasOosModel ? item.oos_cooldown_p50_min! : CATEGORY_OOS_PRIOR_MIN[item.category];
  const oosSpread =
    typeof item.oos_cooldown_mad_min === 'number' && item.oos_cooldown_mad_min > 0
      ? item.oos_cooldown_mad_min * 1.4826
      : Math.max(2, oosP50 * 0.18);
  const baseP20 =
    typeof item.oos_cooldown_p20_min === 'number' && item.oos_cooldown_p20_min >= 5
      ? item.oos_cooldown_p20_min
      : Math.max(5, oosP50 - oosSpread);
  const baseP80 =
    typeof item.oos_cooldown_p80_min === 'number' && item.oos_cooldown_p80_min >= oosP50
      ? item.oos_cooldown_p80_min
      : oosP50 + oosSpread;

  const hasConformal =
    (item.oos_samples ?? 0) >= 3 &&
    typeof item.conformal_q_low_min === 'number' &&
    Number.isFinite(item.conformal_q_low_min) &&
    typeof item.conformal_q_high_min === 'number' &&
    Number.isFinite(item.conformal_q_high_min);
  const conformalLowMin = hasConformal ? Math.max(5, Math.round(oosP50 + item.conformal_q_low_min!)) : null;
  const conformalHighMin = hasConformal ? Math.max(Math.round(oosP50), Math.round(oosP50 + item.conformal_q_high_min!)) : null;
  const oosP20 = conformalLowMin !== null ? Math.min(baseP20, conformalLowMin) : baseP20;
  const oosP80 = conformalHighMin !== null ? Math.max(baseP80, conformalHighMin) : baseP80;

  const lastSelloutMs = item.last_sellout_at ? Date.parse(item.last_sellout_at) : NaN;
  const prombotIso = item.next_restock_at;
  const prombotMs = prombotIso ? Date.parse(prombotIso) : NaN;
  const explicitPredMs = item.predicted_next_restock_at ? Date.parse(item.predicted_next_restock_at) : NaN;
  const lastRestockMs = item.last_restock_at ? Date.parse(item.last_restock_at) : NaN;
  const blendW = Math.min(0.6, Math.max(0, Number(item.prombot_blend_weight) || 0));

  let nextRestockMs = NaN;
  let predictionModel: NonNullable<PlannedTrip['predictionModel']> = 'legacy_interval';
  let hazardProb: number | null = null;

  if (item.stock <= 0 && Number.isFinite(lastSelloutMs) && lastSelloutMs > 0) {
    const elapsedOosMin = Math.max(0, (nowMs - lastSelloutMs) / 60_000);
    hazardProb = Math.round(weibullConditionalProb(elapsedOosMin, 15, wb.k, wb.lam) * 100) / 100;
    if (hasOosModel) {
      if (elapsedOosMin > oosP50) {
        // Conditional Weibull remaining median so overdue OOS items climb smoothly instead of jumping a full cycle
        const sNow = weibullSurvival(elapsedOosMin, wb.k, wb.lam);
        const remMedian =
          sNow > 1e-4
            ? Math.max(1, wb.lam * Math.pow(-Math.log(sNow * 0.5), 1 / wb.k) - elapsedOosMin)
            : 2;
        const cappedRem = Math.min(remMedian, Math.max(2, oosP50 * 0.5));
        nextRestockMs = nowMs + cappedRem * 60_000;
      } else {
        nextRestockMs = lastSelloutMs + oosP50 * 60_000;
      }
      predictionModel = 'semi_markov_oos';
      if (blendW > 0 && Number.isFinite(prombotMs) && prombotMs > nowMs) {
        nextRestockMs = nextRestockMs * (1 - blendW) + prombotMs * blendW;
        predictionModel = 'ensemble_prombot';
      }
    }
  } else if (Number.isFinite(explicitPredMs) && explicitPredMs > nowMs) {
    nextRestockMs = explicitPredMs;
    predictionModel = hasOosModel ? 'semi_markov_oos' : 'legacy_interval';
  } else if (Number.isFinite(prombotMs) && prombotMs > nowMs) {
    nextRestockMs = prombotMs;
    predictionModel = 'ensemble_prombot';
  }

  // Advance periodic cycle strictly without quarter-hour snapping when past due
  if (!Number.isFinite(nextRestockMs) || nextRestockMs <= nowMs) {
    const cycleMin =
      hasOosModel && drainPerMin > 0 && peakQty > 0
        ? peakQty / drainPerMin + oosP50
        : intervalMin;
    const anchor =
      Number.isFinite(lastRestockMs) && lastRestockMs > 0
        ? lastRestockMs
        : Number.isFinite(explicitPredMs) && explicitPredMs > 0
          ? explicitPredMs
          : Number.isFinite(lastSelloutMs) && lastSelloutMs > 0
            ? lastSelloutMs + oosP50 * 60_000
            : NaN;
    if (cycleMin && cycleMin >= 10 && Number.isFinite(anchor) && anchor > 0) {
      const cycleMs = cycleMin * 60_000;
      const steps = Math.max(1, Math.ceil((nowMs - anchor) / cycleMs));
      nextRestockMs = anchor + steps * cycleMs;
      predictionModel = hasOosModel ? 'semi_markov_oos' : 'legacy_interval';
    } else {
      nextRestockMs = NaN;
    }
  }

  const effectiveIntervalMin =
    intervalMin ??
    (hasOosModel && drainPerMin > 0 && peakQty > 0 ? Math.round(peakQty / drainPerMin + oosP50) : null);

  return {
    intervalMin: effectiveIntervalMin,
    peakQty,
    drainPerMin,
    nextRestockMs,
    hasOosModel,
    oosP20,
    oosP50,
    oosP80,
    conformalLowMin,
    conformalHighMin,
    hazardProb,
    lastSelloutMs,
    lastRestockMs,
    predictionModel,
  };
}

export interface StockDistributionResult {
  stock: number;
  worstCaseStock: number;
  probability: number;
  status: EvaluatedMarketItem['stockStatus'];
  note: string | null;
  predictionModel: NonNullable<PlannedTrip['predictionModel']>;
  oosP20Min: number | null;
  oosP50Min: number | null;
  oosP80Min: number | null;
  conformalLowMin: number | null;
  conformalHighMin: number | null;
  hazardProb: number | null;
  peakQty: number;
  nextRestockMs: number;
}

const FLIGHT_QUADRATURE: Array<{ frac: number; weight: number }> = [
  { frac: -1.0, weight: 0.1 },
  { frac: -0.5, weight: 0.2 },
  { frac: 0.0, weight: 0.4 },
  { frac: 0.5, weight: 0.2 },
  { frac: 1.0, weight: 0.1 },
];

/**
 * Semi-Markov Two-State probabilistic forecaster using 5-point ±3% flight variance ×
 * 3-point OOS/drain uncertainty quadrature (smooth, deterministic, <0.05ms per call).
 */
export function predictStockDistributionAtTime(
  item: TravelMarketItem,
  targetTimeMs: number,
  oneWayMinutes: number,
  nowMs: number,
  neededQty: number = 1,
  demandProfile?: DemandHourProfileMap | null,
  demandDowHourProfile?: DemandDowHourProfile | null,
): StockDistributionResult {
  const p = getSawtoothParams(item, nowMs);
  const estPeak = p.peakQty > 0 ? p.peakQty : Math.max(10, Math.round(item.stock || 150));
  const useDiurnal = Boolean(demandDowHourProfile || demandProfile);
  const maxFlightShiftMs = Math.ceil(Math.max(1, oneWayMinutes) * FLIGHT_TIME_VARIANCE) * 60_000;
  const oosReady = p.hasOosModel;

  const evalSingle = (landMs: number, drainScale: number, oosShiftMin: number): number => {
    const t = Math.max(nowMs, landMs);
    const shiftedNextMs = Number.isFinite(p.nextRestockMs) ? p.nextRestockMs + oosShiftMin * 60_000 : NaN;
    const drainRate = p.drainPerMin * drainScale;
    const hasRestock = Number.isFinite(shiftedNextMs) && shiftedNextMs <= t;
    if (!hasRestock) {
      const drained = integrateDiurnalDrain(
        drainRate,
        nowMs,
        t,
        item.country_code,
        demandProfile,
        Number.isFinite(p.lastRestockMs) ? p.lastRestockMs : null,
        estPeak,
        useDiurnal,
        demandDowHourProfile,
      );
      return Math.max(0, Math.floor(item.stock - drained));
    }
    let cycleStartMs = shiftedNextMs;
    if (p.intervalMin !== null && p.intervalMin >= 10) {
      const intervalMs = p.intervalMin * 60_000;
      const jumps = Math.floor((t - cycleStartMs) / intervalMs);
      if (jumps > 0) cycleStartMs += jumps * intervalMs;
    }
    const drained = integrateDiurnalDrain(
      drainRate,
      cycleStartMs,
      t,
      item.country_code,
      demandProfile,
      cycleStartMs,
      estPeak,
      useDiurnal,
      demandDowHourProfile,
    );
    return Math.max(0, Math.floor(estPeak - drained));
  };

  const nominalStock = evalSingle(targetTimeMs, 1, 0);
  const worstCaseStock = evalSingle(targetTimeMs + maxFlightShiftMs, 1.15, oosReady ? p.oosP80 - p.oosP50 : 0);

  const scenarios: Array<{ drainScale: number; oosShiftMin: number; weight: number }> = [
    { drainScale: 0.85, oosShiftMin: oosReady ? p.oosP20 - p.oosP50 : 0, weight: 0.25 },
    { drainScale: 1.0, oosShiftMin: 0, weight: 0.5 },
    { drainScale: 1.2, oosShiftMin: oosReady ? p.oosP80 - p.oosP50 : 0, weight: 0.25 },
  ];

  let prob = 0;
  for (const fq of FLIGHT_QUADRATURE) {
    const lMs = targetTimeMs + fq.frac * maxFlightShiftMs;
    for (const sc of scenarios) {
      const qty = evalSingle(lMs, sc.drainScale, sc.oosShiftMin);
      if (qty >= neededQty) prob += fq.weight * sc.weight;
      else if (qty > 0 && neededQty > 1) prob += fq.weight * sc.weight * (qty / neededQty) * 0.5;
    }
  }
  const probability = Math.round(Math.max(0, Math.min(1, prob)) * 100) / 100;
  const status: EvaluatedMarketItem['stockStatus'] =
    nominalStock <= 0
      ? 'out_of_stock'
      : Number.isFinite(p.nextRestockMs) && p.nextRestockMs <= targetTimeMs
        ? nominalStock <= 50
          ? 'low_stock'
          : 'predicted_restock'
        : nominalStock <= 50
          ? 'low_stock'
          : 'in_stock';
  const model: NonNullable<PlannedTrip['predictionModel']> =
    Number.isFinite(p.nextRestockMs) && (item.stock <= 0 || p.nextRestockMs <= targetTimeMs)
      ? p.predictionModel
      : 'semi_markov_drain';

  return {
    stock: nominalStock,
    worstCaseStock,
    probability,
    status,
    note:
      nominalStock <= 0
        ? item.stock <= 0 && item.is_contraband
          ? 'Out of stock (rare)'
          : 'Likely empty on arrival'
        : `${Math.round(probability * 100)}% chance (~${nominalStock})`,
    predictionModel: model,
    oosP20Min: oosReady ? p.oosP20 : null,
    oosP50Min: oosReady ? p.oosP50 : null,
    oosP80Min: oosReady ? p.oosP80 : null,
    conformalLowMin: p.conformalLowMin,
    conformalHighMin: p.conformalHighMin,
    hazardProb: p.hazardProb,
    peakQty: estPeak,
    nextRestockMs: p.nextRestockMs,
  };
}

/**
 * Multi-cycle sawtooth stock forecast:
 * Current cycle drains from live `stock` at `drainPerMin` down to 0.
 * Subsequent cycles jump to `peakQty` every `intervalMin` and drain linearly.
 */
export function predictStockAtTime(
  item: TravelMarketItem,
  targetTimeMs: number,
  nowMs: number,
): { stock: number; status: EvaluatedMarketItem['stockStatus']; note: string | null } {
  const target = Math.max(nowMs, targetTimeMs);
  const { intervalMin, peakQty, drainPerMin, nextRestockMs } = getSawtoothParams(item, nowMs);

  const minutesAhead = Math.max(0, (target - nowMs) / 60_000);
  const hasFutureRestock = Number.isFinite(nextRestockMs) && nextRestockMs <= target;

  if (!hasFutureRestock) {
    const remaining = Math.max(0, Math.floor(item.stock - drainPerMin * minutesAhead));
    if (remaining === 0) {
      return {
        stock: 0,
        status: 'out_of_stock',
        note: item.stock <= 0 ? (item.is_contraband ? 'Out of stock (rare)' : 'Out of stock') : 'Likely empty before arrival',
      };
    }
    if (remaining <= 50) {
      return { stock: remaining, status: 'low_stock', note: `~${remaining} left on arrival` };
    }
    return { stock: remaining, status: 'in_stock', note: null };
  }

  // Advance to the latest restock cycle <= target
  let cycleStartMs = nextRestockMs;
  if (intervalMin !== null) {
    const intervalMs = intervalMin * 60_000;
    const jumps = Math.floor((target - cycleStartMs) / intervalMs);
    if (jumps > 0) cycleStartMs += jumps * intervalMs;
  }

  const estPeak = peakQty > 0 ? peakQty : Math.max(10, Math.round(item.stock || 150));
  const postRestockMin = Math.max(0, (target - cycleStartMs) / 60_000);
  const remaining = Math.max(0, Math.floor(estPeak - drainPerMin * postRestockMin));
  if (remaining === 0) {
    return { stock: 0, status: 'out_of_stock', note: 'Expected to sell out after restock' };
  }
  return {
    stock: remaining,
    status: remaining <= 50 ? 'low_stock' : 'predicted_restock',
    note: `Restock forecast (~${remaining})`,
  };
}

/**
 * Generates crisp sawtooth wave points (restock jumps + linear decay to 0)
 * over [windowStartMs, windowEndMs] for compact timeline sparklines.
 */
export function generateStockForecastSeries(
  item: TravelMarketItem,
  windowStartMs: number,
  windowEndMs: number,
  nowMs: number,
): StockForecastPoint[] {
  if (windowEndMs <= windowStartMs) return [];
  const { intervalMin, peakQty, drainPerMin, nextRestockMs } = getSawtoothParams(item, nowMs);
  const pts: StockForecastPoint[] = [];
  const toOffset = (ms: number) => Math.max(0, (ms - windowStartMs) / 60_000);

  const push = (ms: number, stock: number, isRestock = false) => {
    if (ms < windowStartMs || ms > windowEndMs) return;
    pts.push({ offsetMin: toOffset(ms), stock: Math.max(0, Math.round(stock)), isRestock });
  };

  const startMs = Math.max(windowStartMs, nowMs);
  const initialStock =
    item.stock > 0 && drainPerMin > 0
      ? Math.max(0, item.stock - drainPerMin * Math.max(0, (startMs - nowMs) / 60_000))
      : Math.max(0, item.stock);

  let cursorMs = startMs;
  let cursorStock = initialStock;
  push(cursorMs, cursorStock);

  const cycleEvents: number[] = [];
  if (Number.isFinite(nextRestockMs)) {
    const intervalMs = intervalMin ? intervalMin * 60_000 : 0;
    let rMs = nextRestockMs;
    let guard = 0;
    while (rMs <= windowEndMs && guard < 40) {
      if (rMs > startMs) cycleEvents.push(rMs);
      if (intervalMs <= 0) break;
      rMs += intervalMs;
      guard += 1;
    }
  }

  for (const rMs of cycleEvents) {
    // Drain current segment until rMs (or zero)
    if (cursorStock > 0 && drainPerMin > 0) {
      const zeroMs = cursorMs + (cursorStock / drainPerMin) * 60_000;
      if (zeroMs < rMs) {
        push(zeroMs, 0);
        push(rMs - 1, 0);
      } else {
        const atJump = Math.max(0, cursorStock - drainPerMin * ((rMs - cursorMs) / 60_000));
        push(rMs - 1, atJump);
      }
    } else {
      push(rMs - 1, cursorStock);
    }

    const estPeak = peakQty > 0 ? peakQty : Math.max(10, Math.round(item.stock || 150));
    push(rMs, estPeak, true);
    cursorMs = rMs;
    cursorStock = estPeak;
  }

  // Final segment to windowEndMs
  if (cursorMs < windowEndMs) {
    if (cursorStock > 0 && drainPerMin > 0) {
      const zeroMs = cursorMs + (cursorStock / drainPerMin) * 60_000;
      if (zeroMs < windowEndMs) {
        push(zeroMs, 0);
        push(windowEndMs, 0);
      } else {
        push(windowEndMs, Math.max(0, cursorStock - drainPerMin * ((windowEndMs - cursorMs) / 60_000)));
      }
    } else {
      push(windowEndMs, cursorStock);
    }
  }

  return pts;
}

export function computeMaxRoundTripMinutes(
  settings: PlannerSettings,
  timing?: PlayerTimingState | null,
): number | null {
  const limits: number[] = [];

  if (settings.wasteEnergyLimit !== null && settings.wasteEnergyLimit >= 0) {
    const eMax = timing?.energyMax ?? (timing?.isDonator ? 150 : 100);
    const eInc = timing?.energyIncrement ?? 5;
    const eIntMin = (timing?.energyIntervalSec ?? (timing?.isDonator ? 600 : 900)) / 60;
    const ePerMin = eInc / Math.max(1, eIntMin);
    limits.push(Math.floor((eMax + settings.wasteEnergyLimit) / ePerMin));
  }

  if (settings.wasteNerveLimit !== null && settings.wasteNerveLimit >= 0) {
    const nMax = timing?.nerveMax ?? 55;
    const nInc = timing?.nerveIncrement ?? 1;
    const nIntMin = (timing?.nerveIntervalSec ?? 300) / 60;
    const nPerMin = nInc / Math.max(1, nIntMin);
    limits.push(Math.floor((nMax + settings.wasteNerveLimit) / nPerMin));
  }

  if (limits.length === 0) return null;
  return Math.max(1, Math.min(...limits));
}

const DEADLINE_LABELS: Record<ReturnBeforeKey, string> = {
  drug: 'Drug CD',
  medical: 'Med CD',
  booster: 'Booster CD',
  oc: 'OC Ready',
  rankedWar: 'Ranked War',
};

export function computeDeadlines(
  settings: PlannerSettings,
  timing: PlayerTimingState | null | undefined,
  startMs: number,
  endMs: number,
): DeadlineMarker[] {
  if (!timing) return [];
  const rawTargets: Array<[ReturnBeforeKey, number | null]> = [
    ['drug', timing.drugCooldownSec && timing.drugCooldownSec > 0 ? startMs + timing.drugCooldownSec * 1000 : null],
    ['medical', timing.medicalCooldownSec && timing.medicalCooldownSec > 0 ? startMs + timing.medicalCooldownSec * 1000 : null],
    ['booster', timing.boosterCooldownSec && timing.boosterCooldownSec > 0 ? startMs + timing.boosterCooldownSec * 1000 : null],
    ['oc', timing.ocReadyAtIso ? Date.parse(timing.ocReadyAtIso) : null],
    ['rankedWar', timing.rankedWarStartAtIso ? Date.parse(timing.rankedWarStartAtIso) : null],
  ];

  const markers: DeadlineMarker[] = [];
  for (const [key, rawMs] of rawTargets) {
    const rule = settings.returnBefore?.[key];
    if (!rule?.enabled || !rawMs || !Number.isFinite(rawMs)) continue;
    const effectiveMs = rawMs + (Number(rule.leewayMinutes) || 0) * 60_000;
    if (effectiveMs <= startMs || effectiveMs > endMs) continue;
    markers.push({
      key,
      label: DEADLINE_LABELS[key],
      atIso: new Date(rawMs).toISOString(),
      effectiveAtIso: new Date(effectiveMs).toISOString(),
      offsetMin: Math.max(1, Math.floor((effectiveMs - startMs) / 60_000)),
    });
  }
  markers.sort((a, b) => a.offsetMin - b.offsetMin);
  return markers;
}

/**
 * Emits ALL upcoming player cooldown/bar/war/OC icons within the window for transparency.
 * Unchecked rules are flagged `isEnforced: false` and do NOT restrict the travel plan.
 */
export function computeTimelineIndicators(
  settings: PlannerSettings,
  timing: PlayerTimingState | null | undefined,
  startMs: number,
  endMs: number,
): TimelineIndicator[] {
  if (!timing) return [];
  const list: TimelineIndicator[] = [];
  const push = (
    key: TimelineIndicator['key'],
    label: string,
    rawMs: number | null,
    isEnforced: boolean,
    leewayMin = 0,
  ) => {
    if (!rawMs || !Number.isFinite(rawMs)) return;
    const effectiveMs = rawMs + leewayMin * 60_000;
    if (effectiveMs <= startMs || effectiveMs > endMs) return;
    list.push({
      key,
      label,
      atIso: new Date(rawMs).toISOString(),
      effectiveAtIso: new Date(effectiveMs).toISOString(),
      offsetMin: Math.max(1, Math.floor((effectiveMs - startMs) / 60_000)),
      isEnforced,
    });
  };

  const cdEntries: Array<[ReturnBeforeKey, number | null]> = [
    ['drug', timing.drugCooldownSec && timing.drugCooldownSec > 0 ? startMs + timing.drugCooldownSec * 1000 : null],
    ['medical', timing.medicalCooldownSec && timing.medicalCooldownSec > 0 ? startMs + timing.medicalCooldownSec * 1000 : null],
    ['booster', timing.boosterCooldownSec && timing.boosterCooldownSec > 0 ? startMs + timing.boosterCooldownSec * 1000 : null],
    ['oc', timing.ocReadyAtIso ? Date.parse(timing.ocReadyAtIso) : null],
    ['rankedWar', timing.rankedWarStartAtIso ? Date.parse(timing.rankedWarStartAtIso) : null],
  ];
  for (const [key, rawMs] of cdEntries) {
    const rule = settings.returnBefore?.[key];
    push(key, DEADLINE_LABELS[key], rawMs, Boolean(rule?.enabled), rule?.enabled ? Number(rule.leewayMinutes) || 0 : 0);
  }

  // Natural Energy full ETA
  if (
    typeof timing.energyMax === 'number' &&
    typeof timing.energyCurrent === 'number' &&
    timing.energyCurrent < timing.energyMax
  ) {
    const inc = timing.energyIncrement ?? 5;
    const intSec = timing.energyIntervalSec ?? (timing.isDonator ? 600 : 900);
    const ticks = Math.ceil((timing.energyMax - timing.energyCurrent) / Math.max(1, inc));
    push('energyFull', 'Energy full', startMs + ticks * intSec * 1000, settings.wasteEnergyLimit !== null);
  }

  // Natural Nerve full ETA
  if (
    typeof timing.nerveMax === 'number' &&
    typeof timing.nerveCurrent === 'number' &&
    timing.nerveCurrent < timing.nerveMax
  ) {
    const inc = timing.nerveIncrement ?? 1;
    const intSec = timing.nerveIntervalSec ?? 300;
    const ticks = Math.ceil((timing.nerveMax - timing.nerveCurrent) / Math.max(1, inc));
    push('nerveFull', 'Nerve full', startMs + ticks * intSec * 1000, settings.wasteNerveLimit !== null);
  }

  list.sort((a, b) => a.offsetMin - b.offsetMin);
  return list;
}

export function computePlanningWindow(
  settings: PlannerSettings,
  nowMs: number = Date.now(),
): { startMs: number; endMs: number; totalMinutes: number } {
  const autoShiftMs = Math.max(1, Math.min(72, settings.autoShiftHours || 12)) * 3600_000;

  let startMs = nowMs;
  if (settings.departureMode === 'custom' && settings.startTimeIso) {
    const parsed = Date.parse(settings.startTimeIso);
    if (Number.isFinite(parsed)) startMs = parsed;
  }

  let endMs = startMs + autoShiftMs;
  if (settings.departureMode === 'custom' && settings.endTimeIso) {
    const parsed = Date.parse(settings.endTimeIso);
    if (Number.isFinite(parsed) && parsed > startMs) endMs = parsed;
  }

  const totalMinutes = Math.max(1, Math.min(4320, Math.floor((endMs - startMs) / 60000)));
  return { startMs, endMs: startMs + totalMinutes * 60000, totalMinutes };
}

export function evaluateMarketItems(
  items: TravelMarketItem[],
  settings: PlannerSettings,
  nowMs: number = Date.now(),
): EvaluatedMarketItem[] {
  const { startMs, totalMinutes } = computePlanningWindow(settings, nowMs);
  const transferMin = Math.max(0, Math.floor(settings.transferMinutes || 0));
  const enabledCountries = new Set<CountryCode>(settings.enabledCountries);
  const blacklisted = new Set<number>(settings.blacklistedItemIds);
  const disabledIds = new Set<number>(settings.disabledItemIds);
  // maxCashPerTrip === null means ∞ (unlimited per trip); never fall back to current wallet cash.
  const cashLimit = settings.maxCashPerTrip;

  const evaluated: EvaluatedMarketItem[] = items.map((item) => {
    const override = settings.priceOverrides[item.item_id];
    const buyCost = override?.cost !== undefined ? Math.max(0, override.cost) : Math.max(0, item.cost);
    const hasManualSell = override?.sellPrice !== undefined;
    const resolved = hasManualSell
      ? {
          rawPrice: Math.max(0, override.sellPrice!),
          effectivePrice: Math.max(0, override.sellPrice!),
          resolvedSource: 'manual' as ResolvedPriceSource,
        }
      : resolveEffectiveSellPrice(
          item,
          override?.sellSource ?? settings.priceSource,
          settings.applyMarketTax,
        );
    const rawSellPrice = resolved.rawPrice;
    const effectiveSellPrice = resolved.effectivePrice;

    const oneWayMinutes = getOneWayFlightMinutes(
      item.country_code,
      settings.travelMethod,
      settings.mailingBook,
    );
    const roundTripMinutes = oneWayMinutes * 2 + transferMin;
    const minNeeded = settings.preferredEndLocation === 'abroad' ? oneWayMinutes : roundTripMinutes;
    const fitsInWindow = minNeeded <= totalMinutes;

    const effectiveCapacity = getEffectiveCapacity(
      settings.capacity,
      item.category,
      settings.companySpecial,
    );
    const maxAffordableQty =
      cashLimit !== null && cashLimit >= 0 && buyCost > 0
        ? Math.min(effectiveCapacity, Math.floor(cashLimit / buyCost))
        : effectiveCapacity;

    const unitProfit = effectiveSellPrice - buyCost;
    const tripProfit = maxAffordableQty > 0 ? unitProfit * maxAffordableQty : 0;
    const roiPercent = buyCost > 0 ? (unitProfit / buyCost) * 100 : 0;
    const profitPerHour = roundTripMinutes > 0 ? (tripProfit / roundTripMinutes) * 60 : 0;

    const landingPrediction = predictStockAtTime(item, startMs + oneWayMinutes * 60000, nowMs);
    const isBlacklisted = blacklisted.has(item.item_id);
    const isEnabled =
      !isBlacklisted &&
      !disabledIds.has(item.item_id) &&
      enabledCountries.has(item.country_code) &&
      Boolean(settings.enabledCategories[item.category]);

    return {
      key: `${item.country_code}:${item.item_id}`,
      item,
      oneWayMinutes,
      roundTripMinutes,
      effectiveCapacity,
      maxAffordableQty,
      buyCost,
      rawSellPrice,
      effectiveSellPrice,
      resolvedSellSource: resolved.resolvedSource,
      unitProfit,
      tripProfit,
      roiPercent,
      profitPerHour,
      fitsInWindow,
      stockStatus: landingPrediction.status,
      predictedStockOnLanding: landingPrediction.stock,
      isBlacklisted,
      isEnabled,
    };
  });

  evaluated.sort((a, b) => b.profitPerHour - a.profitPerHour);
  return evaluated;
}

interface CountryItemCandidate {
  evalItem: EvaluatedMarketItem;
  availableStock: number | null; // null = ignore stock
  stockNote: string | null;
}

interface SolvedBag {
  items: PlannedBagItem[];
  totalQty: number;
  totalCost: number;
  grossProfit: number;
}

function fillBagGreedy(
  ordered: CountryItemCandidate[],
  baseCapacity: number,
  bonusCat: ItemCategory | null,
  cashBudget: number | null,
  anchor?: { index: number; qty: number },
): SolvedBag {
  let generalLeft = Math.max(1, Math.floor(baseCapacity));
  let bonusLeft = bonusCat ? 5 : 0;
  let cashLeft = cashBudget === null ? Infinity : Math.max(0, cashBudget);

  const alloc = new Map<number, { qty: number; bonusUsed: boolean }>();

  const take = (cand: CountryItemCandidate, desiredQty: number) => {
    if (desiredQty <= 0) return;
    const isBonus = bonusCat !== null && cand.evalItem.item.category === bonusCat;
    const maxSlots = isBonus ? bonusLeft + generalLeft : generalLeft;
    const affordable =
      cand.evalItem.buyCost > 0 && Number.isFinite(cashLeft)
        ? Math.floor(cashLeft / cand.evalItem.buyCost)
        : desiredQty;
    const qty = Math.min(desiredQty, maxSlots, affordable);
    if (qty <= 0) return;

    let bonusUsed = false;
    if (isBonus) {
      const fromBonus = Math.min(bonusLeft, qty);
      if (fromBonus > 0) {
        bonusLeft -= fromBonus;
        bonusUsed = true;
      }
      generalLeft -= qty - fromBonus;
    } else {
      generalLeft -= qty;
    }

    if (Number.isFinite(cashLeft)) {
      cashLeft -= qty * cand.evalItem.buyCost;
    }
    const existing = alloc.get(cand.evalItem.item.item_id);
    if (existing) {
      existing.qty += qty;
      existing.bonusUsed = existing.bonusUsed || bonusUsed;
    } else {
      alloc.set(cand.evalItem.item.item_id, { qty, bonusUsed });
    }
  };

  if (anchor) {
    const c = ordered[anchor.index];
    const maxStock = c.availableStock === null ? anchor.qty : c.availableStock;
    take(c, Math.min(anchor.qty, maxStock));
  }

  for (let i = 0; i < ordered.length; i++) {
    if (anchor && i === anchor.index) continue;
    if (generalLeft <= 0 && bonusLeft <= 0) break;
    const c = ordered[i];
    if (c.evalItem.unitProfit <= 0) continue;
    const isBonus = bonusCat !== null && c.evalItem.item.category === bonusCat;
    const maxSlots = isBonus ? bonusLeft + generalLeft : generalLeft;
    if (maxSlots <= 0) continue;
    const maxStock = c.availableStock === null ? maxSlots : c.availableStock;
    take(c, Math.min(maxSlots, maxStock));
  }

  const items: PlannedBagItem[] = [];
  let totalQty = 0;
  let totalCost = 0;
  let grossProfit = 0;

  for (const c of ordered) {
    const picked = alloc.get(c.evalItem.item.item_id);
    if (!picked || picked.qty <= 0) continue;
    const lineCost = picked.qty * c.evalItem.buyCost;
    const lineProfit = picked.qty * c.evalItem.unitProfit;
    items.push({
      itemId: c.evalItem.item.item_id,
      itemName: c.evalItem.item.item_name,
      category: c.evalItem.item.category,
      qty: picked.qty,
      buyCost: c.evalItem.buyCost,
      sellPrice: c.evalItem.effectiveSellPrice,
      totalCost: lineCost,
      profit: lineProfit,
      roiPercent: c.evalItem.roiPercent,
      resolvedSellSource: c.evalItem.resolvedSellSource,
      predictedStockOnLanding: c.availableStock,
      usedBonusSlot: picked.bonusUsed,
      stockNote:
        c.availableStock !== null && picked.qty >= c.availableStock
          ? `Takes all ~${c.availableStock} left`
          : c.stockNote,
    });
    totalQty += picked.qty;
    totalCost += lineCost;
    grossProfit += lineProfit;
  }

  return { items, totalQty, totalCost, grossProfit };
}

/**
 * Solves the optimal shopping bag for a single visit to a country.
 * Respects Torn's exact Flower/Toy Shop +5 exclusive category slots,
 * cash on hand, predicted stock, and single vs mixed-bag mode.
 */
export function solveCountryBag(
  candidates: CountryItemCandidate[],
  settings: PlannerSettings,
  cashBudget: number | null,
): SolvedBag {
  const profitable = candidates.filter(
    (c) => c.evalItem.unitProfit > 0 && (c.availableStock === null || c.availableStock > 0),
  );
  if (profitable.length === 0) {
    return { items: [], totalQty: 0, totalCost: 0, grossProfit: 0 };
  }

  const bonusCat = bonusCategoryOf(settings.companySpecial);

  if (settings.bagMode === 'single') {
    let best: SolvedBag = { items: [], totalQty: 0, totalCost: 0, grossProfit: 0 };
    for (const c of profitable) {
      const cap = getEffectiveCapacity(
        settings.capacity,
        c.evalItem.item.category,
        settings.companySpecial,
      );
      const maxStock = c.availableStock === null ? cap : c.availableStock;
      const maxCash =
        cashBudget !== null && c.evalItem.buyCost > 0
          ? Math.floor(Math.max(0, cashBudget) / c.evalItem.buyCost)
          : cap;
      const qty = Math.min(cap, maxStock, maxCash);
      if (qty <= 0) continue;
      const profit = qty * c.evalItem.unitProfit;
      if (profit > best.grossProfit) {
        best = {
          items: [
            {
              itemId: c.evalItem.item.item_id,
              itemName: c.evalItem.item.item_name,
              category: c.evalItem.item.category,
              qty,
              buyCost: c.evalItem.buyCost,
              sellPrice: c.evalItem.effectiveSellPrice,
              totalCost: qty * c.evalItem.buyCost,
              profit,
              roiPercent: c.evalItem.roiPercent,
              resolvedSellSource: c.evalItem.resolvedSellSource,
              predictedStockOnLanding: c.availableStock,
              usedBonusSlot: bonusCat === c.evalItem.item.category && qty > settings.capacity,
              stockNote:
                c.availableStock !== null && qty < cap
                  ? `Capped by ~${c.availableStock} stock`
                  : c.stockNote,
            },
          ],
          totalQty: qty,
          totalCost: qty * c.evalItem.buyCost,
          grossProfit: profit,
        };
      }
    }
    return best;
  }

  // Mixed-bag mode:
  // Always sort bonus-slot items carefully: pure unit profit wins when slots bind;
  // ROI wins when cash binds. Compare greedy-profit, greedy-ROI, and anchored searches.
  const byProfit = [...profitable].sort((a, b) => b.evalItem.unitProfit - a.evalItem.unitProfit);
  let best = fillBagGreedy(byProfit, settings.capacity, bonusCat, cashBudget);

  if (cashBudget !== null && Number.isFinite(cashBudget)) {
    const byRoi = [...profitable].sort((a, b) => {
      const ra = a.evalItem.buyCost > 0 ? a.evalItem.unitProfit / a.evalItem.buyCost : Infinity;
      const rb = b.evalItem.buyCost > 0 ? b.evalItem.unitProfit / b.evalItem.buyCost : Infinity;
      return rb - ra;
    });
    const roiBag = fillBagGreedy(byRoi, settings.capacity, bonusCat, cashBudget);
    if (roiBag.grossProfit > best.grossProfit) best = roiBag;

    // Anchor search on top 8 items by unit profit so expensive high-profit items
    // don't block cheap high-ROI filler combinations (exact for Torn's ~20-item shops).
    const limit = Math.min(8, byProfit.length);
    for (let idx = 0; idx < limit; idx++) {
      const cand = byProfit[idx];
      if (cand.evalItem.buyCost <= 0) continue;
      const maxCap = getEffectiveCapacity(
        settings.capacity,
        cand.evalItem.item.category,
        settings.companySpecial,
      );
      const maxStock = cand.availableStock === null ? maxCap : cand.availableStock;
      const maxAff = Math.floor(Math.max(0, cashBudget) / cand.evalItem.buyCost);
      const upper = Math.min(maxCap, maxStock, maxAff);
      const roiIdx = byRoi.findIndex((x) => x.evalItem.item.item_id === cand.evalItem.item.item_id);
      for (let q = 0; q <= upper; q++) {
        const trial = fillBagGreedy(byProfit, settings.capacity, bonusCat, cashBudget, {
          index: idx,
          qty: q,
        });
        if (trial.grossProfit > best.grossProfit) best = trial;
        if (roiIdx >= 0) {
          const trialRoi = fillBagGreedy(byRoi, settings.capacity, bonusCat, cashBudget, {
            index: roiIdx,
            qty: q,
          });
          if (trialRoi.grossProfit > best.grossProfit) best = trialRoi;
        }
      }
    }
  }

  return best;
}

function buildCountryGroups(
  evaluated: EvaluatedMarketItem[],
  requireEnabledCountry: boolean,
): Map<CountryCode, EvaluatedMarketItem[]> {
  const map = new Map<CountryCode, EvaluatedMarketItem[]>();
  for (const e of evaluated) {
    if (e.isBlacklisted) continue;
    if (requireEnabledCountry && !e.isEnabled) continue;
    const list = map.get(e.item.country_code);
    if (list) list.push(e);
    else map.set(e.item.country_code, [e]);
  }
  return map;
}

function makeBagCandidates(
  group: EvaluatedMarketItem[],
  respectStock: boolean,
  landMs: number,
  nowMs: number,
  consumed?: Map<string, number>,
  isLiveSnapshot: boolean = false,
  minStockProbability: number = 0.75,
  demandProfile?: DemandHourProfileMap | null,
  minStockOnLanding: number = 0,
  distCache?: Map<string, ReturnType<typeof predictStockDistributionAtTime>>,
  demandDowHourProfile?: DemandDowHourProfile | null,
): CountryItemCandidate[] {
  return group.map((e) => {
    if (!respectStock) {
      return { evalItem: e, availableStock: null, stockNote: null };
    }
    const used = consumed?.get(e.key) ?? 0;

    // When the player has just landed or is <=10m from landing, show present LIVE stock
    // instead of stale decay or hypothetical restock waves.
    if (isLiveSnapshot) {
      const liveQty = Math.max(0, e.item.stock - used);
      return {
        evalItem: e,
        availableStock: liveQty,
        stockNote: liveQty <= 0 ? 'Out of stock (live)' : 'Live stock snapshot',
      };
    }

    // Prediction Engine v2: Semi-Markov distribution over ±3% flight variance × OOS/drain uncertainty.
    // Enforce the user's probability threshold (Conservative default: 0.75 = ≥75% chance in stock).
    // For partial steady stacks in mixed bags (e.g. 10 Xanax with 28 cap), evaluate availability of the
    // achievable stack rather than falsely penalizing 10 < 28 as low probability.
    const targetQty = Math.max(
      1,
      e.item.stock > 0 ? Math.min(e.effectiveCapacity, e.item.stock) : e.effectiveCapacity,
    );
    const cacheKey = distCache ? `${e.key}:${landMs}:${targetQty}` : '';
    let dist = distCache?.get(cacheKey);
    if (!dist) {
      dist = predictStockDistributionAtTime(
        e.item,
        landMs,
        e.oneWayMinutes,
        nowMs,
        targetQty,
        demandProfile,
        demandDowHourProfile,
      );
      if (distCache) distCache.set(cacheKey, dist);
    }
    if (dist.worstCaseStock <= 0 && dist.probability < minStockProbability) {
      return {
        evalItem: e,
        availableStock: 0,
        stockNote: `Risk: ${Math.round(dist.probability * 100)}% stock chance (below ${Math.round(minStockProbability * 100)}% threshold)`,
      };
    }
    if (dist.probability < minStockProbability) {
      return {
        evalItem: e,
        availableStock: 0,
        stockNote: `Risk: ${Math.round(dist.probability * 100)}% stock chance (below ${Math.round(minStockProbability * 100)}% threshold)`,
      };
    }

    const predictedRemaining = Math.max(0, dist.stock - used);
    if (minStockOnLanding > 0 && predictedRemaining < minStockOnLanding) {
      return {
        evalItem: e,
        availableStock: 0,
        stockNote: `Predicted ~${predictedRemaining.toLocaleString()} < min ${minStockOnLanding.toLocaleString()}`,
      };
    }

    const safeStock = Math.min(dist.stock, dist.worstCaseStock > 0 ? dist.worstCaseStock : dist.stock);
    return {
      evalItem: e,
      availableStock: Math.max(0, safeStock - used),
      stockNote: dist.note,
    };
  });
}

function toPlannedTrip(params: {
  tripNumber: number;
  countryCode: CountryCode;
  bag: SolvedBag;
  outbound?: SolvedOutboundLeg | null;
  departMs: number;
  landMs: number | null;
  returnMs: number | null;
  waitMinutes?: number;
  oneWayMinutes: number;
  durationMinutes: number;
  bctCost: number;
  isCurrentTrip: boolean;
  currentPhase: PlannedTrip['currentPhase'];
  isRehab: boolean;
  isOneWayEnd: boolean;
  note: string | null;
}): PlannedTrip {
  const info = COUNTRY_MAP.get(params.countryCode)!;
  const out = params.outbound ?? null;
  const outboundProfit = out?.profit ?? 0;
  const outboundCost = out?.totalCost ?? 0;
  const outboundRevenue = out?.totalRevenue ?? 0;
  const netProfit = outboundProfit + params.bag.grossProfit - params.bctCost;
  const buyHereCash = outboundCost + params.bctCost;
  const carryFlightCash = Math.max(0, params.bag.totalCost - outboundRevenue);
  const cashNeeded = out
    ? buyHereCash + carryFlightCash
    : params.bag.totalCost + params.bctCost;
  const roi = cashNeeded > 0 ? (netProfit / cashNeeded) * 100 : 0;
  return {
    tripNumber: params.tripNumber,
    isCurrentTrip: params.isCurrentTrip,
    currentPhase: params.currentPhase,
    isRehab: params.isRehab,
    isOneWayEnd: params.isOneWayEnd,
    countryCode: params.countryCode,
    countryName: info.name,
    items: params.bag.items,
    totalQty: params.bag.totalQty,
    departAt: new Date(params.departMs).toISOString(),
    landAbroadAt: params.landMs ? new Date(params.landMs).toISOString() : null,
    returnAt: params.returnMs ? new Date(params.returnMs).toISOString() : null,
    ...(params.waitMinutes && params.waitMinutes > 0 ? { waitMinutes: params.waitMinutes } : {}),
    oneWayMinutes: params.oneWayMinutes,
    durationMinutes: params.durationMinutes,
    bctCost: params.bctCost,
    totalCashNeeded: cashNeeded,
    profit: netProfit,
    profitPerHour: params.durationMinutes > 0 ? (netProfit / params.durationMinutes) * 60 : 0,
    roiPercent: roi,
    note: params.note,
    ...(out
      ? {
          outboundItems: out.items,
          outboundCost,
          outboundRevenue,
          outboundProfit,
          noOutboundReason: out.noOutboundReason,
          inboundCost: params.bag.totalCost,
          inboundProfit: params.bag.grossProfit,
          buyHereCash,
          carryFlightCash,
        }
      : {}),
  };
}

export function generateTravelPlan(
  items: TravelMarketItem[],
  settings: PlannerSettings,
  nowMs: number = Date.now(),
  options: PlannerOptions = {},
): TravelPlanResult {
  const { startMs, endMs: rawEndMs, totalMinutes: rawTotalMinutes } = computePlanningWindow(settings, nowMs);
  const deadlines = computeDeadlines(settings, options.timing, startMs, rawEndMs);
  const totalMinutes =
    deadlines.length > 0 ? Math.max(1, Math.min(rawTotalMinutes, deadlines[0].offsetMin)) : rawTotalMinutes;
  const endMs = startMs + totalMinutes * 60_000;
  const indicators = computeTimelineIndicators(settings, options.timing, startMs, endMs);
  const maxRoundTripMinutes = computeMaxRoundTripMinutes(settings, options.timing);
  const transferMin = Math.max(0, Math.floor(settings.transferMinutes || 0));
  const bctPrice =
    settings.deductBctCost && settings.travelMethod === 'business'
      ? Math.max(0, Math.round(options.bctPrice ?? DEFAULT_BCT_PRICE))
      : 0;

  const evaluatedItems = evaluateMarketItems(items, settings, nowMs);
  const allCountryGroups = buildCountryGroups(evaluatedItems, false);
  const enabledCountryGroups = buildCountryGroups(evaluatedItems, true);
  if (maxRoundTripMinutes !== null) {
    for (const cc of [...enabledCountryGroups.keys()]) {
      const rt =
        getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook) * 2 + transferMin;
      if (rt > maxRoundTripMinutes) {
        enabledCountryGroups.delete(cc);
      }
    }
  }

  const initialConsumed = new Map<string, number>();
  const trips: PlannedTrip[] = [];
  let startOffset = 0;

  const twoWayEnabled = Boolean(options.foreignCatalog && options.foreignCatalog.length > 0);
  const outboundBuySource = options.outboundBuySource ?? 'best_bulk';
  const respectCityBuyCap = options.respectCityBuyCap ?? true;
  const outboundByCountry = twoWayEnabled
    ? buildOutboundByCountry(options.foreignCatalog!, settings)
    : null;
  let initialCityBuyLeft = respectCityBuyCap ? MAX_CITY_SHOP_BUY_PER_DAY : Number.MAX_SAFE_INTEGER;

  const solveOutboundIfEnabled = (
    cc: CountryCode,
    cashBudget: number | null,
    tripBct: number,
    cityLeft: number,
  ): SolvedOutboundLeg | null => {
    if (!outboundByCountry) return null;
    return solveCountryOutbound(
      outboundByCountry.get(cc) ?? [],
      settings,
      outboundBuySource,
      cashBudget !== null ? Math.max(0, cashBudget - tripBct) : null,
      respectCityBuyCap,
      cityLeft,
      options.marketListingsByItem,
      options.cityShopLiveStock,
    );
  };

  const minNullable = (a: number | null, b: number | null): number | null =>
    a === null ? b : b === null ? a : Math.min(a, b);
  const flyCashCap = settings.maxCarryFlightCash ?? null;

  const cashAfterOutbound = (
    cashBudget: number | null,
    tripBct: number,
    outbound: SolvedOutboundLeg | null,
  ): number | null => {
    const remTotal =
      cashBudget === null
        ? null
        : Math.max(0, cashBudget - tripBct - (outbound?.totalCost ?? 0));
    const maxCarryWallet = minNullable(remTotal, flyCashCap);
    if (maxCarryWallet === null) return null;
    return maxCarryWallet + (outbound?.totalRevenue ?? 0);
  };

  // In classic mode (no outbound buys), abroad buys are bounded by both maxCashPerTrip and maxCarryFlightCash.
  // In BETA mode, outbound buys in Torn use maxCashPerTrip while maxCarryFlightCash caps wallet cash carried abroad.
  const regularCashLimit = twoWayEnabled
    ? settings.maxCashPerTrip
    : minNullable(settings.maxCashPerTrip, flyCashCap);
  const currentTripCashLimit = minNullable(settings.cashOnHand ?? settings.maxCashPerTrip, flyCashCap);
  const minStockOnLanding = Math.max(0, Math.floor(settings.minStockOnLanding ?? 0));
  // Always use conservative >=75% availability confidence (V3 keeps Conservative strictly — no Max EV preset).
  const minProb = 0.75;
  const demandProfile = options.demandHourProfile ?? null;
  const demandDowProfile = options.demandDowHourProfile ?? null;
  // Memoize expensive quadrature stock distributions across repeated beam/gap evaluations.
  const distCache = new Map<string, ReturnType<typeof predictStockDistributionAtTime>>();

  const currentTravel: CurrentTravelState | null = options.currentTravel ?? null;
  // Mixed-bag optimization is reserved strictly for the current live flight/abroad trip.
  // Future predicted trips always use single-item loads to keep multi-trip planning fast and clear.
  const futureBagSettings: PlannerSettings =
    settings.bagMode === 'mixed' ? { ...settings, bagMode: 'single' } : settings;

  // 1. Handle current live flight / abroad state first
  if (currentTravel && currentTravel.status !== 'in_torn') {
    if (currentTravel.status === 'returning') {
      const waitMin = Math.max(1, currentTravel.timeLeftMinutes);
      const dur = Math.min(totalMinutes, waitMin + transferMin);
      trips.push({
        tripNumber: 1,
        isCurrentTrip: true,
        currentPhase: 'returning',
        isRehab: false,
        isOneWayEnd: false,
        countryCode: currentTravel.countryCode,
        countryName: currentTravel.countryName ?? 'Torn',
        items: [],
        totalQty: 0,
        departAt: new Date(startMs).toISOString(),
        landAbroadAt: null,
        returnAt: new Date(startMs + waitMin * 60000).toISOString(),
        oneWayMinutes: waitMin,
        durationMinutes: dur,
        bctCost: 0,
        totalCashNeeded: 0,
        profit: 0,
        profitPerHour: 0,
        roiPercent: 0,
        note: `Returning to Torn — next departure ready in ${waitMin + transferMin}m`,
        ...(twoWayEnabled
          ? {
              outboundItems: [],
              outboundCost: 0,
              outboundRevenue: 0,
              outboundProfit: 0,
              noOutboundReason: 'Returning to Torn',
              inboundProfit: 0,
            }
          : {}),
      });
      startOffset = dur;
    } else if (currentTravel.countryCode) {
      const cc = currentTravel.countryCode;
      const arrivalOffset =
        currentTravel.status === 'flying_to' ? Math.max(1, currentTravel.timeLeftMinutes) : 0;
      const landMs = startMs + arrivalOffset * 60000;
      const returnOneWay = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
      const fullDur = arrivalOffset + returnOneWay + transferMin;

      // Respect category/blacklist/item toggles even when already flying there
      const rawGroup = (allCountryGroups.get(cc) ?? []).filter(
        (e) =>
          Boolean(settings.enabledCategories[e.item.category]) &&
          !settings.disabledItemIds.includes(e.item.item_id),
      );
      const isNearLanding = currentTravel.status === 'in_abroad' || arrivalOffset <= 10;

      // Value currently carried travel-bag items if flying/abroad in BETA two-way mode
      const currentCarryItems: CarriedItemSaleValue[] = [];
      let currentCarryRevenue = 0;
      if (twoWayEnabled && options.carriedBagItems && options.carriedBagItems.length > 0) {
        const destCatalog = options.foreignCatalog!.filter((f) => f.country_code === cc);
        const byItemId = new Map(destCatalog.map((f) => [f.item_id, f]));
        for (const held of options.carriedBagItems) {
          const entry = byItemId.get(held.itemId);
          if (entry) {
            const hasLiveBm =
              entry.is_black_market && typeof entry.live_cost === 'number' && entry.live_cost > 0;
            const sellPrice = hasLiveBm
              ? Math.round(entry.live_cost!)
              : Math.round(entry.static_sell_price);
            const revenue = sellPrice > 0 ? sellPrice * held.qty : 0;
            currentCarryRevenue += revenue;
            currentCarryItems.push({
              itemId: held.itemId,
              itemName: held.itemName,
              qty: held.qty,
              sellPrice,
              revenue,
              priceIsLive: hasLiveBm,
              shopName: entry.shop_name,
              sellableHere: sellPrice > 0,
            });
          } else {
            currentCarryItems.push({
              itemId: held.itemId,
              itemName: held.itemName,
              qty: held.qty,
              sellPrice: 0,
              revenue: 0,
              priceIsLive: false,
              shopName: 'Not bought here',
              sellableHere: false,
            });
          }
        }
      }

      const activeCashBudget =
        currentTripCashLimit === null
          ? null
          : currentTripCashLimit + currentCarryRevenue;

      const cands = makeBagCandidates(
        rawGroup,
        settings.respectAbroadStock,
        landMs,
        nowMs,
        undefined,
        isNearLanding,
        minProb,
        demandProfile,
        minStockOnLanding,
        distCache,
        demandDowProfile,
      );
      const bag = solveCountryBag(cands, settings, activeCashBudget);

      for (const bi of bag.items) {
        const k = `${cc}:${bi.itemId}`;
        initialConsumed.set(k, (initialConsumed.get(k) ?? 0) + bi.qty);
      }

      const plannedCurrent = toPlannedTrip({
        tripNumber: 1,
        countryCode: cc,
        bag,
        outbound: twoWayEnabled
          ? {
              items: [],
              totalQty: 0,
              totalCost: 0,
              totalRevenue: currentCarryRevenue,
              profit: 0,
              cityQtyUsed: 0,
              noOutboundReason:
                currentCarryItems.length > 0
                  ? null
                  : currentTravel.status === 'in_abroad'
                    ? 'Already abroad'
                    : 'Already in flight',
            }
          : null,
        departMs: startMs,
        landMs,
        returnMs: new Date(landMs + returnOneWay * 60000).getTime(),
        oneWayMinutes: returnOneWay,
        durationMinutes: Math.min(totalMinutes, fullDur),
        bctCost: 0,
        isCurrentTrip: true,
        currentPhase: currentTravel.status,
        isRehab: false,
        isOneWayEnd: false,
        note:
          currentTravel.status === 'in_abroad'
            ? 'Currently abroad — buy this load before flying back'
            : `In flight (lands in ${arrivalOffset}m) — buy on arrival`,
      });
      if (twoWayEnabled && currentCarryItems.length > 0) {
        plannedCurrent.currentCarryItems = currentCarryItems;
        plannedCurrent.currentCarryRevenue = currentCarryRevenue;
        plannedCurrent.buyHereCash = 0;
        plannedCurrent.carryFlightCash = Math.max(0, bag.totalCost - currentCarryRevenue);
        plannedCurrent.inboundCost = bag.totalCost;
        plannedCurrent.totalCashNeeded = plannedCurrent.carryFlightCash;
      }
      trips.push(plannedCurrent);
      startOffset = fullDur;
    }
  }

  // 2. Optional Rehab Trip (if starting from Torn and not already in Switzerland)
  const alreadyVisitedSwi = trips.some((t) => t.countryCode === 'swi');
  if (settings.rehabTrip && !alreadyVisitedSwi && startOffset < totalMinutes) {
    const swiOneWay = getOneWayFlightMinutes('swi', settings.travelMethod, settings.mailingBook);
    const swiRt = swiOneWay * 2 + transferMin;
    const canRt = startOffset + swiRt <= totalMinutes;
    const canOw = settings.preferredEndLocation === 'abroad' && startOffset + swiOneWay <= totalMinutes;
    if (canRt || canOw) {
      const departMs = startMs + startOffset * 60000;
      const landMs = departMs + swiOneWay * 60000;
      const isOw = !canRt && canOw;
      const rawGroup = (allCountryGroups.get('swi') ?? []).filter(
        (e) =>
          Boolean(settings.enabledCategories[e.item.category]) &&
          !settings.disabledItemIds.includes(e.item.item_id),
      );
      const rehabCash = regularCashLimit;
      const rehabOutbound = solveOutboundIfEnabled('swi', rehabCash, bctPrice, initialCityBuyLeft);
      if (rehabOutbound) initialCityBuyLeft = Math.max(0, initialCityBuyLeft - rehabOutbound.cityQtyUsed);
      const bag = solveCountryBag(
        makeBagCandidates(
          rawGroup,
          settings.respectAbroadStock,
          landMs,
          nowMs,
          initialConsumed,
          false,
          minProb,
          demandProfile,
          minStockOnLanding,
          distCache,
          demandDowProfile,
        ),
        futureBagSettings,
        cashAfterOutbound(rehabCash, bctPrice, rehabOutbound),
      );
      for (const bi of bag.items) {
        const k = `swi:${bi.itemId}`;
        initialConsumed.set(k, (initialConsumed.get(k) ?? 0) + bi.qty);
      }

      trips.push(
        toPlannedTrip({
          tripNumber: trips.length + 1,
          countryCode: 'swi',
          bag,
          outbound: rehabOutbound,
          departMs,
          landMs,
          returnMs: isOw ? null : departMs + swiOneWay * 2 * 60000,
          oneWayMinutes: swiOneWay,
          durationMinutes: isOw ? swiOneWay : swiRt,
          bctCost: bctPrice,
          isCurrentTrip: false,
          currentPhase: null,
          isRehab: true,
          isOneWayEnd: isOw,
          note: 'Forced rehab trip ($250k+/session in Switzerland)',
        }),
      );
      startOffset += isOw ? swiOneWay : swiRt;
    }
  }

  // 3. Optimize remaining window across all enabled countries
  const alreadyEndedAbroad = trips.some((t) => t.isOneWayEnd);
  const enabledCodes = [...enabledCountryGroups.keys()];
  const preferEndAbroad = settings.preferredEndLocation === 'abroad';

  if (!alreadyEndedAbroad && startOffset < totalMinutes && enabledCodes.length > 0) {
    if (!settings.respectAbroadStock) {
      // Exact DP over minutes with at most 11 country-bag actions (globally optimal!)
      const remaining = totalMinutes - startOffset;
      const actions = enabledCodes
        .map((cc) => {
          const oneWay = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
          const rt = oneWay * 2 + transferMin;
          const group = enabledCountryGroups.get(cc) ?? [];
          const outbound = solveOutboundIfEnabled(cc, regularCashLimit, bctPrice, initialCityBuyLeft);
          const bag = solveCountryBag(
            makeBagCandidates(group, false, startMs, nowMs),
            futureBagSettings,
            cashAfterOutbound(regularCashLimit, bctPrice, outbound),
          );
          const netProfit = (outbound?.profit ?? 0) + bag.grossProfit - bctPrice;
          return { cc, oneWay, rt, bag, outbound, netProfit };
        })
        .filter((a) => a.netProfit > 0 && (a.bag.totalQty > 0 || (a.outbound?.totalQty ?? 0) > 0));

      const dp = new Float64Array(remaining + 1);
      const choice: Array<(typeof actions)[number] | null> = new Array(remaining + 1).fill(null);

      for (let t = 1; t <= remaining; t++) {
        dp[t] = dp[t - 1];
        for (const a of actions) {
          if (a.rt <= t) {
            const val = dp[t - a.rt] + a.netProfit;
            if (val > dp[t]) {
              dp[t] = val;
              choice[t] = a;
            }
          }
        }
      }

      let bestTotal = dp[remaining];
      let bestRtBudget = remaining;
      let bestFinalOw: (typeof actions)[number] | null = null;

      if (preferEndAbroad) {
        for (const a of actions) {
          if (a.oneWay <= remaining) {
            const val = dp[remaining - a.oneWay] + a.netProfit;
            if (val > bestTotal) {
              bestTotal = val;
              bestRtBudget = remaining - a.oneWay;
              bestFinalOw = a;
            }
          }
        }
      }

      const seq: Array<{ a: (typeof actions)[number]; isOw: boolean }> = [];
      let cur = bestRtBudget;
      while (cur > 0) {
        const pick = choice[cur];
        if (!pick) {
          cur -= 1;
          continue;
        }
        seq.push({ a: pick, isOw: false });
        cur -= pick.rt;
      }
      seq.reverse();
      if (bestFinalOw) seq.push({ a: bestFinalOw, isOw: true });

      let offset = startOffset;
      for (const step of seq) {
        const departMs = startMs + offset * 60000;
        const landMs = departMs + step.a.oneWay * 60000;
        const returnMs = step.isOw ? null : departMs + step.a.oneWay * 2 * 60000;
        const dur = step.isOw ? step.a.oneWay : step.a.rt;
        trips.push(
          toPlannedTrip({
            tripNumber: trips.length + 1,
            countryCode: step.a.cc,
            bag: step.a.bag,
            outbound: step.a.outbound,
            departMs,
            landMs,
            returnMs,
            oneWayMinutes: step.a.oneWay,
            durationMinutes: dur,
            bctCost: bctPrice,
            isCurrentTrip: false,
            currentPhase: null,
            isRehab: false,
            isOneWayEnd: step.isOw,
            note: step.a.bag.items.length > 1 ? `Mixed load (${step.a.bag.items.length} items)` : null,
          }),
        );
        offset += dur;
      }
    } else {
      // Stock-aware Beam Search across countries, tracking simulated depletion across all items!
      interface BeamNode {
        offset: number;
        totalProfit: number;
        totalWaitMin: number;
        endedAbroad: boolean;
        consumed: Map<string, number>;
        cityBuyLeft: number;
        trips: PlannedTrip[];
      }

      const allowPauses = Boolean(settings.allowPausesForRestock);
      const maxPauseMin = 180;
      const beamWidth = allowPauses ? 18 : 14;

      const getRestockWaitCandidates = (
        group: EvaluatedMarketItem[],
        currentMs: number,
        oneWay: number,
        timeLeft: number,
        maxWaitOverride?: number,
      ): number[] => {
        if (!allowPauses) return [];
        const maxWait =
          maxWaitOverride !== undefined
            ? Math.min(maxPauseMin, maxWaitOverride)
            : Math.min(maxPauseMin, timeLeft - oneWay);
        if (maxWait < 1) return [];
        // Guard against Torn's -3% fast-flight variance + target p80 cooldown when learned
        // so paused trips clear the Conservative ≥75% probability bar rather than coin-flipping at p50.
        const earlyBufMin = Math.ceil(oneWay * FLIGHT_TIME_VARIANCE);
        const earliestOneWay = Math.max(1, oneWay - earlyBufMin);
        const waits = new Set<number>();
        for (const e of group) {
          if (e.unitProfit <= 0) continue;
          const sp = getSawtoothParams(e.item, nowMs);
          if (!Number.isFinite(sp.nextRestockMs)) continue;
          const p80ExtraMs = sp.hasOosModel && sp.oosP80 > sp.oosP50 ? (sp.oosP80 - sp.oosP50) * 60_000 : 0;
          const intervalMs = sp.intervalMin ? sp.intervalMin * 60_000 : 0;
          let rMs = sp.nextRestockMs;
          const minLandMs = currentMs + (earliestOneWay + 1) * 60_000;
          if (rMs < minLandMs && intervalMs > 0) {
            const jumps = Math.ceil((minLandMs - rMs) / intervalMs);
            rMs += jumps * intervalMs;
          }
          for (let k = 0; k < 2; k++) {
            const wP50 = Math.ceil((rMs - earliestOneWay * 60_000 - currentMs) / 60_000);
            if (wP50 >= 1 && wP50 <= maxWait) waits.add(wP50);
            if (p80ExtraMs > 0) {
              const wP80 = Math.ceil((rMs + p80ExtraMs - earliestOneWay * 60_000 - currentMs) / 60_000);
              if (wP80 >= 1 && wP80 <= maxWait) waits.add(wP80);
            }
            if (intervalMs <= 0) break;
            rMs += intervalMs;
          }
        }
        return [...waits].sort((a, b) => a - b).slice(0, 4);
      };

      const minOneWay = Math.min(
        ...enabledCodes.map((cc) => getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook)),
      );
      let beam: BeamNode[] = [
        {
          offset: startOffset,
          totalProfit: 0,
          totalWaitMin: 0,
          endedAbroad: false,
          consumed: initialConsumed,
          cityBuyLeft: initialCityBuyLeft,
          trips: [],
        },
      ];
      const completed: BeamNode[] = [];
      let iter = 0;

      while (beam.length > 0 && iter < 48) {
        iter += 1;
        const nextBeam: BeamNode[] = [];

        for (const node of beam) {
          if (node.endedAbroad) {
            completed.push(node);
            continue;
          }
          const timeLeft = totalMinutes - node.offset;
          const currentMs = startMs + node.offset * 60_000;
          let expanded = false;

          for (const cc of enabledCodes) {
            const oneWay = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
            const rt = oneWay * 2 + transferMin;
            if (rt > timeLeft && !(preferEndAbroad && oneWay <= timeLeft)) continue;

            const group = enabledCountryGroups.get(cc) ?? [];
            const outbound = solveOutboundIfEnabled(cc, regularCashLimit, bctPrice, node.cityBuyLeft);
            const bagCash = cashAfterOutbound(regularCashLimit, bctPrice, outbound);
            const waitOptions = [0, ...getRestockWaitCandidates(group, currentMs, oneWay, timeLeft)];

            let bestImmediateProfit = -1;
            let bestImmediateOwProfit = -1;

            for (const waitMin of waitOptions) {
              const remAfterWait = timeLeft - waitMin;
              const canRt = rt <= remAfterWait;
              const canOw = preferEndAbroad && oneWay <= remAfterWait;
              if (!canRt && !canOw) continue;

              const departMs = currentMs + waitMin * 60_000;
              const landMs = departMs + oneWay * 60_000;
              const bag = solveCountryBag(
                makeBagCandidates(group, true, landMs, nowMs, node.consumed, false, minProb, demandProfile, minStockOnLanding, distCache, demandDowProfile),
                futureBagSettings,
                bagCash,
              );
              const netProfit = (outbound?.profit ?? 0) + bag.grossProfit - bctPrice;
              if ((bag.totalQty <= 0 && (outbound?.totalQty ?? 0) <= 0) || netProfit <= 0) continue;

              if (waitMin === 0) {
                if (canRt) bestImmediateProfit = netProfit;
                if (canOw) bestImmediateOwProfit = netProfit;
              } else {
                // Only keep a paused departure when it strictly beats departing immediately
                const beatsRt = canRt && netProfit > bestImmediateProfit;
                const beatsOw = canOw && netProfit > bestImmediateOwProfit;
                if (!beatsRt && !beatsOw) continue;
              }

              const pauseNote = waitMin > 0 ? `Wait ${waitMin}m for restock` : null;

              if (canRt && (waitMin === 0 || netProfit > bestImmediateProfit)) {
                expanded = true;
                const nextConsumed = new Map(node.consumed);
                for (const bi of bag.items) {
                  const k = `${cc}:${bi.itemId}`;
                  nextConsumed.set(k, (nextConsumed.get(k) ?? 0) + bi.qty);
                }
                const loadNote = bag.items.length > 1 ? `Mixed load (${bag.items.length} items)` : null;
                const trip = toPlannedTrip({
                  tripNumber: node.trips.length + 1,
                  countryCode: cc,
                  bag,
                  outbound,
                  departMs,
                  landMs,
                  returnMs: departMs + oneWay * 2 * 60_000,
                  waitMinutes: waitMin,
                  oneWayMinutes: oneWay,
                  durationMinutes: rt,
                  bctCost: bctPrice,
                  isCurrentTrip: false,
                  currentPhase: null,
                  isRehab: false,
                  isOneWayEnd: false,
                  note: [pauseNote, loadNote].filter(Boolean).join(' · ') || null,
                });
                nextBeam.push({
                  offset: node.offset + waitMin + rt,
                  totalProfit: node.totalProfit + netProfit,
                  totalWaitMin: node.totalWaitMin + waitMin,
                  endedAbroad: false,
                  consumed: nextConsumed,
                  cityBuyLeft: Math.max(0, node.cityBuyLeft - (outbound?.cityQtyUsed ?? 0)),
                  trips: [...node.trips, trip],
                });
              }

              if (canOw && remAfterWait < rt + minOneWay && (waitMin === 0 || netProfit > bestImmediateOwProfit)) {
                expanded = true;
                const loadNote =
                  bag.items.length > 1 ? `Final 1-way mixed (${bag.items.length} items)` : 'Final 1-way flight';
                const trip = toPlannedTrip({
                  tripNumber: node.trips.length + 1,
                  countryCode: cc,
                  bag,
                  outbound,
                  departMs,
                  landMs,
                  returnMs: null,
                  waitMinutes: waitMin,
                  oneWayMinutes: oneWay,
                  durationMinutes: oneWay,
                  bctCost: bctPrice,
                  isCurrentTrip: false,
                  currentPhase: null,
                  isRehab: false,
                  isOneWayEnd: true,
                  note: [pauseNote, loadNote].filter(Boolean).join(' · ') || null,
                });
                completed.push({
                  offset: node.offset + waitMin + oneWay,
                  totalProfit: node.totalProfit + netProfit,
                  totalWaitMin: node.totalWaitMin + waitMin,
                  endedAbroad: true,
                  consumed: node.consumed,
                  cityBuyLeft: Math.max(0, node.cityBuyLeft - (outbound?.cityQtyUsed ?? 0)),
                  trips: [...node.trips, trip],
                });
              }
            }
          }

          if (!expanded) completed.push(node);
        }

        // Rank by realized profit + optimistic time-left potential with Time-Bucketed Pareto diversity
        // so short filler routes in earlier 30m buckets survive alongside longer high-profit flights.
        const bestRate =
          nextBeam.length > 0
            ? Math.max(
                0,
                ...nextBeam.map((n) => (n.offset > startOffset ? n.totalProfit / (n.offset - startOffset) : 0)),
              )
            : 0;
        const scoreNode = (n: BeamNode) => n.totalProfit + (totalMinutes - n.offset) * bestRate * 0.55;
        nextBeam.sort((a, b) => {
          const sa = scoreNode(a);
          const sb = scoreNode(b);
          if (sb !== sa) return sb - sa;
          if (a.totalWaitMin !== b.totalWaitMin) return a.totalWaitMin - b.totalWaitMin;
          return b.totalProfit - a.totalProfit;
        });
        const kept: BeamNode[] = [];
        const keptSet = new Set<BeamNode>();
        const bucketBest = new Map<number, BeamNode>();
        for (const n of nextBeam) {
          const bucket = Math.floor(n.offset / 30);
          if (!bucketBest.has(bucket)) bucketBest.set(bucket, n);
        }
        const eliteLimit = Math.max(4, beamWidth - Math.min(6, bucketBest.size));
        for (const n of nextBeam) {
          if (kept.length >= eliteLimit) break;
          kept.push(n);
          keptSet.add(n);
        }
        for (const n of bucketBest.values()) {
          if (kept.length >= beamWidth) break;
          if (!keptSet.has(n)) {
            kept.push(n);
            keptSet.add(n);
          }
        }
        for (const n of nextBeam) {
          if (kept.length >= beamWidth) break;
          if (!keptSet.has(n)) {
            kept.push(n);
            keptSet.add(n);
          }
        }
        beam = kept;
      }

      for (const node of beam) completed.push(node);
      completed.sort((a, b) => {
        if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
        if (a.totalWaitMin !== b.totalWaitMin) return a.totalWaitMin - b.totalWaitMin;
        return b.offset - a.offset;
      });

      const winningTrips = completed[0]?.trips ?? [];

      // Post-pass: fill any idle pause window (waitMinutes >= shortest enabled RT) with profitable
      // short round trips without shifting the paused trip's departure timestamp or cannibalizing
      // stock / Torn City daily buy cap reserved for later trips in the plan.
      const rtByCountry = new Map<CountryCode, { oneWay: number; rt: number }>();
      for (const cc of enabledCodes) {
        const oneWay = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
        rtByCountry.set(cc, { oneWay, rt: oneWay * 2 + transferMin });
      }
      const minRt = Math.min(...[...rtByCountry.values()].map((v) => v.rt));
      const allTripsForCity = [...winningTrips];
      let globalCityBuyLeft = initialCityBuyLeft;
      if (twoWayEnabled) {
        for (const t of allTripsForCity) {
          const used = (t.outboundItems ?? []).reduce(
            (s, item) => s + (item.buySource === 'city_buy' ? item.qty : 0),
            0,
          );
          globalCityBuyLeft = Math.max(0, globalCityBuyLeft - used);
        }
      }

      const replaceWaitNote = (note: string | null, newWaitMin: number): string | null => {
        const parts = (note ?? '')
          .split(' · ')
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && !/^Wait \d+m for restock$/.test(s));
        if (newWaitMin > 0) parts.unshift(`Wait ${newWaitMin}m for restock`);
        return parts.length > 0 ? parts.join(' · ') : null;
      };

      const leavesLaterTripsValid = (
        laterTrips: PlannedTrip[],
        baseConsumed: Map<string, number>,
        extraConsumed: Map<string, number>,
      ): boolean => {
        const running = new Map<string, number>(baseConsumed);
        for (const [k, qty] of extraConsumed) {
          running.set(k, (running.get(k) ?? 0) + qty);
        }
        for (const later of laterTrips) {
          if (!later.countryCode || later.currentPhase === 'returning') continue;
          const group = enabledCountryGroups.get(later.countryCode);
          if (!group) continue;
          const landMs = later.landAbroadAt ? Date.parse(later.landAbroadAt) : Date.parse(later.departAt);
          for (const bi of later.items) {
            const k = `${later.countryCode}:${bi.itemId}`;
            if ((extraConsumed.get(k) ?? 0) > 0) {
              const ev = group.find((e) => e.item.item_id === bi.itemId);
              if (!ev) return false;
              const used = running.get(k) ?? 0;
              const targetQty = Math.max(
                1,
                ev.item.stock > 0 ? Math.min(ev.effectiveCapacity, ev.item.stock) : ev.effectiveCapacity,
              );
              const cacheKey = `${k}:${landMs}:${targetQty}`;
              let dist = distCache.get(cacheKey);
              if (!dist) {
                dist = predictStockDistributionAtTime(
                  ev.item,
                  landMs,
                  ev.oneWayMinutes,
                  nowMs,
                  targetQty,
                  demandProfile,
                  demandDowProfile,
                );
                distCache.set(cacheKey, dist);
              }
              const remaining = Math.max(0, dist.stock - used);
              if (minStockOnLanding > 0 && remaining < minStockOnLanding) return false;
              const safe = Math.min(dist.stock, dist.worstCaseStock > 0 ? dist.worstCaseStock : dist.stock);
              if (safe - used < bi.qty) return false;
            }
            running.set(k, (running.get(k) ?? 0) + bi.qty);
          }
        }
        return true;
      };

      interface GapNode {
        offsetMin: number;
        totalProfit: number;
        totalWaitMin: number;
        added: Map<string, number>;
        cityUsed: number;
        trips: PlannedTrip[];
      }

      const solvePauseGap = (
        gapStartMs: number,
        gapDuration: number,
        baseConsumed: Map<string, number>,
        laterTrips: PlannedTrip[],
        cityBuyCap: number,
      ): GapNode | null => {
        if (!allowPauses || gapDuration < minRt) return null;
        const maxDepth = Math.min(12, Math.floor(gapDuration / minRt));
        const gapBeamWidth = 8;
        let gBeam: GapNode[] = [
          { offsetMin: 0, totalProfit: 0, totalWaitMin: 0, added: new Map(), cityUsed: 0, trips: [] },
        ];
        const gDone: GapNode[] = [];

        for (let depth = 0; depth < maxDepth && gBeam.length > 0; depth++) {
          const nextG: GapNode[] = [];
          for (const g of gBeam) {
            const rem = gapDuration - g.offsetMin;
            if (rem < minRt) {
              gDone.push(g);
              continue;
            }
            const curMs = gapStartMs + g.offsetMin * 60_000;
            let expanded = false;

            const mergedConsumed = new Map<string, number>(baseConsumed);
            for (const [k, qty] of g.added) {
              mergedConsumed.set(k, (mergedConsumed.get(k) ?? 0) + qty);
            }

            for (const cc of enabledCodes) {
              const timing = rtByCountry.get(cc)!;
              if (timing.rt > rem) continue;
              const group = enabledCountryGroups.get(cc) ?? [];
              const outbound = solveOutboundIfEnabled(
                cc,
                regularCashLimit,
                bctPrice,
                Math.max(0, cityBuyCap - g.cityUsed),
              );
              const bagCash = cashAfterOutbound(regularCashLimit, bctPrice, outbound);
              const slack = rem - timing.rt;

              // Prefer departing immediately (delay = 0) so any leftover slack pads the target trip;
              // fall back to restock-aligned delays inside slack only if delay = 0 is unprofitable.
              const evalAtDelay = (delay: number): { bag: SolvedBag; netProfit: number; departMs: number; landMs: number } | null => {
                const departMs = curMs + delay * 60_000;
                const landMs = departMs + timing.oneWay * 60_000;
                const bag = solveCountryBag(
                  makeBagCandidates(
                    group,
                    true,
                    landMs,
                    nowMs,
                    mergedConsumed,
                    false,
                    minProb,
                    demandProfile,
                    minStockOnLanding,
                    distCache,
                    demandDowProfile,
                  ),
                  futureBagSettings,
                  bagCash,
                );
                const netProfit = (outbound?.profit ?? 0) + bag.grossProfit - bctPrice;
                if ((bag.totalQty <= 0 && (outbound?.totalQty ?? 0) <= 0) || netProfit <= 0) return null;
                return { bag, netProfit, departMs, landMs };
              };

              let picked = evalAtDelay(0);
              let pickedDelay = 0;
              if (!picked && slack >= 1) {
                const restockDelays = getRestockWaitCandidates(group, curMs, timing.oneWay, rem, slack).slice(0, 2);
                for (const d of restockDelays) {
                  const cand = evalAtDelay(d);
                  if (cand && (!picked || cand.netProfit > picked.netProfit)) {
                    picked = cand;
                    pickedDelay = d;
                  }
                }
              }
              if (!picked) continue;

              const nextAdded = new Map(g.added);
              for (const bi of picked.bag.items) {
                const k = `${cc}:${bi.itemId}`;
                nextAdded.set(k, (nextAdded.get(k) ?? 0) + bi.qty);
              }
              if (!leavesLaterTripsValid(laterTrips, baseConsumed, nextAdded)) continue;

              expanded = true;
              const pauseNote = pickedDelay > 0 ? `Wait ${pickedDelay}m for restock` : null;
              const loadNote =
                picked.bag.items.length > 1 ? `Mixed load (${picked.bag.items.length} items)` : null;
              const fillerTrip = toPlannedTrip({
                tripNumber: 0,
                countryCode: cc,
                bag: picked.bag,
                outbound,
                departMs: picked.departMs,
                landMs: picked.landMs,
                returnMs: picked.departMs + timing.oneWay * 2 * 60_000,
                waitMinutes: pickedDelay,
                oneWayMinutes: timing.oneWay,
                durationMinutes: timing.rt,
                bctCost: bctPrice,
                isCurrentTrip: false,
                currentPhase: null,
                isRehab: false,
                isOneWayEnd: false,
                note: [pauseNote, loadNote].filter(Boolean).join(' · ') || null,
              });
              nextG.push({
                offsetMin: g.offsetMin + pickedDelay + timing.rt,
                totalProfit: g.totalProfit + picked.netProfit,
                totalWaitMin: g.totalWaitMin + pickedDelay,
                added: nextAdded,
                cityUsed: g.cityUsed + (outbound?.cityQtyUsed ?? 0),
                trips: [...g.trips, fillerTrip],
              });
            }
            if (!expanded && g.trips.length > 0) gDone.push(g);
          }
          nextG.sort((a, b) => {
            if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
            if (a.totalWaitMin !== b.totalWaitMin) return a.totalWaitMin - b.totalWaitMin;
            return a.offsetMin - b.offsetMin;
          });
          gBeam = nextG.slice(0, gapBeamWidth);
        }

        for (const g of gBeam) {
          if (g.trips.length > 0) gDone.push(g);
        }
        gDone.sort((a, b) => {
          if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
          if (a.totalWaitMin !== b.totalWaitMin) return a.totalWaitMin - b.totalWaitMin;
          return b.offsetMin - a.offsetMin;
        });
        return gDone[0]?.trips.length ? gDone[0] : null;
      };

      const filledTrips: PlannedTrip[] = [];
      const consumedSoFar = new Map<string, number>(initialConsumed);
      const minWindowStartMs = startMs + startOffset * 60_000;

      for (let i = 0; i < winningTrips.length; i++) {
        const anchor = winningTrips[i];
        const origWait = anchor.waitMinutes ?? 0;
        let updatedAnchor: PlannedTrip = anchor;

        if (allowPauses && origWait >= minRt) {
          const gapEndMs = Date.parse(anchor.departAt);
          const prevTrip = filledTrips[filledTrips.length - 1] ?? trips[trips.length - 1];
          const prevReadyMs = prevTrip?.returnAt
            ? Date.parse(prevTrip.returnAt) + transferMin * 60_000
            : minWindowStartMs;
          const gapStartMs = Math.max(minWindowStartMs, prevReadyMs, gapEndMs - origWait * 60_000);
          const effectiveGap = Math.floor((gapEndMs - gapStartMs) / 60_000);

          if (effectiveGap >= minRt) {
            const bestGap = solvePauseGap(
              gapStartMs,
              effectiveGap,
              consumedSoFar,
              winningTrips.slice(i),
              globalCityBuyLeft,
            );
            if (bestGap) {
              for (const ft of bestGap.trips) {
                filledTrips.push(ft);
              }
              for (const [k, qty] of bestGap.added) {
                consumedSoFar.set(k, (consumedSoFar.get(k) ?? 0) + qty);
              }
              globalCityBuyLeft = Math.max(0, globalCityBuyLeft - bestGap.cityUsed);
              const leftoverWait = Math.max(0, effectiveGap - bestGap.offsetMin);
              const { waitMinutes: _oldWait, ...anchorRest } = anchor;
              updatedAnchor = {
                ...anchorRest,
                ...(leftoverWait > 0 ? { waitMinutes: leftoverWait } : {}),
                note: replaceWaitNote(anchor.note, leftoverWait),
              };
            }
          }
        }

        filledTrips.push(updatedAnchor);
        if (updatedAnchor.countryCode && updatedAnchor.currentPhase !== 'returning') {
          for (const bi of updatedAnchor.items) {
            const k = `${updatedAnchor.countryCode}:${bi.itemId}`;
            consumedSoFar.set(k, (consumedSoFar.get(k) ?? 0) + bi.qty);
          }
        }
      }

      for (const t of filledTrips) {
        trips.push({ ...t, tripNumber: trips.length + 1 });
      }
    }
  }

  const totalProfit = trips.reduce((s, t) => s + t.profit, 0);
  const totalOutboundProfit = trips.reduce((s, t) => s + (t.outboundProfit ?? 0), 0);
  const totalInboundProfit = trips.reduce((s, t) => s + (t.inboundProfit ?? (t.profit + t.bctCost)), 0);
  const totalCashTurnover = trips.reduce((s, t) => s + t.totalCashNeeded, 0);
  const peakCashRequired = trips.reduce((m, t) => Math.max(m, t.totalCashNeeded), 0);
  const totalItemsBought = trips.reduce((s, t) => s + t.totalQty, 0);
  const totalFlightMinutes = trips.reduce((s, t) => s + t.durationMinutes, 0);
  const idleMinutes = Math.max(0, totalMinutes - totalFlightMinutes);
  const utilizationPercent =
    totalMinutes > 0 ? Math.min(100, (totalFlightMinutes / totalMinutes) * 100) : 0;
  const lastTrip = trips[trips.length - 1];
  const endsAbroad = Boolean(lastTrip?.isOneWayEnd);

  // Enrich every trip with sawtooth forecast series, landing prediction metadata, & runner-up alternative item
  const cashForAlt = twoWayEnabled ? minNullable(regularCashLimit, flyCashCap) : regularCashLimit;
  const enrichedTrips: PlannedTrip[] = trips.map((trip) => {
    if (!trip.countryCode || trip.currentPhase === 'returning') return trip;
    const landMs = trip.landAbroadAt ? Date.parse(trip.landAbroadAt) : Date.parse(trip.departAt);
    const group = allCountryGroups.get(trip.countryCode) ?? [];
    const primaryBag = trip.items[0];
    const primaryEval = primaryBag
      ? group.find((e) => e.item.item_id === primaryBag.itemId)
      : undefined;

    let predictedStockOnLanding: number | null = primaryBag?.predictedStockOnLanding ?? null;
    let worstCaseStockOnLanding: number | null = null;
    let stockProbability: number | undefined;
    let expectedProfit: number | undefined;
    let predictionModel: PlannedTrip['predictionModel'];
    let oosCooldownP20Min: number | null = null;
    let oosCooldownP50Min: number | null = null;
    let oosCooldownP80Min: number | null = null;
    let conformalLowMin: number | null = null;
    let conformalHighMin: number | null = null;
    let hazardProb: number | null = null;
    let peakP90Qty: number | null = null;
    const isLiveSnapshot =
      trip.isCurrentTrip &&
      (trip.currentPhase === 'in_abroad' ||
        (trip.currentPhase === 'flying_to' && (landMs - nowMs) / 60_000 <= 10));
    let predictedStockStatus: EvaluatedMarketItem['stockStatus'] = 'in_stock';
    let predictedRestockAtIso: string | null = null;
    let restockIntervalMin: number | null = null;
    let restockStddevMin: number | null = null;
    let avgStockDurationMin: number | null = null;
    let dataAgeMinutes: number | null = null;
    let forecastSeries: StockForecastPoint[] = [];

    if (primaryEval) {
      if (isLiveSnapshot) {
        predictedStockOnLanding = primaryEval.item.stock;
        worstCaseStockOnLanding = primaryEval.item.stock;
        stockProbability = primaryEval.item.stock > 0 ? 1 : 0;
        expectedProfit = trip.profit * stockProbability;
        predictionModel = 'live';
        predictedStockStatus =
          primaryEval.item.stock <= 0
            ? 'out_of_stock'
            : primaryEval.item.stock <= 50
              ? 'low_stock'
              : 'in_stock';
      } else {
        const dist = predictStockDistributionAtTime(
          primaryEval.item,
          landMs,
          primaryEval.oneWayMinutes,
          nowMs,
          Math.max(1, primaryBag?.qty ?? 1),
          options.demandHourProfile ?? null,
          options.demandDowHourProfile ?? null,
        );
        predictedStockOnLanding = dist.stock;
        worstCaseStockOnLanding = dist.worstCaseStock;
        stockProbability = dist.probability;
        expectedProfit = Math.round(trip.profit * dist.probability);
        predictionModel = dist.predictionModel;
        oosCooldownP20Min = dist.oosP20Min;
        oosCooldownP50Min = dist.oosP50Min;
        oosCooldownP80Min = dist.oosP80Min;
        conformalLowMin = dist.conformalLowMin;
        conformalHighMin = dist.conformalHighMin;
        hazardProb = dist.hazardProb;
        peakP90Qty = dist.peakQty;
        predictedStockStatus = dist.worstCaseStock <= 0 ? 'out_of_stock' : dist.status;
      }
      const params = getSawtoothParams(primaryEval.item, nowMs);
      predictedRestockAtIso = Number.isFinite(params.nextRestockMs)
        ? new Date(params.nextRestockMs).toISOString()
        : null;
      restockIntervalMin = params.intervalMin;
      restockStddevMin = primaryEval.item.restock_interval_stddev_min ?? null;
      avgStockDurationMin = primaryEval.item.avg_stock_duration_min ?? null;
      const updatedMs = primaryEval.item.source_updated_at
        ? Date.parse(primaryEval.item.source_updated_at)
        : Date.parse(primaryEval.item.stock_updated_at);
      dataAgeMinutes = Number.isFinite(updatedMs)
        ? Math.max(0, Math.round((nowMs - updatedMs) / 60_000))
        : null;
      forecastSeries = generateStockForecastSeries(primaryEval.item, startMs, endMs, nowMs);
    }

    // Best alternative item in the same country not already used as the primary bag item
    const usedIds = new Set(trip.items.map((i) => i.itemId));
    let alternativeItem: AlternativeBagItem | null = null;
    const altCandidates = group
      .filter(
        (e) =>
          !usedIds.has(e.item.item_id) &&
          e.unitProfit > 0 &&
          Boolean(settings.enabledCategories[e.item.category]) &&
          !settings.disabledItemIds.includes(e.item.item_id),
      )
      .map((e) => {
        const cap = getEffectiveCapacity(settings.capacity, e.item.category, settings.companySpecial);
        const dist = isLiveSnapshot
          ? {
              stock: e.item.stock,
              probability: e.item.stock > 0 ? 1 : 0,
              status: (e.item.stock <= 0 ? 'out_of_stock' : e.item.stock <= 50 ? 'low_stock' : 'in_stock') as EvaluatedMarketItem['stockStatus'],
            }
          : predictStockDistributionAtTime(
              e.item,
              landMs,
              e.oneWayMinutes,
              nowMs,
              cap,
              options.demandHourProfile ?? null,
              options.demandDowHourProfile ?? null,
            );
        const meetsMinStock =
          !settings.respectAbroadStock ||
          isLiveSnapshot ||
          minStockOnLanding <= 0 ||
          dist.stock >= minStockOnLanding;
        const maxStock = settings.respectAbroadStock ? (meetsMinStock ? dist.stock : 0) : cap;
        const limitCash = trip.isCurrentTrip ? currentTripCashLimit : cashForAlt;
        const maxAff =
          limitCash !== null && e.buyCost > 0
            ? Math.floor(Math.max(0, limitCash) / e.buyCost)
            : cap;
        const qty = Math.min(cap, maxStock, maxAff);
        const profit = qty * e.unitProfit;
        return { e, pred: dist, qty, profit, ev: profit * dist.probability };
      })
      .filter((x) => x.qty > 0 && x.profit > 0)
      .sort((a, b) => b.ev - a.ev);

    if (altCandidates[0]) {
      const top = altCandidates[0];
      alternativeItem = {
        itemId: top.e.item.item_id,
        itemName: top.e.item.item_name,
        category: top.e.item.category,
        qty: top.qty,
        profit: top.profit,
        predictedStockOnLanding: top.pred.stock,
        stockProbability: top.pred.probability,
        stockStatus: top.pred.status,
        forecastSeries: generateStockForecastSeries(top.e.item, startMs, endMs, nowMs),
      };
    }

    const stockDotColor = computeHonestStockDot(
      stockProbability,
      worstCaseStockOnLanding,
      predictedStockOnLanding,
      isLiveSnapshot,
    );
    const primaryLiquidity = primaryEval ? computeLiquidityTier(primaryEval.item) : undefined;
    const carryCashForMug = trip.carryFlightCash ?? trip.totalCashNeeded;
    const mug = computeMugRiskAdvisory(carryCashForMug, trip.countryCode);

    return {
      ...trip,
      primaryItemId: primaryBag?.itemId ?? null,
      predictedStockOnLanding,
      worstCaseStockOnLanding,
      stockProbability,
      expectedProfit,
      predictionModel,
      oosCooldownP20Min,
      oosCooldownP50Min,
      oosCooldownP80Min,
      conformalLowMin,
      conformalHighMin,
      hazardProb,
      peakP90Qty,
      isLiveSnapshot,
      predictedStockStatus,
      predictedRestockAtIso,
      restockIntervalMin,
      restockStddevMin,
      avgStockDurationMin,
      dataAgeMinutes,
      forecastSeries,
      alternativeItem,
      stockDotColor,
      primaryLiquidity,
      mugRiskLevel: mug.level,
      mugRiskNote: mug.note,
    };
  });

  return {
    windowStartIso: new Date(startMs).toISOString(),
    windowEndIso: new Date(rawEndMs).toISOString(),
    effectiveEndIso: new Date(endMs).toISOString(),
    totalWindowMinutes: totalMinutes,
    maxRoundTripMinutes,
    deadlines,
    indicators,
    eventNotice: getActiveTornEventNotice(nowMs),
    bctPrice,
    trips: enrichedTrips,
    summary: {
      totalProfit,
      ...(twoWayEnabled ? { totalOutboundProfit, totalInboundProfit } : {}),
      totalCashTurnover,
      peakCashRequired,
      totalTrips: trips.length,
      totalItemsBought,
      totalFlightMinutes,
      idleMinutes,
      utilizationPercent,
      profitPerHour: totalMinutes > 0 ? (totalProfit / totalMinutes) * 60 : 0,
      endsAbroad,
      endLocationLabel: endsAbroad ? lastTrip.countryName : 'Torn',
    },
    evaluatedItems,
  };
}
