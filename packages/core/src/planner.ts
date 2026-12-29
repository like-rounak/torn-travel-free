import { COUNTRY_MAP, DEFAULT_BCT_PRICE, FLIGHT_TIME_VARIANCE, MAX_CITY_SHOP_BUY_PER_DAY } from './constants.js';
import { getOneWayFlightMinutes } from './travel.js';
import { buildOutboundByCountry, solveCountryOutbound, type SolvedOutboundLeg } from './two-way.js';
import type {
  AlternativeBagItem,
  CarriedItemSaleValue,
  CompanySpecial,
  CountryCode,
  CurrentTravelState,
  DeadlineMarker,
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

/** Snaps a timestamp to the nearest Torn quarter-hour UTC restock tick (:00/:15/:30/:45). */
export function snapToQuarterHourUtc(ms: number): number {
  return Math.round(ms / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
}

/**
 * Calibrated confidence (0..1) combining sample count AND interval stability (CV = stddev / mean),
 * avoiding 1.00 confidence on erratic items with huge stddev.
 */
export function computeAdjustedConfidence(
  cycleSamples: number,
  avgIntervalMin: number | null | undefined,
  stddevMin: number | null | undefined,
): number {
  if (!cycleSamples || cycleSamples <= 0) return 0;
  const sampleFactor = Math.min(1, cycleSamples / 10);
  if (!avgIntervalMin || avgIntervalMin <= 0 || stddevMin === null || stddevMin === undefined) {
    return Math.round(sampleFactor * 0.5 * 100) / 100;
  }
  const cv = Math.max(0, stddevMin) / avgIntervalMin;
  const stability = Math.max(0.25, Math.min(1, 1 - cv * 0.65));
  return Math.round(sampleFactor * stability * 100) / 100;
}

function getSawtoothParams(item: TravelMarketItem, nowMs: number) {
  const intervalMin =
    item.avg_restock_interval_min && item.avg_restock_interval_min >= 10
      ? item.avg_restock_interval_min
      : null;
  const peakQty = Math.max(
    0,
    Math.round(item.avg_restock_qty || item.last_restock_qty || item.stock || 0),
  );
  const rawDrain = Math.max(0, Number(item.avg_drain_per_min) || 0);
  const durDrain =
    item.avg_stock_duration_min && item.avg_stock_duration_min > 0 && peakQty > 0
      ? peakQty / item.avg_stock_duration_min
      : 0;
  const drainPerMin = rawDrain > 0 ? rawDrain : durDrain;

  // Determine the next restock strictly >= nowMs (advance periodic cycle if stale & snap to 15m tick)
  const explicitIso = item.predicted_next_restock_at ?? item.next_restock_at;
  let nextRestockMs = explicitIso ? Date.parse(explicitIso) : NaN;
  const lastRestockMs = item.last_restock_at ? Date.parse(item.last_restock_at) : NaN;

  if (intervalMin !== null) {
    const intervalMs = intervalMin * 60_000;
    if (!Number.isFinite(nextRestockMs) || nextRestockMs <= nowMs) {
      const anchor = Number.isFinite(lastRestockMs) && lastRestockMs > 0 ? lastRestockMs : nextRestockMs;
      if (Number.isFinite(anchor) && anchor > 0) {
        const steps = Math.max(1, Math.ceil((nowMs - anchor) / intervalMs));
        let candidate = snapToQuarterHourUtc(anchor + steps * intervalMs);
        while (candidate <= nowMs) candidate += QUARTER_HOUR_MS;
        nextRestockMs = candidate;
      } else {
        nextRestockMs = NaN;
      }
    }
  } else if (!Number.isFinite(nextRestockMs) || nextRestockMs <= nowMs) {
    nextRestockMs = NaN;
  }

  return { intervalMin, peakQty, drainPerMin, nextRestockMs };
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

    // For future trips, also test worst-case +3% Torn flight time variance.
    // If the item could sell out under a +3% slower flight, do NOT suggest it.
    const nominalPred = predictStockAtTime(e.item, landMs, nowMs);
    const lateMs = landMs + Math.ceil(e.oneWayMinutes * FLIGHT_TIME_VARIANCE) * 60_000;
    const worstPred = predictStockAtTime(e.item, lateMs, nowMs);
    if (worstPred.stock <= 0) {
      return {
        evalItem: e,
        availableStock: 0,
        stockNote: 'Risk: could sell out within +3% flight variance',
      };
    }

    const safeStock = Math.min(nominalPred.stock, worstPred.stock);
    return {
      evalItem: e,
      availableStock: Math.max(0, safeStock - used),
      stockNote: nominalPred.note,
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
    );
  };

  const cashAfterOutbound = (
    cashBudget: number | null,
    tripBct: number,
    outbound: SolvedOutboundLeg | null,
  ): number | null => {
    if (cashBudget === null) return null;
    if (!outbound) return Math.max(0, cashBudget - tripBct);
    return Math.max(0, cashBudget - tripBct - outbound.totalCost + outbound.totalRevenue);
  };

  // For Torn trips (departing from Torn), maxCashPerTrip === null genuinely means ∞ (unlimited).
  // Only an already active airborne/abroad leg is restricted by live wallet cashOnHand.
  const regularCashLimit = settings.maxCashPerTrip;
  const currentTripCashLimit = settings.cashOnHand ?? settings.maxCashPerTrip;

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
        makeBagCandidates(rawGroup, settings.respectAbroadStock, landMs, nowMs, initialConsumed),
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
      ): number[] => {
        if (!allowPauses) return [];
        const maxWait = Math.min(maxPauseMin, timeLeft - oneWay);
        if (maxWait < 1) return [];
        // Guard against Torn's -3% fast-flight variance so we never land before the restock tick.
        const earlyBufMin = Math.ceil(oneWay * FLIGHT_TIME_VARIANCE);
        const earliestOneWay = Math.max(1, oneWay - earlyBufMin);
        const waits = new Set<number>();
        for (const e of group) {
          if (e.unitProfit <= 0) continue;
          const { nextRestockMs, intervalMin } = getSawtoothParams(e.item, nowMs);
          if (!Number.isFinite(nextRestockMs)) continue;
          const intervalMs = intervalMin ? intervalMin * 60_000 : 0;
          let rMs = nextRestockMs;
          // Jump to first restock that lands >= currentMs + earliestOneWay + 1m
          const minLandMs = currentMs + (earliestOneWay + 1) * 60_000;
          if (rMs < minLandMs && intervalMs > 0) {
            const jumps = Math.ceil((minLandMs - rMs) / intervalMs);
            rMs += jumps * intervalMs;
          }
          for (let k = 0; k < 2; k++) {
            const w = Math.ceil((rMs - earliestOneWay * 60_000 - currentMs) / 60_000);
            if (w >= 1 && w <= maxWait) waits.add(w);
            if (intervalMs <= 0) break;
            rMs += intervalMs;
          }
        }
        return [...waits].sort((a, b) => a - b).slice(0, 3);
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
                makeBagCandidates(group, true, landMs, nowMs, node.consumed),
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

        // Rank by realized profit + optimistic time-left potential
        const bestRate =
          nextBeam.length > 0
            ? Math.max(
                0,
                ...nextBeam.map((n) => (n.offset > startOffset ? n.totalProfit / (n.offset - startOffset) : 0)),
              )
            : 0;
        nextBeam.sort((a, b) => {
          const sa = a.totalProfit + (totalMinutes - a.offset) * bestRate * 0.55;
          const sb = b.totalProfit + (totalMinutes - b.offset) * bestRate * 0.55;
          return sb - sa;
        });
        beam = nextBeam.slice(0, beamWidth);
      }

      for (const node of beam) completed.push(node);
      completed.sort((a, b) => {
        if (b.totalProfit !== a.totalProfit) return b.totalProfit - a.totalProfit;
        if (a.totalWaitMin !== b.totalWaitMin) return a.totalWaitMin - b.totalWaitMin;
        return b.offset - a.offset;
      });

      for (const t of completed[0]?.trips ?? []) {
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
  const cashForAlt = regularCashLimit;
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
        predictedStockStatus =
          primaryEval.item.stock <= 0
            ? 'out_of_stock'
            : primaryEval.item.stock <= 50
              ? 'low_stock'
              : 'in_stock';
      } else {
        const pred = predictStockAtTime(primaryEval.item, landMs, nowMs);
        const lateMs = landMs + Math.ceil(primaryEval.oneWayMinutes * FLIGHT_TIME_VARIANCE) * 60_000;
        const worstPred = predictStockAtTime(primaryEval.item, lateMs, nowMs);
        predictedStockOnLanding = pred.stock;
        worstCaseStockOnLanding = worstPred.stock;
        predictedStockStatus = worstPred.stock <= 0 ? 'out_of_stock' : pred.status;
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
        const pred = isLiveSnapshot
          ? {
              stock: e.item.stock,
              status: (e.item.stock <= 0 ? 'out_of_stock' : e.item.stock <= 50 ? 'low_stock' : 'in_stock') as EvaluatedMarketItem['stockStatus'],
            }
          : predictStockAtTime(e.item, landMs, nowMs);
        const maxStock = settings.respectAbroadStock ? pred.stock : cap;
        const limitCash = trip.isCurrentTrip ? currentTripCashLimit : cashForAlt;
        const maxAff =
          limitCash !== null && e.buyCost > 0
            ? Math.floor(Math.max(0, limitCash) / e.buyCost)
            : cap;
        const qty = Math.min(cap, maxStock, maxAff);
        return { e, pred, qty, profit: qty * e.unitProfit };
      })
      .filter((x) => x.qty > 0 && x.profit > 0)
      .sort((a, b) => b.profit - a.profit);

    if (altCandidates[0]) {
      const top = altCandidates[0];
      alternativeItem = {
        itemId: top.e.item.item_id,
        itemName: top.e.item.item_name,
        category: top.e.item.category,
        qty: top.qty,
        profit: top.profit,
        predictedStockOnLanding: top.pred.stock,
        stockStatus: top.pred.status,
        forecastSeries: generateStockForecastSeries(top.e.item, startMs, endMs, nowMs),
      };
    }

    return {
      ...trip,
      primaryItemId: primaryBag?.itemId ?? null,
      predictedStockOnLanding,
      worstCaseStockOnLanding,
      isLiveSnapshot,
      predictedStockStatus,
      predictedRestockAtIso,
      restockIntervalMin,
      restockStddevMin,
      avgStockDurationMin,
      dataAgeMinutes,
      forecastSeries,
      alternativeItem,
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
