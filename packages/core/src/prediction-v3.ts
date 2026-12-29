import { BCT_ITEM_ID } from './constants.js';
import type {
  CountryCode,
  DemandDowHourProfile,
  ItemCategory,
  MugRiskLevel,
  StockDotColor,
  StockLiquidity,
  TornEventNotice,
  TravelMarketItem,
} from './types.js';

/** Empirical-Bayes Weibull priors (k, lambda_min) per category when an item has < 3 cycles. */
const CATEGORY_WEIBULL_PRIOR: Record<ItemCategory, { k: number; lam: number }> = {
  plushie: { k: 2.6, lam: 17 },
  flower: { k: 2.2, lam: 54 },
  drug: { k: 1.8, lam: 135 },
  contraband: { k: 1.2, lam: 185 },
  other: { k: 1.6, lam: 68 },
};

const HIGH_MUG_COUNTRIES = new Set<CountryCode>(['sou', 'uae', 'cay', 'chi']);
const MID_MUG_COUNTRIES = new Set<CountryCode>(['jap', 'swi', 'uni', 'arg', 'haw']);

/** Weibull survival function S(t) = exp(-(t/lam)^k) for t >= 0. */
export function weibullSurvival(tMin: number, k: number, lam: number): number {
  if (tMin <= 0) return 1;
  if (!Number.isFinite(k) || !Number.isFinite(lam) || k <= 0 || lam <= 0) return 0;
  return Math.exp(-Math.pow(tMin / lam, k));
}

/**
 * Conditional restock arrival probability P(T <= elapsed + delta | T > elapsed).
 * Smoothly climbs for overdue OOS items instead of jumping abruptly by a full cycle.
 */
export function weibullConditionalProb(
  elapsedOosMin: number,
  windowDeltaMin: number,
  k: number,
  lam: number,
): number {
  if (windowDeltaMin <= 0) return 0;
  const e = Math.max(0, elapsedOosMin);
  const sNow = weibullSurvival(e, k, lam);
  if (sNow <= 1e-6) return 1;
  const sFuture = weibullSurvival(e + windowDeltaMin, k, lam);
  return Math.max(0, Math.min(1, 1 - sFuture / sNow));
}

/** Returns blended Weibull (k, lambda) using Empirical-Bayes shrinkage toward category prior. */
export function resolveWeibullParams(item: TravelMarketItem): { k: number; lam: number; calibrated: boolean } {
  const prior = CATEGORY_WEIBULL_PRIOR[item.category];
  const rawK = Number(item.weibull_shape_k);
  const rawLam = Number(item.weibull_scale_lam);
  const n = Math.max(0, Math.floor(item.oos_samples ?? item.cycle_samples ?? 0));
  if (!Number.isFinite(rawK) || !Number.isFinite(rawLam) || rawK <= 0 || rawLam <= 0 || n < 3) {
    return { ...prior, calibrated: false };
  }
  const w = Math.min(1, n / 8);
  const k = Math.max(0.6, Math.min(8, w * rawK + (1 - w) * prior.k));
  const lam = Math.max(5, w * rawLam + (1 - w) * prior.lam);
  return { k, lam, calibrated: true };
}

/** Clamped 168-cell UTC Day-of-Week x Hour multiplier (falls back cleanly to 1.0). */
export function getDowHourMultiplier(
  utcDow: number,
  utcHour: number,
  profile?: DemandDowHourProfile | null,
): number {
  if (!profile) return 1;
  const d = ((utcDow % 7) + 7) % 7;
  const h = ((utcHour % 24) + 24) % 24;
  const v = profile[d]?.[h];
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0.5 && v <= 2.2) return v;
  return 1;
}

/** Empirical live velocity ratio clamped [0.6, 2.2] to avoid runaway noise. */
export function getClampedEwmaRatio(item: TravelMarketItem): number {
  const r = Number(item.ewma_drain_ratio);
  if (!Number.isFinite(r) || r <= 0) return 1;
  return Math.max(0.6, Math.min(2.2, r));
}

/**
 * Classifies how quickly a returned item converts back to cash in Torn.
 * City Shop / Flight Club instant buybacks & Xanax always score `instant`.
 */
export function computeLiquidityTier(
  item: Pick<TravelMarketItem, 'item_id' | 'category' | 'city_shop_price' | 'flightclub_price' | 'total_bazaars'>,
): StockLiquidity {
  if (
    (item.city_shop_price !== null && item.city_shop_price !== undefined && item.city_shop_price > 0) ||
    (item.flightclub_price !== null && item.flightclub_price !== undefined && item.flightclub_price > 0) ||
    item.item_id === 206 || // Xanax
    item.item_id === BCT_ITEM_ID
  ) {
    return 'instant';
  }
  const bz = Math.max(0, Number(item.total_bazaars ?? 0));
  if (item.category === 'plushie' || item.category === 'flower' || bz >= 15) return 'fast';
  if (bz >= 4 || item.category === 'drug') return 'moderate';
  return 'illiquid';
}

/**
 * Honest stock indicator dot:
 * - green: >=85% arrival probability AND worst-case > 0 (or live healthy stock > 50)
 * - amber: 75-84% arrival probability OR wave-edge (expected >=75% but worst-case hits 0)
 * - red: <75% arrival probability or live out-of-stock
 */
export function computeHonestStockDot(
  probability: number | null | undefined,
  worstCaseStock: number | null | undefined,
  nominalStock: number | null | undefined,
  isLiveSnapshot: boolean = false,
): StockDotColor {
  if (isLiveSnapshot) {
    if ((nominalStock ?? 0) <= 0) return 'red';
    if ((nominalStock ?? 0) <= 50) return 'amber';
    return 'green';
  }
  if ((nominalStock ?? 0) <= 0) return 'red';
  const p = typeof probability === 'number' && Number.isFinite(probability) ? probability : 0;
  if (p < 0.75) return 'red';
  if (p < 0.85 || (worstCaseStock !== null && worstCaseStock !== undefined && worstCaseStock <= 0)) {
    return 'amber';
  }
  return 'green';
}

/** Pure mug-risk advisory for flying with cash (recommends Fly $0 / vaulting above $1M). */
export function computeMugRiskAdvisory(
  carryFlightCash: number,
  countryCode: CountryCode | null,
): { level: MugRiskLevel; note: string | null } {
  const cash = Math.max(0, Number(carryFlightCash) || 0);
  if (cash <= 0) return { level: 'safe', note: 'Mug-safe ($0 carried)' };
  if (cash < 250_000) return { level: 'low', note: null };
  if (!countryCode) return { level: 'low', note: null };
  const isHigh = HIGH_MUG_COUNTRIES.has(countryCode);
  const isMid = MID_MUG_COUNTRIES.has(countryCode);
  if (cash >= 5_000_000 && isHigh) {
    return {
      level: 'high',
      note: 'High mug risk — buy within 15s grace period, use Cayman/faction vault, or Fly $0 via BETA outbound.',
    };
  }
  if (cash >= 1_000_000 && (isHigh || isMid)) {
    return {
      level: 'elevated',
      note: 'Carrying >$1M abroad — keep wallet tight and buy fast inside the 15s landing protection window.',
    };
  }
  return { level: 'low', note: null };
}

/** Lightweight Torn event calendar flagging periods where historical drain/price baselines skew. */
export function getActiveTornEventNotice(nowMs: number = Date.now()): TornEventNotice | null {
  const d = new Date(nowMs);
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if (month === 5 && (day === 17 || day === 18 || day === 19)) {
    return {
      name: 'Museum Day',
      drainImpact: 'high',
      note: 'Plushie & flower drain and prices spike heavily around May 18 — verify live stock before flying.',
    };
  }
  if (month === 2 && day >= 13 && day <= 15) {
    return {
      name: "Valentine's Day",
      drainImpact: 'moderate',
      note: 'Increased candy/flower demand — double-check restock timing.',
    };
  }
  if ((month === 10 && day >= 25) || (month === 11 && day === 1)) {
    return {
      name: 'Halloweek',
      drainImpact: 'high',
      note: 'Elevated global activity and drug/med drain during Halloweek.',
    };
  }
  if (month === 12 && day >= 19 && day <= 31) {
    return {
      name: 'Christmas Town',
      drainImpact: 'moderate',
      note: 'Seasonal activity skews typical overseas restock drain rates.',
    };
  }
  return null;
}
