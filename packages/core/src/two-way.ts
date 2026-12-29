import {
  COUNTRY_MAP,
  DEFAULT_BCT_PRICE,
  MAX_CITY_SHOP_BUY_PER_DAY,
  MAX_FOREIGN_SELL_PER_ITEM,
  NON_PACKABLE_ITEM_IDS,
  isUniqueOutboundEquip,
} from './constants.js';
import {
  computeMaxRoundTripMinutes,
  evaluateMarketItems,
  getEffectiveCapacity,
  solveCountryBag,
} from './planner.js';
import { getOneWayFlightMinutes } from './travel.js';
import type {
  CountryCode,
  ForeignSellCatalogItem,
  ItemCategory,
  MarketListing,
  OutboundBagItem,
  OutboundBuySource,
  PlannerSettings,
  TravelMarketItem,
  TwoWayOptions,
  TwoWayPlanResult,
  TwoWayTripOption,
} from './types.js';

interface OutboundCandidate {
  entry: ForeignSellCatalogItem;
  buySource: Exclude<OutboundBuySource, 'best_bulk'>;
  buyPrice: number;
  sellPrice: number;
  priceIsLive: boolean;
  unitProfit: number;
  maxQty: number;
  isUniqueEquip: boolean;
  listingVerified: boolean;
  unitPrices?: number[];
}

function expandProfitableUnitPrices(
  listings: MarketListing[],
  sellPrice: number,
  cap: number,
): number[] {
  const valid = listings
    .filter((l) => Number.isFinite(l.price) && l.price > 0 && Number.isFinite(l.amount) && l.amount > 0 && l.price < sellPrice)
    .sort((a, b) => a.price - b.price);
  const out: number[] = [];
  for (const l of valid) {
    const count = Math.min(Math.floor(l.amount), cap - out.length);
    const p = Math.round(l.price);
    for (let i = 0; i < count; i++) out.push(p);
    if (out.length >= cap) break;
  }
  return out;
}

function resolveDomesticBuy(
  entry: ForeignSellCatalogItem,
  source: OutboundBuySource,
  respectCityBuyCap: boolean,
): { buySource: Exclude<OutboundBuySource, 'best_bulk'>; buyPrice: number; capQty: number } | null {
  const candidates: Array<{
    buySource: Exclude<OutboundBuySource, 'best_bulk'>;
    buyPrice: number;
    capQty: number;
  }> = [];

  const add = (
    src: Exclude<OutboundBuySource, 'best_bulk'>,
    val: number | null | undefined,
    cap: number = MAX_FOREIGN_SELL_PER_ITEM,
  ) => {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      candidates.push({ buySource: src, buyPrice: Math.round(val), capQty: cap });
    }
  };

  if (source === 'best_bulk') {
    add('market_price', entry.market_price);
    add('bazaar_average', entry.bazaar_average);
    add(
      'city_buy',
      entry.city_buy_price,
      respectCityBuyCap ? MAX_CITY_SHOP_BUY_PER_DAY : MAX_FOREIGN_SELL_PER_ITEM,
    );
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.buyPrice - b.buyPrice);
    return candidates[0];
  }

  if (source === 'city_buy') {
    add(
      'city_buy',
      entry.city_buy_price,
      respectCityBuyCap ? MAX_CITY_SHOP_BUY_PER_DAY : MAX_FOREIGN_SELL_PER_ITEM,
    );
    return candidates[0] ?? null;
  }

  if (source === 'bazaar_average') add('bazaar_average', entry.bazaar_average);
  else if (source === 'lowest_price') add('lowest_price', entry.lowest_price);
  else add('market_price', entry.market_price);

  return candidates[0] ?? null;
}

function solveOutboundBag(
  candidates: OutboundCandidate[],
  baseCapacity: number,
  companySpecial: PlannerSettings['companySpecial'],
  cashBudget: number | null,
  respectCityBuyCap: boolean,
  cityBuyRemaining: number = MAX_CITY_SHOP_BUY_PER_DAY,
): OutboundBagItem[] {
  const profitable = candidates
    .filter((c) => c.unitProfit > 0 && c.maxQty > 0)
    .sort((a, b) => b.unitProfit - a.unitProfit);

  if (profitable.length === 0) return [];

  const bonusCat: ItemCategory | null =
    companySpecial === 'flowers' ? 'flower' : companySpecial === 'plushies' ? 'plushie' : null;

  const fill = (
    order: OutboundCandidate[],
    anchor?: { idx: number; qty: number },
  ): { items: OutboundBagItem[]; profit: number } => {
    let generalLeft = Math.max(1, Math.floor(baseCapacity));
    let bonusLeft = bonusCat ? 5 : 0;
    let cashLeft = cashBudget === null ? Infinity : Math.max(0, cashBudget);
    let cityBuyLeft = respectCityBuyCap ? Math.max(0, cityBuyRemaining) : Infinity;
    const alloc = new Map<number, number>();

    const take = (c: OutboundCandidate, desired: number) => {
      if (desired <= 0) return;
      const isBonus = bonusCat !== null && c.entry.category === bonusCat;
      const maxSlots = isBonus ? bonusLeft + generalLeft : generalLeft;
      const maxCity = c.buySource === 'city_buy' ? cityBuyLeft : Infinity;
      const limitQty = Math.min(desired, maxSlots, c.maxQty, maxCity);
      if (limitQty <= 0) return;

      let qty = 0;
      let spent = 0;
      if (c.unitPrices && c.unitPrices.length > 0) {
        const already = alloc.get(c.entry.item_id) ?? 0;
        for (let i = already; i < c.unitPrices.length && qty < limitQty; i++) {
          const p = c.unitPrices[i];
          if (Number.isFinite(cashLeft) && spent + p > cashLeft) break;
          spent += p;
          qty += 1;
        }
      } else {
        const maxAff =
          c.buyPrice > 0 && Number.isFinite(cashLeft)
            ? Math.floor(cashLeft / c.buyPrice)
            : limitQty;
        qty = Math.min(limitQty, maxAff);
        spent = qty * c.buyPrice;
      }
      if (qty <= 0) return;

      if (isBonus) {
        const fromBonus = Math.min(bonusLeft, qty);
        bonusLeft -= fromBonus;
        generalLeft -= qty - fromBonus;
      } else {
        generalLeft -= qty;
      }
      if (Number.isFinite(cashLeft)) cashLeft -= spent;
      if (c.buySource === 'city_buy' && Number.isFinite(cityBuyLeft)) cityBuyLeft -= qty;
      alloc.set(c.entry.item_id, (alloc.get(c.entry.item_id) ?? 0) + qty);
    };

    if (anchor) take(order[anchor.idx], anchor.qty);

    for (let i = 0; i < order.length; i++) {
      if (anchor && i === anchor.idx) continue;
      if (generalLeft <= 0 && bonusLeft <= 0) break;
      take(order[i], order[i].maxQty);
    }

    const items: OutboundBagItem[] = [];
    let profit = 0;
    for (const c of order) {
      const qty = alloc.get(c.entry.item_id) ?? 0;
      if (qty <= 0) continue;
      const pickedPrices = c.unitPrices ? c.unitPrices.slice(0, qty) : undefined;
      const totalCost = pickedPrices
        ? pickedPrices.reduce((s, p) => s + p, 0)
        : qty * c.buyPrice;
      const avgBuyPrice = qty > 0 ? Math.round(totalCost / qty) : c.buyPrice;
      const totalRevenue = qty * c.sellPrice;
      const lineProfit = totalRevenue - totalCost;
      items.push({
        itemId: c.entry.item_id,
        itemName: c.entry.item_name,
        category: c.entry.category,
        shopName: c.entry.shop_name,
        isBlackMarket: c.entry.is_black_market,
        qty,
        buySource: c.buySource,
        buyPrice: avgBuyPrice,
        sellPrice: c.sellPrice,
        priceIsLive: c.priceIsLive,
        totalCost,
        totalRevenue,
        profit: lineProfit,
        ...(c.isUniqueEquip ? { isUniqueEquip: true, listingVerified: c.listingVerified } : {}),
        ...(pickedPrices ? { unitPrices: pickedPrices } : {}),
      });
      profit += lineProfit;
    }
    return { items, profit };
  };

  let best = fill(profitable);

  if (cashBudget !== null && Number.isFinite(cashBudget)) {
    const byRoi = [...profitable].sort(
      (a, b) => b.unitProfit / Math.max(1, b.buyPrice) - a.unitProfit / Math.max(1, a.buyPrice),
    );
    const roiTrial = fill(byRoi);
    if (roiTrial.profit > best.profit) best = roiTrial;

    const anchorLimit = Math.min(8, profitable.length);
    for (let idx = 0; idx < anchorLimit; idx++) {
      const c = profitable[idx];
      const maxCap = getEffectiveCapacity(baseCapacity, c.entry.category, companySpecial);
      const upper = Math.min(
        maxCap,
        c.maxQty,
        c.buyPrice > 0 ? Math.floor(Math.max(0, cashBudget) / c.buyPrice) : maxCap,
      );
      const roiIdx = byRoi.findIndex((x) => x.entry.item_id === c.entry.item_id);
      for (let q = 0; q <= upper; q++) {
        const t1 = fill(profitable, { idx, qty: q });
        if (t1.profit > best.profit) best = t1;
        if (roiIdx >= 0) {
          const t2 = fill(byRoi, { idx: roiIdx, qty: q });
          if (t2.profit > best.profit) best = t2;
        }
      }
    }
  }

  return best.items;
}

export interface SolvedOutboundLeg {
  items: OutboundBagItem[];
  totalQty: number;
  totalCost: number;
  totalRevenue: number;
  profit: number;
  cityQtyUsed: number;
  noOutboundReason: string | null;
}

export function buildOutboundByCountry(
  foreignCatalog: ForeignSellCatalogItem[],
  settings: PlannerSettings,
): Map<CountryCode, ForeignSellCatalogItem[]> {
  const blacklisted = new Set<number>(settings.blacklistedOutboundItemIds ?? []);
  const disabledIds = new Set<number>(settings.disabledItemIds);
  const map = new Map<CountryCode, ForeignSellCatalogItem[]>();
  for (const f of foreignCatalog) {
    if (NON_PACKABLE_ITEM_IDS.has(f.item_id)) continue;
    if (blacklisted.has(f.item_id) || disabledIds.has(f.item_id)) continue;
    if (!settings.enabledCategories[f.category]) continue;
    const list = map.get(f.country_code);
    if (list) list.push(f);
    else map.set(f.country_code, [f]);
  }
  return map;
}

/**
 * Solves the optimal outbound ("pack & sell abroad") leg for a single country
 * departing from Torn using strictly live buy/sell prices (zero predictions).
 */
export function solveCountryOutbound(
  rawOut: ForeignSellCatalogItem[],
  settings: PlannerSettings,
  outboundBuySource: OutboundBuySource,
  cashBudget: number | null,
  respectCityBuyCap: boolean,
  cityBuyRemaining: number = MAX_CITY_SHOP_BUY_PER_DAY,
  marketListingsByItem?: Record<number, MarketListing[]>,
): SolvedOutboundLeg {
  const candidates: OutboundCandidate[] = [];
  for (const entry of rawOut) {
    const hasLiveBm = entry.is_black_market && typeof entry.live_cost === 'number' && entry.live_cost > 0;
    const sellPrice = hasLiveBm ? Math.round(entry.live_cost!) : Math.round(entry.static_sell_price);
    if (sellPrice <= 0) continue;

    const isUnique = isUniqueOutboundEquip(entry);
    const liveListings = isUnique ? marketListingsByItem?.[entry.item_id] : undefined;

    // For unique weapons/armor with live Item Market listings (polled only in Torn + active tab):
    // price and cap strictly by individual profitable listings (price < sellPrice).
    if (isUnique && liveListings !== undefined && outboundBuySource !== 'city_buy') {
      const cityProfitable =
        typeof entry.city_buy_price === 'number' &&
        entry.city_buy_price > 0 &&
        entry.city_buy_price < sellPrice &&
        outboundBuySource === 'best_bulk';
      const unitPrices = expandProfitableUnitPrices(liveListings, sellPrice, MAX_FOREIGN_SELL_PER_ITEM);
      if (unitPrices.length > 0 && (!cityProfitable || unitPrices[0] <= entry.city_buy_price!)) {
        candidates.push({
          entry,
          buySource: 'market_price',
          buyPrice: unitPrices[0],
          sellPrice,
          priceIsLive: hasLiveBm,
          unitProfit: sellPrice - unitPrices[0],
          maxQty: unitPrices.length,
          isUniqueEquip: true,
          listingVerified: true,
          unitPrices,
        });
        continue;
      }
      if (!cityProfitable) {
        // Live market had zero profitable listings — skip rather than trusting stale averages.
        continue;
      }
    }

    const buy = resolveDomesticBuy(entry, outboundBuySource, respectCityBuyCap);
    if (!buy) continue;
    const unitProfit = sellPrice - buy.buyPrice;
    if (unitProfit <= 0) continue;
    const cityCap =
      buy.buySource === 'city_buy' && respectCityBuyCap
        ? Math.max(0, cityBuyRemaining)
        : MAX_FOREIGN_SELL_PER_ITEM;
    // Without live listings, cap non-City-Shop unique weapons/armor strictly to 1x to avoid fake 29x profits.
    const uniqueCap = isUnique && buy.buySource !== 'city_buy' ? 1 : MAX_FOREIGN_SELL_PER_ITEM;
    const maxQty = Math.min(MAX_FOREIGN_SELL_PER_ITEM, buy.capQty, cityCap, uniqueCap);
    if (maxQty <= 0) continue;
    candidates.push({
      entry,
      buySource: buy.buySource,
      buyPrice: buy.buyPrice,
      sellPrice,
      priceIsLive: hasLiveBm,
      unitProfit,
      maxQty,
      isUniqueEquip: isUnique && buy.buySource !== 'city_buy',
      listingVerified: false,
    });
  }

  if (candidates.length === 0) {
    return {
      items: [],
      totalQty: 0,
      totalCost: 0,
      totalRevenue: 0,
      profit: 0,
      cityQtyUsed: 0,
      noOutboundReason: 'Fly empty — no profitable outbound sales',
    };
  }

  const items = solveOutboundBag(
    candidates,
    settings.capacity,
    settings.companySpecial,
    cashBudget !== null ? Math.max(0, cashBudget) : null,
    respectCityBuyCap,
    cityBuyRemaining,
  );
  if (items.length === 0) {
    return {
      items: [],
      totalQty: 0,
      totalCost: 0,
      totalRevenue: 0,
      profit: 0,
      cityQtyUsed: 0,
      noOutboundReason: 'Fly empty — insufficient cash for outbound buys',
    };
  }

  const totalQty = items.reduce((s, i) => s + i.qty, 0);
  const totalCost = items.reduce((s, i) => s + i.totalCost, 0);
  const totalRevenue = items.reduce((s, i) => s + i.totalRevenue, 0);
  const cityQtyUsed = items
    .filter((i) => i.buySource === 'city_buy')
    .reduce((s, i) => s + i.qty, 0);

  return {
    items,
    totalQty,
    totalCost,
    totalRevenue,
    profit: totalRevenue - totalCost,
    cityQtyUsed,
    noOutboundReason: null,
  };
}

/**
 * Pure LIVE-DATA combinatorial two-way route optimizer (Travel 2.0):
 * Outbound leg: buy in Torn -> pack -> sell to foreign shop (0 items if all lose money).
 * Inbound leg: buy currently in-stock items abroad (`stock > 0`) -> sell in Torn.
 * Zero stock-decay / restock / market-price predictions are used.
 */
export function computeTwoWayTradePlan(
  travelItems: TravelMarketItem[],
  foreignCatalog: ForeignSellCatalogItem[],
  settings: PlannerSettings,
  nowMs: number = Date.now(),
  options: TwoWayOptions = {},
): TwoWayPlanResult {
  const outboundBuySource: OutboundBuySource = options.outboundBuySource ?? 'best_bulk';
  const respectCityBuyCap = options.respectCityBuyCap ?? true;
  const sortBy = options.sortBy ?? 'profitPerHour';
  const transferMin = Math.max(0, Math.floor(settings.transferMinutes || 0));
  const bctPrice =
    settings.deductBctCost && settings.travelMethod === 'business'
      ? Math.max(0, Math.round(options.bctPrice ?? DEFAULT_BCT_PRICE))
      : 0;

  const maxRoundTripMinutes = computeMaxRoundTripMinutes(settings, options.timing);
  const currentTravel = options.currentTravel ?? null;
  const enabledCountries = new Set<CountryCode>(settings.enabledCountries);

  const evaluatedInbound = evaluateMarketItems(travelItems, settings, nowMs);
  const inboundByCountry = new Map<CountryCode, typeof evaluatedInbound>();
  for (const e of evaluatedInbound) {
    if (e.isBlacklisted || !e.isEnabled) continue;
    const list = inboundByCountry.get(e.item.country_code);
    if (list) list.push(e);
    else inboundByCountry.set(e.item.country_code, [e]);
  }

  const outboundByCountry = buildOutboundByCountry(foreignCatalog, settings);

  const results: TwoWayTripOption[] = [];
  const countriesToEval = new Set<CountryCode>([...enabledCountries]);
  if (
    currentTravel &&
    (currentTravel.status === 'flying_to' || currentTravel.status === 'in_abroad') &&
    currentTravel.countryCode
  ) {
    countriesToEval.add(currentTravel.countryCode);
  }

  for (const cc of countriesToEval) {
    const info = COUNTRY_MAP.get(cc);
    if (!info) continue;

    const isActiveTrip =
      Boolean(currentTravel) &&
      (currentTravel!.status === 'flying_to' || currentTravel!.status === 'in_abroad') &&
      currentTravel!.countryCode === cc;

    const returnWaitMin =
      currentTravel?.status === 'returning' ? Math.max(1, currentTravel.timeLeftMinutes) + transferMin : 0;
    const oneWayMinutes = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
    const roundTripMinutes = isActiveTrip
      ? (currentTravel!.status === 'flying_to' ? Math.max(1, currentTravel!.timeLeftMinutes) : 0) +
        oneWayMinutes +
        transferMin
      : returnWaitMin + oneWayMinutes * 2 + transferMin;

    if (!isActiveTrip && maxRoundTripMinutes !== null && oneWayMinutes * 2 + transferMin > maxRoundTripMinutes) {
      continue;
    }

    const tripBct = isActiveTrip ? 0 : bctPrice;
    const cashBudget = isActiveTrip
      ? settings.cashOnHand ?? settings.maxCashPerTrip
      : settings.maxCashPerTrip;

    const outbound = isActiveTrip
      ? {
          items: [] as OutboundBagItem[],
          totalQty: 0,
          totalCost: 0,
          totalRevenue: 0,
          profit: 0,
          cityQtyUsed: 0,
          noOutboundReason:
            currentTravel!.status === 'in_abroad' ? 'Already abroad' : 'Already in flight',
        }
      : solveCountryOutbound(
          outboundByCountry.get(cc) ?? [],
          settings,
          outboundBuySource,
          cashBudget !== null ? Math.max(0, cashBudget - tripBct) : null,
          respectCityBuyCap,
          MAX_CITY_SHOP_BUY_PER_DAY,
          options.marketListingsByItem,
        );

    const flyCashCap = settings.maxCarryFlightCash ?? null;
    const minNull = (a: number | null, b: number | null): number | null =>
      a === null ? b : b === null ? a : Math.min(a, b);
    const remTotalAfterOut =
      cashBudget === null
        ? null
        : Math.max(0, cashBudget - tripBct - outbound.totalCost);
    const maxCarryWallet = minNull(remTotalAfterOut, flyCashCap);
    const cashAfterOutbound =
      maxCarryWallet === null ? null : maxCarryWallet + outbound.totalRevenue;

    const inboundGroup = inboundByCountry.get(cc) ?? [];
    const liveCandidates = inboundGroup.map((e) => ({
      evalItem: e,
      availableStock: e.item.stock > 0 ? e.item.stock : 0,
      stockNote: e.item.stock > 0 ? `Live: ${e.item.stock.toLocaleString()}` : 'Out of stock (live)',
    }));

    const inboundBag = solveCountryBag(
      liveCandidates,
      { ...settings, bagMode: isActiveTrip ? settings.bagMode : 'single' },
      cashAfterOutbound,
    );

    const inboundCost = inboundBag.totalCost;
    const inboundProfit = inboundBag.grossProfit;
    const inboundRevenue = inboundCost + inboundProfit;
    const totalProfit = outbound.profit + inboundProfit - tripBct;
    const profitPerHour = roundTripMinutes > 0 ? (totalProfit / roundTripMinutes) * 60 : 0;

    const netCashRequired = Math.max(
      outbound.totalCost + tripBct,
      outbound.totalCost + inboundCost - outbound.totalRevenue + tripBct,
    );

    results.push({
      countryCode: cc,
      countryName: info.name,
      isActiveTrip,
      activePhase: isActiveTrip
        ? (currentTravel!.status as 'flying_to' | 'in_abroad')
        : null,
      oneWayMinutes,
      roundTripMinutes,
      outboundItems: outbound.items,
      outboundQty: outbound.totalQty,
      outboundCost: outbound.totalCost,
      outboundRevenue: outbound.totalRevenue,
      outboundProfit: outbound.profit,
      noOutboundReason: outbound.noOutboundReason,
      inboundItems: inboundBag.items,
      inboundQty: inboundBag.totalQty,
      inboundCost,
      inboundRevenue,
      inboundProfit,
      bctCost: tripBct,
      netCashRequired,
      totalProfit,
      profitPerHour,
    });
  }

  results.sort((a, b) => {
    if (a.isActiveTrip !== b.isActiveTrip) return a.isActiveTrip ? -1 : 1;
    return sortBy === 'totalProfit'
      ? b.totalProfit - a.totalProfit
      : b.profitPerHour - a.profitPerHour;
  });

  return {
    evaluatedAtIso: new Date(nowMs).toISOString(),
    outboundBuySource,
    sortBy,
    bctPrice,
    maxRoundTripMinutes,
    best: results[0] ?? null,
    options: results,
  };
}
