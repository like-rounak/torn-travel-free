// ==UserScript==
// @name         torn.travel Free — Travel 2.0 Planner
// @namespace    https://torn-travel-free.vercel.app
// @version      0.1.0
// @description  Free, local-only Torn Travel 2.0 route planner with stock predictions, restock pauses, and BETA two-way trading (Torn Web + Torn PDA).
// @author       Lithium69
// @match        https://www.torn.com/page.php?sid=travel*
// @match        https://www.torn.com/shops.php*
// @match        https://www.torn.com/page.php?sid=ItemMarket*
// @connect      torn-travel-free.vercel.app
// @connect      api.torn.com
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// @noframes
// ==/UserScript==

"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // ../../packages/core/dist/constants.js
  var DEFAULT_BCT_PRICE = 618e4;
  var FLIGHT_TIME_VARIANCE = 0.03;
  var MAX_FOREIGN_SELL_PER_ITEM = 100;
  var MAX_CITY_SHOP_BUY_PER_DAY = 100;
  var NON_PACKABLE_ITEM_IDS = /* @__PURE__ */ new Set([419, 420, 421]);
  var COUNTRIES = [
    {
      code: "mex",
      name: "Mexico",
      shortName: "Mexico",
      tier: 1,
      flightMinutes: { standard: 24, airstrip: 17, private: 12, business: 7 },
      flightFee: 100,
      sortOrder: 1
    },
    {
      code: "cay",
      name: "Cayman Islands",
      shortName: "Cayman",
      tier: 1,
      flightMinutes: { standard: 33, airstrip: 23, private: 17, business: 10 },
      flightFee: 150,
      sortOrder: 2
    },
    {
      code: "can",
      name: "Canada",
      shortName: "Canada",
      tier: 1,
      flightMinutes: { standard: 39, airstrip: 27, private: 19, business: 12 },
      flightFee: 200,
      sortOrder: 3
    },
    {
      code: "haw",
      name: "Hawaii",
      shortName: "Hawaii",
      tier: 2,
      flightMinutes: { standard: 127, airstrip: 89, private: 63, business: 38 },
      flightFee: 300,
      sortOrder: 4
    },
    {
      code: "uni",
      name: "United Kingdom",
      shortName: "UK",
      tier: 2,
      flightMinutes: { standard: 151, airstrip: 106, private: 76, business: 45 },
      flightFee: 400,
      sortOrder: 5
    },
    {
      code: "arg",
      name: "Argentina",
      shortName: "Argentina",
      tier: 2,
      flightMinutes: { standard: 158, airstrip: 111, private: 79, business: 47 },
      flightFee: 450,
      sortOrder: 6
    },
    {
      code: "swi",
      name: "Switzerland",
      shortName: "Switzerland",
      tier: 2,
      flightMinutes: { standard: 166, airstrip: 116, private: 83, business: 50 },
      flightFee: 500,
      sortOrder: 7
    },
    {
      code: "jap",
      name: "Japan",
      shortName: "Japan",
      tier: 3,
      flightMinutes: { standard: 213, airstrip: 149, private: 107, business: 64 },
      flightFee: 650,
      sortOrder: 8
    },
    {
      code: "chi",
      name: "China",
      shortName: "China",
      tier: 3,
      flightMinutes: { standard: 229, airstrip: 160, private: 115, business: 69 },
      flightFee: 750,
      sortOrder: 9
    },
    {
      code: "uae",
      name: "United Arab Emirates",
      shortName: "UAE",
      tier: 3,
      flightMinutes: { standard: 257, airstrip: 180, private: 129, business: 77 },
      flightFee: 850,
      sortOrder: 10
    },
    {
      code: "sou",
      name: "South Africa",
      shortName: "South Africa",
      tier: 3,
      flightMinutes: { standard: 281, airstrip: 197, private: 141, business: 85 },
      flightFee: 1e3,
      sortOrder: 11
    }
  ];
  var COUNTRY_MAP = new Map(COUNTRIES.map((c) => [c.code, c]));
  var COUNTRY_CODES = COUNTRIES.map((c) => c.code);
  var COUNTRY_BY_NAME = new Map(COUNTRIES.map((c) => [c.name.toLowerCase(), c]));
  function resolveCountryCode(name) {
    if (!name)
      return null;
    const n = name.trim().toLowerCase();
    const exact = COUNTRY_BY_NAME.get(n);
    if (exact)
      return exact.code;
    if (n.includes("united kingdom") || n === "uk")
      return "uni";
    if (n.includes("united arab") || n === "uae" || n.includes("dubai"))
      return "uae";
    if (n.includes("south africa"))
      return "sou";
    if (n.includes("cayman"))
      return "cay";
    if (n.includes("mexico"))
      return "mex";
    if (n.includes("canada"))
      return "can";
    if (n.includes("hawaii"))
      return "haw";
    if (n.includes("argentina"))
      return "arg";
    if (n.includes("switzerland"))
      return "swi";
    if (n.includes("japan"))
      return "jap";
    if (n.includes("china"))
      return "chi";
    return null;
  }
  __name(resolveCountryCode, "resolveCountryCode");
  var DEFAULT_PLANNER_SETTINGS = {
    timeDisplay: "local",
    clockFormat: "24h",
    capacity: 10,
    companySpecial: "none",
    bagMode: "mixed",
    travelMethod: "standard",
    mailingBook: false,
    applyMarketTax: false,
    deductBctCost: false,
    priceSource: "auto",
    departureMode: "now",
    startTimeIso: null,
    endTimeIso: null,
    transferMinutes: 2,
    autoShiftHours: 12,
    preferredEndLocation: "abroad",
    respectAbroadStock: true,
    allowPausesForRestock: false,
    rehabTrip: false,
    returnBefore: {
      drug: { enabled: false, leewayMinutes: 15 },
      medical: { enabled: false, leewayMinutes: 0 },
      booster: { enabled: false, leewayMinutes: 0 },
      oc: { enabled: false, leewayMinutes: 0 },
      rankedWar: { enabled: false, leewayMinutes: 0 }
    },
    wasteEnergyLimit: null,
    wasteNerveLimit: null,
    showStockPrediction: true,
    showAlternativeItem: false,
    enabledCategories: {
      plushie: true,
      flower: true,
      drug: true,
      contraband: true,
      other: true
    },
    disabledItemIds: [],
    enabledCountries: [...COUNTRY_CODES],
    cashOnHand: null,
    maxCashPerTrip: null,
    blacklistedItemIds: [],
    priceOverrides: {}
  };
  var EXTERNAL_APIS = {
    PROMBOT_TRAVEL: "https://prombot.co.uk:8443/api/travel",
    YATA_TRAVEL: "https://yata.yt/api/v1/travel/export/",
    WEAV3R_MARKET: "https://weav3r.dev/api/marketplace",
    FLIGHTCLUB_ITEMS: "https://tornflight.club/api/items/",
    TORN_EXCHANGE_ALL_BEST: "https://tornexchange.com/api/all_best_listings",
    TORN_EXCHANGE_ALL_PRICES: "https://tornexchange.com/api/all_prices",
    TORN_API_V1: "https://api.torn.com",
    TORN_API_V2: "https://api.torn.com/v2"
  };

  // ../../packages/core/dist/travel.js
  function getOneWayFlightMinutes(countryCode, method, mailingBook) {
    const country = COUNTRY_MAP.get(countryCode);
    if (!country)
      throw new Error(`Unknown country code: ${countryCode}`);
    const base = country.flightMinutes[method];
    if (!mailingBook)
      return base;
    return Math.max(1, Math.round(base * 0.75));
  }
  __name(getOneWayFlightMinutes, "getOneWayFlightMinutes");
  function extractDestinationFromStatus(description) {
    if (!description)
      return null;
    const returningMatch = description.match(/Returning to Torn from\s+(.+)$/i);
    if (returningMatch)
      return returningMatch[1].trim();
    const fromToTornMatch = description.match(/Traveling from\s+(.+?)\s+to\s+Torn$/i);
    if (fromToTornMatch)
      return fromToTornMatch[1].trim();
    const toMatch = description.match(/Traveling(?:\s+from\s+.+?)?\s+to\s+(.+)$/i);
    if (toMatch) {
      const dest = toMatch[1].trim();
      return dest.toLowerCase() === "torn" ? null : dest;
    }
    const inMatch = description.match(/^In\s+(.+?)(?:\s+(?:hospital|jail)|$)/i);
    if (inMatch) {
      const candidate = inMatch[1].trim();
      if (candidate.toLowerCase() !== "torn" && candidate.toLowerCase() !== "hospital" && candidate.toLowerCase() !== "jail") {
        return candidate;
      }
    }
    return null;
  }
  __name(extractDestinationFromStatus, "extractDestinationFromStatus");
  function asStringArray(value) {
    return Array.isArray(value) ? value.map((v) => String(v)) : [];
  }
  __name(asStringArray, "asStringArray");
  var METHOD_RANK = {
    standard: 0,
    airstrip: 1,
    private: 2,
    business: 3
  };
  function upgradeMethod(current, next) {
    if (!current || METHOD_RANK[next] > METHOD_RANK[current])
      return next;
    return current;
  }
  __name(upgradeMethod, "upgradeMethod");
  function detectPerks(raw) {
    const factionPerks = asStringArray(raw.faction_perks);
    const jobPerks = asStringArray(raw.job_perks);
    const bookPerks = asStringArray(raw.book_perks);
    const propertyPerks = asStringArray(raw.property_perks);
    const stockPerks = asStringArray(raw.stock_perks);
    const enhancerPerks = asStringArray(raw.enhancer_perks);
    const hasPerks = factionPerks.length + jobPerks.length + bookPerks.length + propertyPerks.length + stockPerks.length + enhancerPerks.length > 0;
    if (!hasPerks)
      return {};
    let bonusCap = 0;
    let hasAirstripCapBonus = false;
    let companySpecialHint = "none";
    let travelMethodHint;
    let mailingBookHint = false;
    let freeBctHint = false;
    const capRegex = /\+\s*(\d+)\s+(?:maximum\s+)?travel(?:ing|ling)?\s+(?:item\s+)?(?:capacity|items?)/i;
    for (const p of propertyPerks) {
      const m = p.match(capRegex);
      if (m) {
        bonusCap += Number(m[1]);
        if (Number(m[1]) >= 10)
          hasAirstripCapBonus = true;
      }
      if (/airstrip|private island/i.test(p)) {
        travelMethodHint = upgradeMethod(travelMethodHint, "airstrip");
        if (!m && !hasAirstripCapBonus) {
          bonusCap += 5;
          hasAirstripCapBonus = true;
        }
      }
    }
    for (const p of enhancerPerks) {
      const m = p.match(capRegex);
      if (m)
        bonusCap += Number(m[1]);
    }
    for (const p of factionPerks) {
      const m = p.match(capRegex);
      if (m)
        bonusCap += Number(m[1]);
    }
    for (const p of jobPerks) {
      if (/plushie/i.test(p) && /\+\s*5/.test(p)) {
        companySpecialHint = "plushies";
        continue;
      }
      if (/flower/i.test(p) && /\+\s*5/.test(p)) {
        companySpecialHint = "flowers";
        continue;
      }
      const m = p.match(capRegex);
      if (m)
        bonusCap += Number(m[1]);
      if (/free business class/i.test(p)) {
        freeBctHint = true;
        travelMethodHint = upgradeMethod(travelMethodHint, "business");
      }
    }
    for (const p of stockPerks) {
      if (/wind lines travel|wlt|free private jet/i.test(p)) {
        travelMethodHint = upgradeMethod(travelMethodHint, "private");
        if (!hasAirstripCapBonus) {
          bonusCap += 5;
          hasAirstripCapBonus = true;
        }
      } else if (/business class/i.test(p)) {
        travelMethodHint = upgradeMethod(travelMethodHint, "business");
      }
    }
    for (const p of bookPerks) {
      if (/travel time|25%.*travel|mailing yourself abroad/i.test(p))
        mailingBookHint = true;
      if (/smuggling for beginners/i.test(p) && !capRegex.test(p))
        bonusCap += 10;
    }
    return {
      capacityHint: 10 + bonusCap,
      companySpecialHint,
      travelMethodHint: travelMethodHint ?? "standard",
      mailingBookHint,
      freeBctHint
    };
  }
  __name(detectPerks, "detectPerks");
  function parseTornProfileStatus(raw) {
    const now = Date.now();
    const statusObj = raw.status ?? {};
    const hasTravelObj = typeof raw.travel === "object" && raw.travel !== null;
    const travelObj = raw.travel ?? {};
    const state = String(statusObj.state ?? "Okay");
    const description = String(statusObj.description ?? state);
    const travelDest = typeof travelObj.destination === "string" ? travelObj.destination : null;
    const isReturning = /returning to torn|traveling from .+ to torn/i.test(description);
    const destination = travelDest && travelDest !== "Torn" ? travelDest : extractDestinationFromStatus(description);
    const destinationCode = resolveCountryCode(destination);
    const timeLeftSeconds = Math.max(0, Number(travelObj.time_left ?? 0) || 0);
    const timestamp = Number(travelObj.timestamp ?? 0) || 0;
    const departed = Number(travelObj.departed ?? 0) || 0;
    const hasExactTimer = hasTravelObj && (timestamp > 0 || timeLeftSeconds > 0 || travelDest !== null);
    const isTraveling = state === "Traveling" || timeLeftSeconds > 0;
    const isAbroad = state === "Abroad" || !!destination && destination !== "Torn" && !isTraveling;
    const arrivesAtIso = timestamp > 0 ? new Date(timestamp * 1e3).toISOString() : timeLeftSeconds > 0 ? new Date(now + timeLeftSeconds * 1e3).toISOString() : null;
    const departedAtIso = departed > 0 ? new Date(departed * 1e3).toISOString() : null;
    const property = String(raw.property ?? "");
    const hasPrivateIsland = property.toLowerCase().includes("private island");
    const timeLeftMinutes = timeLeftSeconds > 0 ? Math.max(1, Math.ceil(timeLeftSeconds / 60)) : 0;
    let currentTravel = {
      status: "in_torn",
      countryCode: null,
      countryName: null,
      timeLeftMinutes: 0,
      arrivesAtIso: null
    };
    if (isTraveling && isReturning) {
      currentTravel = {
        status: "returning",
        countryCode: destinationCode,
        countryName: destination,
        timeLeftMinutes,
        arrivesAtIso
      };
    } else if (isTraveling && destinationCode) {
      currentTravel = {
        status: "flying_to",
        countryCode: destinationCode,
        countryName: COUNTRY_MAP.get(destinationCode)?.name ?? destination,
        timeLeftMinutes,
        arrivesAtIso
      };
    } else if (isAbroad && destinationCode) {
      currentTravel = {
        status: "in_abroad",
        countryCode: destinationCode,
        countryName: COUNTRY_MAP.get(destinationCode)?.name ?? destination,
        timeLeftMinutes: 0,
        arrivesAtIso: null
      };
    }
    const perks = detectPerks(raw);
    const cooldownsObj = raw.cooldowns ?? void 0;
    const energyObj = raw.energy ?? void 0;
    const nerveObj = raw.nerve ?? void 0;
    const hasTiming = Boolean(cooldownsObj || energyObj || nerveObj);
    const timing = hasTiming ? {
      drugCooldownSec: typeof cooldownsObj?.drug === "number" ? cooldownsObj.drug : void 0,
      medicalCooldownSec: typeof cooldownsObj?.medical === "number" ? cooldownsObj.medical : void 0,
      boosterCooldownSec: typeof cooldownsObj?.booster === "number" ? cooldownsObj.booster : void 0,
      energyMax: typeof energyObj?.maximum === "number" ? energyObj.maximum : void 0,
      energyCurrent: typeof energyObj?.current === "number" ? energyObj.current : void 0,
      energyIncrement: typeof energyObj?.increment === "number" ? energyObj.increment : void 0,
      energyIntervalSec: typeof energyObj?.interval === "number" ? energyObj.interval : void 0,
      nerveMax: typeof nerveObj?.maximum === "number" ? nerveObj.maximum : void 0,
      nerveCurrent: typeof nerveObj?.current === "number" ? nerveObj.current : void 0,
      nerveIncrement: typeof nerveObj?.increment === "number" ? nerveObj.increment : void 0,
      nerveIntervalSec: typeof nerveObj?.interval === "number" ? nerveObj.interval : void 0,
      isDonator: Boolean(raw.donator)
    } : void 0;
    const rawMethod = typeof travelObj.method === "string" ? travelObj.method.toLowerCase() : "";
    const activeMethod = rawMethod.includes("business") ? "business" : rawMethod.includes("private") || rawMethod.includes("wlt") ? "private" : rawMethod.includes("airstrip") ? "airstrip" : void 0;
    const methodHint = activeMethod ? upgradeMethod(perks.travelMethodHint, activeMethod) : perks.travelMethodHint ?? (hasPrivateIsland ? "airstrip" : void 0);
    const level = typeof raw.level === "number" && Number.isFinite(raw.level) ? Math.floor(raw.level) : void 0;
    return {
      tornId: Number(raw.player_id ?? raw.id ?? 0),
      name: String(raw.name ?? "Unknown"),
      level,
      state,
      description,
      destination: destination === "Torn" ? null : destination,
      destinationCode,
      currentTravel,
      timeLeftSeconds,
      hasExactTimer,
      arrivesAtIso,
      departedAtIso,
      methodType: typeof travelObj.method === "string" ? travelObj.method : null,
      isTraveling,
      isAbroad,
      hasPrivateIsland,
      moneyOnHand: typeof raw.money_onhand === "number" ? raw.money_onhand : void 0,
      capacityHint: perks.capacityHint,
      companySpecialHint: perks.companySpecialHint,
      travelMethodHint: methodHint,
      mailingBookHint: perks.mailingBookHint,
      freeBctHint: perks.freeBctHint,
      timing,
      checkedAtIso: new Date(now).toISOString()
    };
  }
  __name(parseTornProfileStatus, "parseTornProfileStatus");

  // ../../packages/core/dist/two-way.js
  function resolveDomesticBuy(entry, source, respectCityBuyCap) {
    const candidates = [];
    const add = /* @__PURE__ */ __name((src, val, cap = MAX_FOREIGN_SELL_PER_ITEM) => {
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        candidates.push({ buySource: src, buyPrice: Math.round(val), capQty: cap });
      }
    }, "add");
    if (source === "best_bulk") {
      add("market_price", entry.market_price);
      add("bazaar_average", entry.bazaar_average);
      add("city_buy", entry.city_buy_price, respectCityBuyCap ? MAX_CITY_SHOP_BUY_PER_DAY : MAX_FOREIGN_SELL_PER_ITEM);
      if (candidates.length === 0)
        return null;
      candidates.sort((a, b) => a.buyPrice - b.buyPrice);
      return candidates[0];
    }
    if (source === "city_buy") {
      add("city_buy", entry.city_buy_price, respectCityBuyCap ? MAX_CITY_SHOP_BUY_PER_DAY : MAX_FOREIGN_SELL_PER_ITEM);
      return candidates[0] ?? null;
    }
    if (source === "bazaar_average")
      add("bazaar_average", entry.bazaar_average);
    else if (source === "lowest_price")
      add("lowest_price", entry.lowest_price);
    else
      add("market_price", entry.market_price);
    return candidates[0] ?? null;
  }
  __name(resolveDomesticBuy, "resolveDomesticBuy");
  function solveOutboundBag(candidates, baseCapacity, companySpecial, cashBudget, respectCityBuyCap) {
    const profitable = candidates.filter((c) => c.unitProfit > 0 && c.maxQty > 0).sort((a, b) => b.unitProfit - a.unitProfit);
    if (profitable.length === 0)
      return [];
    const bonusCat = companySpecial === "flowers" ? "flower" : companySpecial === "plushies" ? "plushie" : null;
    const fill = /* @__PURE__ */ __name((order, anchor) => {
      let generalLeft = Math.max(1, Math.floor(baseCapacity));
      let bonusLeft = bonusCat ? 5 : 0;
      let cashLeft = cashBudget === null ? Infinity : Math.max(0, cashBudget);
      let cityBuyLeft = respectCityBuyCap ? MAX_CITY_SHOP_BUY_PER_DAY : Infinity;
      const alloc = /* @__PURE__ */ new Map();
      const take = /* @__PURE__ */ __name((c, desired) => {
        if (desired <= 0)
          return;
        const isBonus = bonusCat !== null && c.entry.category === bonusCat;
        const maxSlots = isBonus ? bonusLeft + generalLeft : generalLeft;
        const maxAff = c.buyPrice > 0 && Number.isFinite(cashLeft) ? Math.floor(cashLeft / c.buyPrice) : desired;
        const maxCity = c.buySource === "city_buy" ? cityBuyLeft : Infinity;
        const qty = Math.min(desired, maxSlots, maxAff, c.maxQty, maxCity);
        if (qty <= 0)
          return;
        if (isBonus) {
          const fromBonus = Math.min(bonusLeft, qty);
          bonusLeft -= fromBonus;
          generalLeft -= qty - fromBonus;
        } else {
          generalLeft -= qty;
        }
        if (Number.isFinite(cashLeft))
          cashLeft -= qty * c.buyPrice;
        if (c.buySource === "city_buy" && Number.isFinite(cityBuyLeft))
          cityBuyLeft -= qty;
        alloc.set(c.entry.item_id, (alloc.get(c.entry.item_id) ?? 0) + qty);
      }, "take");
      if (anchor)
        take(order[anchor.idx], anchor.qty);
      for (let i = 0; i < order.length; i++) {
        if (anchor && i === anchor.idx)
          continue;
        if (generalLeft <= 0 && bonusLeft <= 0)
          break;
        take(order[i], order[i].maxQty);
      }
      const items = [];
      let profit = 0;
      for (const c of order) {
        const qty = alloc.get(c.entry.item_id) ?? 0;
        if (qty <= 0)
          continue;
        const totalCost = qty * c.buyPrice;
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
          buyPrice: c.buyPrice,
          sellPrice: c.sellPrice,
          priceIsLive: c.priceIsLive,
          totalCost,
          totalRevenue,
          profit: lineProfit
        });
        profit += lineProfit;
      }
      return { items, profit };
    }, "fill");
    let best = fill(profitable);
    if (cashBudget !== null && Number.isFinite(cashBudget)) {
      const byRoi = [...profitable].sort((a, b) => b.unitProfit / Math.max(1, b.buyPrice) - a.unitProfit / Math.max(1, a.buyPrice));
      const roiTrial = fill(byRoi);
      if (roiTrial.profit > best.profit)
        best = roiTrial;
      const anchorLimit = Math.min(8, profitable.length);
      for (let idx = 0; idx < anchorLimit; idx++) {
        const c = profitable[idx];
        const maxCap = getEffectiveCapacity(baseCapacity, c.entry.category, companySpecial);
        const upper = Math.min(maxCap, c.maxQty, c.buyPrice > 0 ? Math.floor(Math.max(0, cashBudget) / c.buyPrice) : maxCap);
        const roiIdx = byRoi.findIndex((x) => x.entry.item_id === c.entry.item_id);
        for (let q = 0; q <= upper; q++) {
          const t1 = fill(profitable, { idx, qty: q });
          if (t1.profit > best.profit)
            best = t1;
          if (roiIdx >= 0) {
            const t2 = fill(byRoi, { idx: roiIdx, qty: q });
            if (t2.profit > best.profit)
              best = t2;
          }
        }
      }
    }
    return best.items;
  }
  __name(solveOutboundBag, "solveOutboundBag");
  function buildOutboundByCountry(foreignCatalog, settings) {
    const blacklisted = new Set(settings.blacklistedItemIds);
    const disabledIds = new Set(settings.disabledItemIds);
    const map = /* @__PURE__ */ new Map();
    for (const f of foreignCatalog) {
      if (NON_PACKABLE_ITEM_IDS.has(f.item_id))
        continue;
      if (blacklisted.has(f.item_id) || disabledIds.has(f.item_id))
        continue;
      if (!settings.enabledCategories[f.category])
        continue;
      const list = map.get(f.country_code);
      if (list)
        list.push(f);
      else
        map.set(f.country_code, [f]);
    }
    return map;
  }
  __name(buildOutboundByCountry, "buildOutboundByCountry");
  function solveCountryOutbound(rawOut, settings, outboundBuySource, cashBudget, respectCityBuyCap, cityBuyRemaining = MAX_CITY_SHOP_BUY_PER_DAY) {
    const candidates = [];
    for (const entry of rawOut) {
      const buy = resolveDomesticBuy(entry, outboundBuySource, respectCityBuyCap);
      if (!buy)
        continue;
      const hasLiveBm = entry.is_black_market && typeof entry.live_cost === "number" && entry.live_cost > 0;
      const sellPrice = hasLiveBm ? Math.round(entry.live_cost) : Math.round(entry.static_sell_price);
      if (sellPrice <= 0)
        continue;
      const unitProfit = sellPrice - buy.buyPrice;
      if (unitProfit <= 0)
        continue;
      const cityCap = buy.buySource === "city_buy" && respectCityBuyCap ? Math.max(0, cityBuyRemaining) : MAX_FOREIGN_SELL_PER_ITEM;
      const maxQty = Math.min(MAX_FOREIGN_SELL_PER_ITEM, buy.capQty, cityCap);
      if (maxQty <= 0)
        continue;
      candidates.push({
        entry,
        buySource: buy.buySource,
        buyPrice: buy.buyPrice,
        sellPrice,
        priceIsLive: hasLiveBm,
        unitProfit,
        maxQty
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
        noOutboundReason: "Fly empty \u2014 no profitable outbound sales"
      };
    }
    const items = solveOutboundBag(candidates, settings.capacity, settings.companySpecial, cashBudget !== null ? Math.max(0, cashBudget) : null, respectCityBuyCap);
    if (items.length === 0) {
      return {
        items: [],
        totalQty: 0,
        totalCost: 0,
        totalRevenue: 0,
        profit: 0,
        cityQtyUsed: 0,
        noOutboundReason: "Fly empty \u2014 insufficient cash for outbound buys"
      };
    }
    const totalQty = items.reduce((s, i) => s + i.qty, 0);
    const totalCost = items.reduce((s, i) => s + i.totalCost, 0);
    const totalRevenue = items.reduce((s, i) => s + i.totalRevenue, 0);
    const cityQtyUsed = items.filter((i) => i.buySource === "city_buy").reduce((s, i) => s + i.qty, 0);
    return {
      items,
      totalQty,
      totalCost,
      totalRevenue,
      profit: totalRevenue - totalCost,
      cityQtyUsed,
      noOutboundReason: null
    };
  }
  __name(solveCountryOutbound, "solveCountryOutbound");

  // ../../packages/core/dist/planner.js
  var ASSURED_PRIORITY_ORDER = [
    "city_shop",
    "flightclub",
    "trader_price",
    "bazaar_average",
    "market_price",
    "lowest_price"
  ];
  function getRawSourcePrice(item, src) {
    const val = src === "city_shop" ? item.city_shop_price : src === "flightclub" ? item.flightclub_price : src === "trader_price" ? item.trader_price : src === "bazaar_average" ? item.bazaar_average : src === "lowest_price" ? item.lowest_price : item.market_price;
    return typeof val === "number" && Number.isFinite(val) && val > 0 ? Math.round(val) : null;
  }
  __name(getRawSourcePrice, "getRawSourcePrice");
  function resolveEffectiveSellPrice(item, source, applyMarketTax) {
    const netOf = /* @__PURE__ */ __name((src, raw) => src === "market_price" && applyMarketTax ? Math.round(raw * 0.95) : raw, "netOf");
    if (source === "auto") {
      const avail = [];
      for (const src of ASSURED_PRIORITY_ORDER) {
        const raw = getRawSourcePrice(item, src);
        if (raw !== null)
          avail.push({ src, raw, net: netOf(src, raw) });
      }
      if (avail.length === 0) {
        return { rawPrice: 0, effectivePrice: 0, resolvedSource: "market_price" };
      }
      const bestNet = Math.max(...avail.map((a) => a.net));
      const city = avail.find((a) => a.src === "city_shop");
      if (city && city.net >= bestNet) {
        return { rawPrice: city.raw, effectivePrice: city.net, resolvedSource: "city_shop" };
      }
      const fc = avail.find((a) => a.src === "flightclub");
      if (fc && fc.net >= bestNet) {
        return { rawPrice: fc.raw, effectivePrice: fc.net, resolvedSource: "flightclub" };
      }
      const pick = avail.find((a) => a.net === bestNet) ?? avail[0];
      return { rawPrice: pick.raw, effectivePrice: pick.net, resolvedSource: pick.src };
    }
    const fallbackOrder = [
      source,
      ...ASSURED_PRIORITY_ORDER.filter((s) => s !== source)
    ];
    for (const src of fallbackOrder) {
      const raw = getRawSourcePrice(item, src);
      if (raw !== null) {
        return { rawPrice: raw, effectivePrice: netOf(src, raw), resolvedSource: src };
      }
    }
    return { rawPrice: 0, effectivePrice: 0, resolvedSource: source };
  }
  __name(resolveEffectiveSellPrice, "resolveEffectiveSellPrice");
  function getEffectiveCapacity(baseCapacity, category, companySpecial) {
    const cap = Math.max(1, Math.floor(baseCapacity));
    if (companySpecial === "flowers" && category === "flower")
      return cap + 5;
    if (companySpecial === "plushies" && category === "plushie")
      return cap + 5;
    return cap;
  }
  __name(getEffectiveCapacity, "getEffectiveCapacity");
  function bonusCategoryOf(special) {
    if (special === "flowers")
      return "flower";
    if (special === "plushies")
      return "plushie";
    return null;
  }
  __name(bonusCategoryOf, "bonusCategoryOf");
  var QUARTER_HOUR_MS = 15 * 6e4;
  function snapToQuarterHourUtc(ms) {
    return Math.round(ms / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
  }
  __name(snapToQuarterHourUtc, "snapToQuarterHourUtc");
  function getSawtoothParams(item, nowMs) {
    const intervalMin = item.avg_restock_interval_min && item.avg_restock_interval_min >= 10 ? item.avg_restock_interval_min : null;
    const peakQty = Math.max(0, Math.round(item.avg_restock_qty || item.last_restock_qty || item.stock || 0));
    const rawDrain = Math.max(0, Number(item.avg_drain_per_min) || 0);
    const durDrain = item.avg_stock_duration_min && item.avg_stock_duration_min > 0 && peakQty > 0 ? peakQty / item.avg_stock_duration_min : 0;
    const drainPerMin = rawDrain > 0 ? rawDrain : durDrain;
    const explicitIso = item.predicted_next_restock_at ?? item.next_restock_at;
    let nextRestockMs = explicitIso ? Date.parse(explicitIso) : NaN;
    const lastRestockMs = item.last_restock_at ? Date.parse(item.last_restock_at) : NaN;
    if (intervalMin !== null) {
      const intervalMs = intervalMin * 6e4;
      if (!Number.isFinite(nextRestockMs) || nextRestockMs <= nowMs) {
        const anchor = Number.isFinite(lastRestockMs) && lastRestockMs > 0 ? lastRestockMs : nextRestockMs;
        if (Number.isFinite(anchor) && anchor > 0) {
          const steps = Math.max(1, Math.ceil((nowMs - anchor) / intervalMs));
          let candidate = snapToQuarterHourUtc(anchor + steps * intervalMs);
          while (candidate <= nowMs)
            candidate += QUARTER_HOUR_MS;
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
  __name(getSawtoothParams, "getSawtoothParams");
  function predictStockAtTime(item, targetTimeMs, nowMs) {
    const target = Math.max(nowMs, targetTimeMs);
    const { intervalMin, peakQty, drainPerMin, nextRestockMs } = getSawtoothParams(item, nowMs);
    const minutesAhead = Math.max(0, (target - nowMs) / 6e4);
    const hasFutureRestock = Number.isFinite(nextRestockMs) && nextRestockMs <= target;
    if (!hasFutureRestock) {
      const remaining2 = Math.max(0, Math.floor(item.stock - drainPerMin * minutesAhead));
      if (remaining2 === 0) {
        return {
          stock: 0,
          status: "out_of_stock",
          note: item.stock <= 0 ? item.is_contraband ? "Out of stock (rare)" : "Out of stock" : "Likely empty before arrival"
        };
      }
      if (remaining2 <= 50) {
        return { stock: remaining2, status: "low_stock", note: `~${remaining2} left on arrival` };
      }
      return { stock: remaining2, status: "in_stock", note: null };
    }
    let cycleStartMs = nextRestockMs;
    if (intervalMin !== null) {
      const intervalMs = intervalMin * 6e4;
      const jumps = Math.floor((target - cycleStartMs) / intervalMs);
      if (jumps > 0)
        cycleStartMs += jumps * intervalMs;
    }
    const estPeak = peakQty > 0 ? peakQty : Math.max(10, Math.round(item.stock || 150));
    const postRestockMin = Math.max(0, (target - cycleStartMs) / 6e4);
    const remaining = Math.max(0, Math.floor(estPeak - drainPerMin * postRestockMin));
    if (remaining === 0) {
      return { stock: 0, status: "out_of_stock", note: "Expected to sell out after restock" };
    }
    return {
      stock: remaining,
      status: remaining <= 50 ? "low_stock" : "predicted_restock",
      note: `Restock forecast (~${remaining})`
    };
  }
  __name(predictStockAtTime, "predictStockAtTime");
  function generateStockForecastSeries(item, windowStartMs, windowEndMs, nowMs) {
    if (windowEndMs <= windowStartMs)
      return [];
    const { intervalMin, peakQty, drainPerMin, nextRestockMs } = getSawtoothParams(item, nowMs);
    const pts = [];
    const toOffset = /* @__PURE__ */ __name((ms) => Math.max(0, (ms - windowStartMs) / 6e4), "toOffset");
    const push = /* @__PURE__ */ __name((ms, stock, isRestock = false) => {
      if (ms < windowStartMs || ms > windowEndMs)
        return;
      pts.push({ offsetMin: toOffset(ms), stock: Math.max(0, Math.round(stock)), isRestock });
    }, "push");
    const startMs = Math.max(windowStartMs, nowMs);
    const initialStock = item.stock > 0 && drainPerMin > 0 ? Math.max(0, item.stock - drainPerMin * Math.max(0, (startMs - nowMs) / 6e4)) : Math.max(0, item.stock);
    let cursorMs = startMs;
    let cursorStock = initialStock;
    push(cursorMs, cursorStock);
    const cycleEvents = [];
    if (Number.isFinite(nextRestockMs)) {
      const intervalMs = intervalMin ? intervalMin * 6e4 : 0;
      let rMs = nextRestockMs;
      let guard = 0;
      while (rMs <= windowEndMs && guard < 40) {
        if (rMs > startMs)
          cycleEvents.push(rMs);
        if (intervalMs <= 0)
          break;
        rMs += intervalMs;
        guard += 1;
      }
    }
    for (const rMs of cycleEvents) {
      if (cursorStock > 0 && drainPerMin > 0) {
        const zeroMs = cursorMs + cursorStock / drainPerMin * 6e4;
        if (zeroMs < rMs) {
          push(zeroMs, 0);
          push(rMs - 1, 0);
        } else {
          const atJump = Math.max(0, cursorStock - drainPerMin * ((rMs - cursorMs) / 6e4));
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
    if (cursorMs < windowEndMs) {
      if (cursorStock > 0 && drainPerMin > 0) {
        const zeroMs = cursorMs + cursorStock / drainPerMin * 6e4;
        if (zeroMs < windowEndMs) {
          push(zeroMs, 0);
          push(windowEndMs, 0);
        } else {
          push(windowEndMs, Math.max(0, cursorStock - drainPerMin * ((windowEndMs - cursorMs) / 6e4)));
        }
      } else {
        push(windowEndMs, cursorStock);
      }
    }
    return pts;
  }
  __name(generateStockForecastSeries, "generateStockForecastSeries");
  function computeMaxRoundTripMinutes(settings, timing) {
    const limits = [];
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
    if (limits.length === 0)
      return null;
    return Math.max(1, Math.min(...limits));
  }
  __name(computeMaxRoundTripMinutes, "computeMaxRoundTripMinutes");
  var DEADLINE_LABELS = {
    drug: "Drug CD",
    medical: "Med CD",
    booster: "Booster CD",
    oc: "OC Ready",
    rankedWar: "Ranked War"
  };
  function computeDeadlines(settings, timing, startMs, endMs) {
    if (!timing)
      return [];
    const rawTargets = [
      ["drug", timing.drugCooldownSec && timing.drugCooldownSec > 0 ? startMs + timing.drugCooldownSec * 1e3 : null],
      ["medical", timing.medicalCooldownSec && timing.medicalCooldownSec > 0 ? startMs + timing.medicalCooldownSec * 1e3 : null],
      ["booster", timing.boosterCooldownSec && timing.boosterCooldownSec > 0 ? startMs + timing.boosterCooldownSec * 1e3 : null],
      ["oc", timing.ocReadyAtIso ? Date.parse(timing.ocReadyAtIso) : null],
      ["rankedWar", timing.rankedWarStartAtIso ? Date.parse(timing.rankedWarStartAtIso) : null]
    ];
    const markers = [];
    for (const [key, rawMs] of rawTargets) {
      const rule = settings.returnBefore?.[key];
      if (!rule?.enabled || !rawMs || !Number.isFinite(rawMs))
        continue;
      const effectiveMs = rawMs + (Number(rule.leewayMinutes) || 0) * 6e4;
      if (effectiveMs <= startMs || effectiveMs > endMs)
        continue;
      markers.push({
        key,
        label: DEADLINE_LABELS[key],
        atIso: new Date(rawMs).toISOString(),
        effectiveAtIso: new Date(effectiveMs).toISOString(),
        offsetMin: Math.max(1, Math.floor((effectiveMs - startMs) / 6e4))
      });
    }
    markers.sort((a, b) => a.offsetMin - b.offsetMin);
    return markers;
  }
  __name(computeDeadlines, "computeDeadlines");
  function computeTimelineIndicators(settings, timing, startMs, endMs) {
    if (!timing)
      return [];
    const list = [];
    const push = /* @__PURE__ */ __name((key, label, rawMs, isEnforced, leewayMin = 0) => {
      if (!rawMs || !Number.isFinite(rawMs))
        return;
      const effectiveMs = rawMs + leewayMin * 6e4;
      if (effectiveMs <= startMs || effectiveMs > endMs)
        return;
      list.push({
        key,
        label,
        atIso: new Date(rawMs).toISOString(),
        effectiveAtIso: new Date(effectiveMs).toISOString(),
        offsetMin: Math.max(1, Math.floor((effectiveMs - startMs) / 6e4)),
        isEnforced
      });
    }, "push");
    const cdEntries = [
      ["drug", timing.drugCooldownSec && timing.drugCooldownSec > 0 ? startMs + timing.drugCooldownSec * 1e3 : null],
      ["medical", timing.medicalCooldownSec && timing.medicalCooldownSec > 0 ? startMs + timing.medicalCooldownSec * 1e3 : null],
      ["booster", timing.boosterCooldownSec && timing.boosterCooldownSec > 0 ? startMs + timing.boosterCooldownSec * 1e3 : null],
      ["oc", timing.ocReadyAtIso ? Date.parse(timing.ocReadyAtIso) : null],
      ["rankedWar", timing.rankedWarStartAtIso ? Date.parse(timing.rankedWarStartAtIso) : null]
    ];
    for (const [key, rawMs] of cdEntries) {
      const rule = settings.returnBefore?.[key];
      push(key, DEADLINE_LABELS[key], rawMs, Boolean(rule?.enabled), rule?.enabled ? Number(rule.leewayMinutes) || 0 : 0);
    }
    if (typeof timing.energyMax === "number" && typeof timing.energyCurrent === "number" && timing.energyCurrent < timing.energyMax) {
      const inc = timing.energyIncrement ?? 5;
      const intSec = timing.energyIntervalSec ?? (timing.isDonator ? 600 : 900);
      const ticks = Math.ceil((timing.energyMax - timing.energyCurrent) / Math.max(1, inc));
      push("energyFull", "Energy full", startMs + ticks * intSec * 1e3, settings.wasteEnergyLimit !== null);
    }
    if (typeof timing.nerveMax === "number" && typeof timing.nerveCurrent === "number" && timing.nerveCurrent < timing.nerveMax) {
      const inc = timing.nerveIncrement ?? 1;
      const intSec = timing.nerveIntervalSec ?? 300;
      const ticks = Math.ceil((timing.nerveMax - timing.nerveCurrent) / Math.max(1, inc));
      push("nerveFull", "Nerve full", startMs + ticks * intSec * 1e3, settings.wasteNerveLimit !== null);
    }
    list.sort((a, b) => a.offsetMin - b.offsetMin);
    return list;
  }
  __name(computeTimelineIndicators, "computeTimelineIndicators");
  function computePlanningWindow(settings, nowMs = Date.now()) {
    const autoShiftMs = Math.max(1, Math.min(72, settings.autoShiftHours || 12)) * 36e5;
    let startMs = nowMs;
    if (settings.departureMode === "custom" && settings.startTimeIso) {
      const parsed = Date.parse(settings.startTimeIso);
      if (Number.isFinite(parsed))
        startMs = parsed;
    }
    let endMs = startMs + autoShiftMs;
    if (settings.departureMode === "custom" && settings.endTimeIso) {
      const parsed = Date.parse(settings.endTimeIso);
      if (Number.isFinite(parsed) && parsed > startMs)
        endMs = parsed;
    }
    const totalMinutes = Math.max(1, Math.min(4320, Math.floor((endMs - startMs) / 6e4)));
    return { startMs, endMs: startMs + totalMinutes * 6e4, totalMinutes };
  }
  __name(computePlanningWindow, "computePlanningWindow");
  function evaluateMarketItems(items, settings, nowMs = Date.now()) {
    const { startMs, totalMinutes } = computePlanningWindow(settings, nowMs);
    const transferMin = Math.max(0, Math.floor(settings.transferMinutes || 0));
    const enabledCountries = new Set(settings.enabledCountries);
    const blacklisted = new Set(settings.blacklistedItemIds);
    const disabledIds = new Set(settings.disabledItemIds);
    const cashLimit = settings.maxCashPerTrip ?? settings.cashOnHand;
    const evaluated = items.map((item) => {
      const override = settings.priceOverrides[item.item_id];
      const buyCost = override?.cost !== void 0 ? Math.max(0, override.cost) : Math.max(0, item.cost);
      const hasManualSell = override?.sellPrice !== void 0;
      const resolved = hasManualSell ? {
        rawPrice: Math.max(0, override.sellPrice),
        effectivePrice: Math.max(0, override.sellPrice),
        resolvedSource: "manual"
      } : resolveEffectiveSellPrice(item, override?.sellSource ?? settings.priceSource, settings.applyMarketTax);
      const rawSellPrice = resolved.rawPrice;
      const effectiveSellPrice = resolved.effectivePrice;
      const oneWayMinutes = getOneWayFlightMinutes(item.country_code, settings.travelMethod, settings.mailingBook);
      const roundTripMinutes = oneWayMinutes * 2 + transferMin;
      const minNeeded = settings.preferredEndLocation === "abroad" ? oneWayMinutes : roundTripMinutes;
      const fitsInWindow = minNeeded <= totalMinutes;
      const effectiveCapacity = getEffectiveCapacity(settings.capacity, item.category, settings.companySpecial);
      const maxAffordableQty = cashLimit !== null && cashLimit >= 0 && buyCost > 0 ? Math.min(effectiveCapacity, Math.floor(cashLimit / buyCost)) : effectiveCapacity;
      const unitProfit = effectiveSellPrice - buyCost;
      const tripProfit = maxAffordableQty > 0 ? unitProfit * maxAffordableQty : 0;
      const roiPercent = buyCost > 0 ? unitProfit / buyCost * 100 : 0;
      const profitPerHour = roundTripMinutes > 0 ? tripProfit / roundTripMinutes * 60 : 0;
      const landingPrediction = predictStockAtTime(item, startMs + oneWayMinutes * 6e4, nowMs);
      const isBlacklisted = blacklisted.has(item.item_id);
      const isEnabled = !isBlacklisted && !disabledIds.has(item.item_id) && enabledCountries.has(item.country_code) && Boolean(settings.enabledCategories[item.category]);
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
        isEnabled
      };
    });
    evaluated.sort((a, b) => b.profitPerHour - a.profitPerHour);
    return evaluated;
  }
  __name(evaluateMarketItems, "evaluateMarketItems");
  function fillBagGreedy(ordered, baseCapacity, bonusCat, cashBudget, anchor) {
    let generalLeft = Math.max(1, Math.floor(baseCapacity));
    let bonusLeft = bonusCat ? 5 : 0;
    let cashLeft = cashBudget === null ? Infinity : Math.max(0, cashBudget);
    const alloc = /* @__PURE__ */ new Map();
    const take = /* @__PURE__ */ __name((cand, desiredQty) => {
      if (desiredQty <= 0)
        return;
      const isBonus = bonusCat !== null && cand.evalItem.item.category === bonusCat;
      const maxSlots = isBonus ? bonusLeft + generalLeft : generalLeft;
      const affordable = cand.evalItem.buyCost > 0 && Number.isFinite(cashLeft) ? Math.floor(cashLeft / cand.evalItem.buyCost) : desiredQty;
      const qty = Math.min(desiredQty, maxSlots, affordable);
      if (qty <= 0)
        return;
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
    }, "take");
    if (anchor) {
      const c = ordered[anchor.index];
      const maxStock = c.availableStock === null ? anchor.qty : c.availableStock;
      take(c, Math.min(anchor.qty, maxStock));
    }
    for (let i = 0; i < ordered.length; i++) {
      if (anchor && i === anchor.index)
        continue;
      if (generalLeft <= 0 && bonusLeft <= 0)
        break;
      const c = ordered[i];
      if (c.evalItem.unitProfit <= 0)
        continue;
      const isBonus = bonusCat !== null && c.evalItem.item.category === bonusCat;
      const maxSlots = isBonus ? bonusLeft + generalLeft : generalLeft;
      if (maxSlots <= 0)
        continue;
      const maxStock = c.availableStock === null ? maxSlots : c.availableStock;
      take(c, Math.min(maxSlots, maxStock));
    }
    const items = [];
    let totalQty = 0;
    let totalCost = 0;
    let grossProfit = 0;
    for (const c of ordered) {
      const picked = alloc.get(c.evalItem.item.item_id);
      if (!picked || picked.qty <= 0)
        continue;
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
        stockNote: c.availableStock !== null && picked.qty >= c.availableStock ? `Takes all ~${c.availableStock} left` : c.stockNote
      });
      totalQty += picked.qty;
      totalCost += lineCost;
      grossProfit += lineProfit;
    }
    return { items, totalQty, totalCost, grossProfit };
  }
  __name(fillBagGreedy, "fillBagGreedy");
  function solveCountryBag(candidates, settings, cashBudget) {
    const profitable = candidates.filter((c) => c.evalItem.unitProfit > 0 && (c.availableStock === null || c.availableStock > 0));
    if (profitable.length === 0) {
      return { items: [], totalQty: 0, totalCost: 0, grossProfit: 0 };
    }
    const bonusCat = bonusCategoryOf(settings.companySpecial);
    if (settings.bagMode === "single") {
      let best2 = { items: [], totalQty: 0, totalCost: 0, grossProfit: 0 };
      for (const c of profitable) {
        const cap = getEffectiveCapacity(settings.capacity, c.evalItem.item.category, settings.companySpecial);
        const maxStock = c.availableStock === null ? cap : c.availableStock;
        const maxCash = cashBudget !== null && c.evalItem.buyCost > 0 ? Math.floor(Math.max(0, cashBudget) / c.evalItem.buyCost) : cap;
        const qty = Math.min(cap, maxStock, maxCash);
        if (qty <= 0)
          continue;
        const profit = qty * c.evalItem.unitProfit;
        if (profit > best2.grossProfit) {
          best2 = {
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
                stockNote: c.availableStock !== null && qty < cap ? `Capped by ~${c.availableStock} stock` : c.stockNote
              }
            ],
            totalQty: qty,
            totalCost: qty * c.evalItem.buyCost,
            grossProfit: profit
          };
        }
      }
      return best2;
    }
    const byProfit = [...profitable].sort((a, b) => b.evalItem.unitProfit - a.evalItem.unitProfit);
    let best = fillBagGreedy(byProfit, settings.capacity, bonusCat, cashBudget);
    if (cashBudget !== null && Number.isFinite(cashBudget)) {
      const byRoi = [...profitable].sort((a, b) => {
        const ra = a.evalItem.buyCost > 0 ? a.evalItem.unitProfit / a.evalItem.buyCost : Infinity;
        const rb = b.evalItem.buyCost > 0 ? b.evalItem.unitProfit / b.evalItem.buyCost : Infinity;
        return rb - ra;
      });
      const roiBag = fillBagGreedy(byRoi, settings.capacity, bonusCat, cashBudget);
      if (roiBag.grossProfit > best.grossProfit)
        best = roiBag;
      const limit = Math.min(8, byProfit.length);
      for (let idx = 0; idx < limit; idx++) {
        const cand = byProfit[idx];
        if (cand.evalItem.buyCost <= 0)
          continue;
        const maxCap = getEffectiveCapacity(settings.capacity, cand.evalItem.item.category, settings.companySpecial);
        const maxStock = cand.availableStock === null ? maxCap : cand.availableStock;
        const maxAff = Math.floor(Math.max(0, cashBudget) / cand.evalItem.buyCost);
        const upper = Math.min(maxCap, maxStock, maxAff);
        const roiIdx = byRoi.findIndex((x) => x.evalItem.item.item_id === cand.evalItem.item.item_id);
        for (let q = 0; q <= upper; q++) {
          const trial = fillBagGreedy(byProfit, settings.capacity, bonusCat, cashBudget, {
            index: idx,
            qty: q
          });
          if (trial.grossProfit > best.grossProfit)
            best = trial;
          if (roiIdx >= 0) {
            const trialRoi = fillBagGreedy(byRoi, settings.capacity, bonusCat, cashBudget, {
              index: roiIdx,
              qty: q
            });
            if (trialRoi.grossProfit > best.grossProfit)
              best = trialRoi;
          }
        }
      }
    }
    return best;
  }
  __name(solveCountryBag, "solveCountryBag");
  function buildCountryGroups(evaluated, requireEnabledCountry) {
    const map = /* @__PURE__ */ new Map();
    for (const e of evaluated) {
      if (e.isBlacklisted)
        continue;
      if (requireEnabledCountry && !e.isEnabled)
        continue;
      const list = map.get(e.item.country_code);
      if (list)
        list.push(e);
      else
        map.set(e.item.country_code, [e]);
    }
    return map;
  }
  __name(buildCountryGroups, "buildCountryGroups");
  function makeBagCandidates(group, respectStock, landMs, nowMs, consumed, isLiveSnapshot = false) {
    return group.map((e) => {
      if (!respectStock) {
        return { evalItem: e, availableStock: null, stockNote: null };
      }
      const used = consumed?.get(e.key) ?? 0;
      if (isLiveSnapshot) {
        const liveQty = Math.max(0, e.item.stock - used);
        return {
          evalItem: e,
          availableStock: liveQty,
          stockNote: liveQty <= 0 ? "Out of stock (live)" : "Live stock snapshot"
        };
      }
      const nominalPred = predictStockAtTime(e.item, landMs, nowMs);
      const lateMs = landMs + Math.ceil(e.oneWayMinutes * FLIGHT_TIME_VARIANCE) * 6e4;
      const worstPred = predictStockAtTime(e.item, lateMs, nowMs);
      if (worstPred.stock <= 0) {
        return {
          evalItem: e,
          availableStock: 0,
          stockNote: "Risk: could sell out within +3% flight variance"
        };
      }
      const safeStock = Math.min(nominalPred.stock, worstPred.stock);
      return {
        evalItem: e,
        availableStock: Math.max(0, safeStock - used),
        stockNote: nominalPred.note
      };
    });
  }
  __name(makeBagCandidates, "makeBagCandidates");
  function toPlannedTrip(params) {
    const info = COUNTRY_MAP.get(params.countryCode);
    const out = params.outbound ?? null;
    const outboundProfit = out?.profit ?? 0;
    const outboundCost = out?.totalCost ?? 0;
    const outboundRevenue = out?.totalRevenue ?? 0;
    const netProfit = outboundProfit + params.bag.grossProfit - params.bctCost;
    const cashNeeded = out ? Math.max(outboundCost + params.bctCost, outboundCost + params.bag.totalCost - outboundRevenue + params.bctCost) : params.bag.totalCost + params.bctCost;
    const roi = cashNeeded > 0 ? netProfit / cashNeeded * 100 : 0;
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
      ...params.waitMinutes && params.waitMinutes > 0 ? { waitMinutes: params.waitMinutes } : {},
      oneWayMinutes: params.oneWayMinutes,
      durationMinutes: params.durationMinutes,
      bctCost: params.bctCost,
      totalCashNeeded: cashNeeded,
      profit: netProfit,
      profitPerHour: params.durationMinutes > 0 ? netProfit / params.durationMinutes * 60 : 0,
      roiPercent: roi,
      note: params.note,
      ...out ? {
        outboundItems: out.items,
        outboundCost,
        outboundRevenue,
        outboundProfit,
        noOutboundReason: out.noOutboundReason,
        inboundProfit: params.bag.grossProfit
      } : {}
    };
  }
  __name(toPlannedTrip, "toPlannedTrip");
  function generateTravelPlan(items, settings, nowMs = Date.now(), options = {}) {
    const { startMs, endMs: rawEndMs, totalMinutes: rawTotalMinutes } = computePlanningWindow(settings, nowMs);
    const deadlines = computeDeadlines(settings, options.timing, startMs, rawEndMs);
    const totalMinutes = deadlines.length > 0 ? Math.max(1, Math.min(rawTotalMinutes, deadlines[0].offsetMin)) : rawTotalMinutes;
    const endMs = startMs + totalMinutes * 6e4;
    const indicators = computeTimelineIndicators(settings, options.timing, startMs, endMs);
    const maxRoundTripMinutes = computeMaxRoundTripMinutes(settings, options.timing);
    const transferMin = Math.max(0, Math.floor(settings.transferMinutes || 0));
    const bctPrice = settings.deductBctCost && settings.travelMethod === "business" ? Math.max(0, Math.round(options.bctPrice ?? DEFAULT_BCT_PRICE)) : 0;
    const evaluatedItems = evaluateMarketItems(items, settings, nowMs);
    const allCountryGroups = buildCountryGroups(evaluatedItems, false);
    const enabledCountryGroups = buildCountryGroups(evaluatedItems, true);
    if (maxRoundTripMinutes !== null) {
      for (const cc of [...enabledCountryGroups.keys()]) {
        const rt = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook) * 2 + transferMin;
        if (rt > maxRoundTripMinutes) {
          enabledCountryGroups.delete(cc);
        }
      }
    }
    const initialConsumed = /* @__PURE__ */ new Map();
    const trips = [];
    let startOffset = 0;
    const twoWayEnabled = Boolean(options.foreignCatalog && options.foreignCatalog.length > 0);
    const outboundBuySource = options.outboundBuySource ?? "best_bulk";
    const respectCityBuyCap = options.respectCityBuyCap ?? true;
    const outboundByCountry = twoWayEnabled ? buildOutboundByCountry(options.foreignCatalog, settings) : null;
    let initialCityBuyLeft = respectCityBuyCap ? MAX_CITY_SHOP_BUY_PER_DAY : Number.MAX_SAFE_INTEGER;
    const solveOutboundIfEnabled = /* @__PURE__ */ __name((cc, cashBudget, tripBct, cityLeft) => {
      if (!outboundByCountry)
        return null;
      return solveCountryOutbound(outboundByCountry.get(cc) ?? [], settings, outboundBuySource, cashBudget !== null ? Math.max(0, cashBudget - tripBct) : null, respectCityBuyCap, cityLeft);
    }, "solveOutboundIfEnabled");
    const cashAfterOutbound = /* @__PURE__ */ __name((cashBudget, tripBct, outbound) => {
      if (cashBudget === null)
        return null;
      if (!outbound)
        return Math.max(0, cashBudget - tripBct);
      return Math.max(0, cashBudget - tripBct - outbound.totalCost + outbound.totalRevenue);
    }, "cashAfterOutbound");
    const regularCashLimit = settings.maxCashPerTrip ?? settings.cashOnHand;
    const currentTripCashLimit = settings.cashOnHand ?? settings.maxCashPerTrip;
    const currentTravel = options.currentTravel ?? null;
    const futureBagSettings = settings.bagMode === "mixed" ? { ...settings, bagMode: "single" } : settings;
    if (currentTravel && currentTravel.status !== "in_torn") {
      if (currentTravel.status === "returning") {
        const waitMin = Math.max(1, currentTravel.timeLeftMinutes);
        const dur = Math.min(totalMinutes, waitMin + transferMin);
        trips.push({
          tripNumber: 1,
          isCurrentTrip: true,
          currentPhase: "returning",
          isRehab: false,
          isOneWayEnd: false,
          countryCode: currentTravel.countryCode,
          countryName: currentTravel.countryName ?? "Torn",
          items: [],
          totalQty: 0,
          departAt: new Date(startMs).toISOString(),
          landAbroadAt: null,
          returnAt: new Date(startMs + waitMin * 6e4).toISOString(),
          oneWayMinutes: waitMin,
          durationMinutes: dur,
          bctCost: 0,
          totalCashNeeded: 0,
          profit: 0,
          profitPerHour: 0,
          roiPercent: 0,
          note: `Returning to Torn \u2014 next departure ready in ${waitMin + transferMin}m`,
          ...twoWayEnabled ? {
            outboundItems: [],
            outboundCost: 0,
            outboundRevenue: 0,
            outboundProfit: 0,
            noOutboundReason: "Returning to Torn",
            inboundProfit: 0
          } : {}
        });
        startOffset = dur;
      } else if (currentTravel.countryCode) {
        const cc = currentTravel.countryCode;
        const arrivalOffset = currentTravel.status === "flying_to" ? Math.max(1, currentTravel.timeLeftMinutes) : 0;
        const landMs = startMs + arrivalOffset * 6e4;
        const returnOneWay = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
        const fullDur = arrivalOffset + returnOneWay + transferMin;
        const rawGroup = (allCountryGroups.get(cc) ?? []).filter((e) => Boolean(settings.enabledCategories[e.item.category]) && !settings.disabledItemIds.includes(e.item.item_id));
        const isNearLanding = currentTravel.status === "in_abroad" || arrivalOffset <= 10;
        const currentCarryItems = [];
        let currentCarryRevenue = 0;
        if (twoWayEnabled && options.carriedBagItems && options.carriedBagItems.length > 0) {
          const destCatalog = options.foreignCatalog.filter((f) => f.country_code === cc);
          const byItemId = new Map(destCatalog.map((f) => [f.item_id, f]));
          for (const held of options.carriedBagItems) {
            const entry = byItemId.get(held.itemId);
            if (entry) {
              const hasLiveBm = entry.is_black_market && typeof entry.live_cost === "number" && entry.live_cost > 0;
              const sellPrice = hasLiveBm ? Math.round(entry.live_cost) : Math.round(entry.static_sell_price);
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
                sellableHere: sellPrice > 0
              });
            } else {
              currentCarryItems.push({
                itemId: held.itemId,
                itemName: held.itemName,
                qty: held.qty,
                sellPrice: 0,
                revenue: 0,
                priceIsLive: false,
                shopName: "Not bought here",
                sellableHere: false
              });
            }
          }
        }
        const activeCashBudget = currentTripCashLimit === null ? null : currentTripCashLimit + currentCarryRevenue;
        const cands = makeBagCandidates(rawGroup, settings.respectAbroadStock, landMs, nowMs, void 0, isNearLanding);
        const bag = solveCountryBag(cands, settings, activeCashBudget);
        for (const bi of bag.items) {
          const k = `${cc}:${bi.itemId}`;
          initialConsumed.set(k, (initialConsumed.get(k) ?? 0) + bi.qty);
        }
        const plannedCurrent = toPlannedTrip({
          tripNumber: 1,
          countryCode: cc,
          bag,
          outbound: twoWayEnabled ? {
            items: [],
            totalQty: 0,
            totalCost: 0,
            totalRevenue: currentCarryRevenue,
            profit: 0,
            cityQtyUsed: 0,
            noOutboundReason: currentCarryItems.length > 0 ? null : currentTravel.status === "in_abroad" ? "Already abroad" : "Already in flight"
          } : null,
          departMs: startMs,
          landMs,
          returnMs: new Date(landMs + returnOneWay * 6e4).getTime(),
          oneWayMinutes: returnOneWay,
          durationMinutes: Math.min(totalMinutes, fullDur),
          bctCost: 0,
          isCurrentTrip: true,
          currentPhase: currentTravel.status,
          isRehab: false,
          isOneWayEnd: false,
          note: currentTravel.status === "in_abroad" ? "Currently abroad \u2014 buy this load before flying back" : `In flight (lands in ${arrivalOffset}m) \u2014 buy on arrival`
        });
        if (twoWayEnabled && currentCarryItems.length > 0) {
          plannedCurrent.currentCarryItems = currentCarryItems;
          plannedCurrent.currentCarryRevenue = currentCarryRevenue;
          plannedCurrent.totalCashNeeded = Math.max(0, bag.totalCost - currentCarryRevenue);
        }
        trips.push(plannedCurrent);
        startOffset = fullDur;
      }
    }
    const alreadyVisitedSwi = trips.some((t) => t.countryCode === "swi");
    if (settings.rehabTrip && !alreadyVisitedSwi && startOffset < totalMinutes) {
      const swiOneWay = getOneWayFlightMinutes("swi", settings.travelMethod, settings.mailingBook);
      const swiRt = swiOneWay * 2 + transferMin;
      const canRt = startOffset + swiRt <= totalMinutes;
      const canOw = settings.preferredEndLocation === "abroad" && startOffset + swiOneWay <= totalMinutes;
      if (canRt || canOw) {
        const departMs = startMs + startOffset * 6e4;
        const landMs = departMs + swiOneWay * 6e4;
        const isOw = !canRt && canOw;
        const rawGroup = (allCountryGroups.get("swi") ?? []).filter((e) => Boolean(settings.enabledCategories[e.item.category]) && !settings.disabledItemIds.includes(e.item.item_id));
        const rehabCash = trips.length === 0 ? currentTripCashLimit : regularCashLimit;
        const rehabOutbound = solveOutboundIfEnabled("swi", rehabCash, bctPrice, initialCityBuyLeft);
        if (rehabOutbound)
          initialCityBuyLeft = Math.max(0, initialCityBuyLeft - rehabOutbound.cityQtyUsed);
        const bag = solveCountryBag(makeBagCandidates(rawGroup, settings.respectAbroadStock, landMs, nowMs, initialConsumed), futureBagSettings, cashAfterOutbound(rehabCash, bctPrice, rehabOutbound));
        for (const bi of bag.items) {
          const k = `swi:${bi.itemId}`;
          initialConsumed.set(k, (initialConsumed.get(k) ?? 0) + bi.qty);
        }
        trips.push(toPlannedTrip({
          tripNumber: trips.length + 1,
          countryCode: "swi",
          bag,
          outbound: rehabOutbound,
          departMs,
          landMs,
          returnMs: isOw ? null : departMs + swiOneWay * 2 * 6e4,
          oneWayMinutes: swiOneWay,
          durationMinutes: isOw ? swiOneWay : swiRt,
          bctCost: bctPrice,
          isCurrentTrip: false,
          currentPhase: null,
          isRehab: true,
          isOneWayEnd: isOw,
          note: "Forced rehab trip ($250k+/session in Switzerland)"
        }));
        startOffset += isOw ? swiOneWay : swiRt;
      }
    }
    const alreadyEndedAbroad = trips.some((t) => t.isOneWayEnd);
    const enabledCodes = [...enabledCountryGroups.keys()];
    const preferEndAbroad = settings.preferredEndLocation === "abroad";
    if (!alreadyEndedAbroad && startOffset < totalMinutes && enabledCodes.length > 0) {
      if (!settings.respectAbroadStock) {
        const remaining = totalMinutes - startOffset;
        const actions = enabledCodes.map((cc) => {
          const oneWay = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
          const rt = oneWay * 2 + transferMin;
          const group = enabledCountryGroups.get(cc) ?? [];
          const outbound = solveOutboundIfEnabled(cc, regularCashLimit, bctPrice, initialCityBuyLeft);
          const bag = solveCountryBag(makeBagCandidates(group, false, startMs, nowMs), futureBagSettings, cashAfterOutbound(regularCashLimit, bctPrice, outbound));
          const netProfit = (outbound?.profit ?? 0) + bag.grossProfit - bctPrice;
          return { cc, oneWay, rt, bag, outbound, netProfit };
        }).filter((a) => a.netProfit > 0 && (a.bag.totalQty > 0 || (a.outbound?.totalQty ?? 0) > 0));
        const dp = new Float64Array(remaining + 1);
        const choice = new Array(remaining + 1).fill(null);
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
        let bestFinalOw = null;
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
        const seq = [];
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
        if (bestFinalOw)
          seq.push({ a: bestFinalOw, isOw: true });
        let offset = startOffset;
        for (const step of seq) {
          const departMs = startMs + offset * 6e4;
          const landMs = departMs + step.a.oneWay * 6e4;
          const returnMs = step.isOw ? null : departMs + step.a.oneWay * 2 * 6e4;
          const dur = step.isOw ? step.a.oneWay : step.a.rt;
          trips.push(toPlannedTrip({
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
            note: step.a.bag.items.length > 1 ? `Mixed load (${step.a.bag.items.length} items)` : null
          }));
          offset += dur;
        }
      } else {
        const allowPauses = Boolean(settings.allowPausesForRestock);
        const maxPauseMin = 180;
        const beamWidth = allowPauses ? 18 : 14;
        const getRestockWaitCandidates = /* @__PURE__ */ __name((group, currentMs, oneWay, timeLeft) => {
          if (!allowPauses)
            return [];
          const maxWait = Math.min(maxPauseMin, timeLeft - oneWay);
          if (maxWait < 1)
            return [];
          const waits = /* @__PURE__ */ new Set();
          for (const e of group) {
            if (e.unitProfit <= 0)
              continue;
            const { nextRestockMs, intervalMin } = getSawtoothParams(e.item, nowMs);
            if (!Number.isFinite(nextRestockMs))
              continue;
            const intervalMs = intervalMin ? intervalMin * 6e4 : 0;
            let rMs = nextRestockMs;
            const minLandMs = currentMs + (oneWay + 1) * 6e4;
            if (rMs < minLandMs && intervalMs > 0) {
              const jumps = Math.ceil((minLandMs - rMs) / intervalMs);
              rMs += jumps * intervalMs;
            }
            for (let k = 0; k < 2; k++) {
              const w = Math.ceil((rMs - oneWay * 6e4 - currentMs) / 6e4);
              if (w >= 1 && w <= maxWait)
                waits.add(w);
              if (intervalMs <= 0)
                break;
              rMs += intervalMs;
            }
          }
          return [...waits].sort((a, b) => a - b).slice(0, 3);
        }, "getRestockWaitCandidates");
        const minOneWay = Math.min(...enabledCodes.map((cc) => getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook)));
        let beam = [
          {
            offset: startOffset,
            totalProfit: 0,
            totalWaitMin: 0,
            endedAbroad: false,
            consumed: initialConsumed,
            cityBuyLeft: initialCityBuyLeft,
            trips: []
          }
        ];
        const completed = [];
        let iter = 0;
        while (beam.length > 0 && iter < 48) {
          iter += 1;
          const nextBeam = [];
          for (const node of beam) {
            if (node.endedAbroad) {
              completed.push(node);
              continue;
            }
            const timeLeft = totalMinutes - node.offset;
            const currentMs = startMs + node.offset * 6e4;
            let expanded = false;
            for (const cc of enabledCodes) {
              const oneWay = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
              const rt = oneWay * 2 + transferMin;
              if (rt > timeLeft && !(preferEndAbroad && oneWay <= timeLeft))
                continue;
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
                if (!canRt && !canOw)
                  continue;
                const departMs = currentMs + waitMin * 6e4;
                const landMs = departMs + oneWay * 6e4;
                const bag = solveCountryBag(makeBagCandidates(group, true, landMs, nowMs, node.consumed), futureBagSettings, bagCash);
                const netProfit = (outbound?.profit ?? 0) + bag.grossProfit - bctPrice;
                if (bag.totalQty <= 0 && (outbound?.totalQty ?? 0) <= 0 || netProfit <= 0)
                  continue;
                if (waitMin === 0) {
                  if (canRt)
                    bestImmediateProfit = netProfit;
                  if (canOw)
                    bestImmediateOwProfit = netProfit;
                } else {
                  const beatsRt = canRt && netProfit > bestImmediateProfit;
                  const beatsOw = canOw && netProfit > bestImmediateOwProfit;
                  if (!beatsRt && !beatsOw)
                    continue;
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
                    returnMs: departMs + oneWay * 2 * 6e4,
                    waitMinutes: waitMin,
                    oneWayMinutes: oneWay,
                    durationMinutes: rt,
                    bctCost: bctPrice,
                    isCurrentTrip: false,
                    currentPhase: null,
                    isRehab: false,
                    isOneWayEnd: false,
                    note: [pauseNote, loadNote].filter(Boolean).join(" \xB7 ") || null
                  });
                  nextBeam.push({
                    offset: node.offset + waitMin + rt,
                    totalProfit: node.totalProfit + netProfit,
                    totalWaitMin: node.totalWaitMin + waitMin,
                    endedAbroad: false,
                    consumed: nextConsumed,
                    cityBuyLeft: Math.max(0, node.cityBuyLeft - (outbound?.cityQtyUsed ?? 0)),
                    trips: [...node.trips, trip]
                  });
                }
                if (canOw && remAfterWait < rt + minOneWay && (waitMin === 0 || netProfit > bestImmediateOwProfit)) {
                  expanded = true;
                  const loadNote = bag.items.length > 1 ? `Final 1-way mixed (${bag.items.length} items)` : "Final 1-way flight";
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
                    note: [pauseNote, loadNote].filter(Boolean).join(" \xB7 ") || null
                  });
                  completed.push({
                    offset: node.offset + waitMin + oneWay,
                    totalProfit: node.totalProfit + netProfit,
                    totalWaitMin: node.totalWaitMin + waitMin,
                    endedAbroad: true,
                    consumed: node.consumed,
                    cityBuyLeft: Math.max(0, node.cityBuyLeft - (outbound?.cityQtyUsed ?? 0)),
                    trips: [...node.trips, trip]
                  });
                }
              }
            }
            if (!expanded)
              completed.push(node);
          }
          const bestRate = nextBeam.length > 0 ? Math.max(0, ...nextBeam.map((n) => n.offset > startOffset ? n.totalProfit / (n.offset - startOffset) : 0)) : 0;
          nextBeam.sort((a, b) => {
            const sa = a.totalProfit + (totalMinutes - a.offset) * bestRate * 0.55;
            const sb = b.totalProfit + (totalMinutes - b.offset) * bestRate * 0.55;
            return sb - sa;
          });
          beam = nextBeam.slice(0, beamWidth);
        }
        for (const node of beam)
          completed.push(node);
        completed.sort((a, b) => {
          if (b.totalProfit !== a.totalProfit)
            return b.totalProfit - a.totalProfit;
          if (a.totalWaitMin !== b.totalWaitMin)
            return a.totalWaitMin - b.totalWaitMin;
          return b.offset - a.offset;
        });
        for (const t of completed[0]?.trips ?? []) {
          trips.push({ ...t, tripNumber: trips.length + 1 });
        }
      }
    }
    const totalProfit = trips.reduce((s, t) => s + t.profit, 0);
    const totalOutboundProfit = trips.reduce((s, t) => s + (t.outboundProfit ?? 0), 0);
    const totalInboundProfit = trips.reduce((s, t) => s + (t.inboundProfit ?? t.profit + t.bctCost), 0);
    const totalCashTurnover = trips.reduce((s, t) => s + t.totalCashNeeded, 0);
    const peakCashRequired = trips.reduce((m, t) => Math.max(m, t.totalCashNeeded), 0);
    const totalItemsBought = trips.reduce((s, t) => s + t.totalQty, 0);
    const totalFlightMinutes = trips.reduce((s, t) => s + t.durationMinutes, 0);
    const idleMinutes = Math.max(0, totalMinutes - totalFlightMinutes);
    const utilizationPercent = totalMinutes > 0 ? Math.min(100, totalFlightMinutes / totalMinutes * 100) : 0;
    const lastTrip = trips[trips.length - 1];
    const endsAbroad = Boolean(lastTrip?.isOneWayEnd);
    const cashForAlt = regularCashLimit;
    const enrichedTrips = trips.map((trip) => {
      if (!trip.countryCode || trip.currentPhase === "returning")
        return trip;
      const landMs = trip.landAbroadAt ? Date.parse(trip.landAbroadAt) : Date.parse(trip.departAt);
      const group = allCountryGroups.get(trip.countryCode) ?? [];
      const primaryBag = trip.items[0];
      const primaryEval = primaryBag ? group.find((e) => e.item.item_id === primaryBag.itemId) : void 0;
      let predictedStockOnLanding = primaryBag?.predictedStockOnLanding ?? null;
      let worstCaseStockOnLanding = null;
      const isLiveSnapshot = trip.isCurrentTrip && (trip.currentPhase === "in_abroad" || trip.currentPhase === "flying_to" && (landMs - nowMs) / 6e4 <= 10);
      let predictedStockStatus = "in_stock";
      let predictedRestockAtIso = null;
      let restockIntervalMin = null;
      let restockStddevMin = null;
      let avgStockDurationMin = null;
      let dataAgeMinutes = null;
      let forecastSeries = [];
      if (primaryEval) {
        if (isLiveSnapshot) {
          predictedStockOnLanding = primaryEval.item.stock;
          worstCaseStockOnLanding = primaryEval.item.stock;
          predictedStockStatus = primaryEval.item.stock <= 0 ? "out_of_stock" : primaryEval.item.stock <= 50 ? "low_stock" : "in_stock";
        } else {
          const pred = predictStockAtTime(primaryEval.item, landMs, nowMs);
          const lateMs = landMs + Math.ceil(primaryEval.oneWayMinutes * FLIGHT_TIME_VARIANCE) * 6e4;
          const worstPred = predictStockAtTime(primaryEval.item, lateMs, nowMs);
          predictedStockOnLanding = pred.stock;
          worstCaseStockOnLanding = worstPred.stock;
          predictedStockStatus = worstPred.stock <= 0 ? "out_of_stock" : pred.status;
        }
        const params = getSawtoothParams(primaryEval.item, nowMs);
        predictedRestockAtIso = Number.isFinite(params.nextRestockMs) ? new Date(params.nextRestockMs).toISOString() : null;
        restockIntervalMin = params.intervalMin;
        restockStddevMin = primaryEval.item.restock_interval_stddev_min ?? null;
        avgStockDurationMin = primaryEval.item.avg_stock_duration_min ?? null;
        const updatedMs = primaryEval.item.source_updated_at ? Date.parse(primaryEval.item.source_updated_at) : Date.parse(primaryEval.item.stock_updated_at);
        dataAgeMinutes = Number.isFinite(updatedMs) ? Math.max(0, Math.round((nowMs - updatedMs) / 6e4)) : null;
        forecastSeries = generateStockForecastSeries(primaryEval.item, startMs, endMs, nowMs);
      }
      const usedIds = new Set(trip.items.map((i) => i.itemId));
      let alternativeItem = null;
      const altCandidates = group.filter((e) => !usedIds.has(e.item.item_id) && e.unitProfit > 0 && Boolean(settings.enabledCategories[e.item.category]) && !settings.disabledItemIds.includes(e.item.item_id)).map((e) => {
        const cap = getEffectiveCapacity(settings.capacity, e.item.category, settings.companySpecial);
        const pred = isLiveSnapshot ? {
          stock: e.item.stock,
          status: e.item.stock <= 0 ? "out_of_stock" : e.item.stock <= 50 ? "low_stock" : "in_stock"
        } : predictStockAtTime(e.item, landMs, nowMs);
        const maxStock = settings.respectAbroadStock ? pred.stock : cap;
        const limitCash = trip.isCurrentTrip ? currentTripCashLimit : cashForAlt;
        const maxAff = limitCash !== null && e.buyCost > 0 ? Math.floor(Math.max(0, limitCash) / e.buyCost) : cap;
        const qty = Math.min(cap, maxStock, maxAff);
        return { e, pred, qty, profit: qty * e.unitProfit };
      }).filter((x) => x.qty > 0 && x.profit > 0).sort((a, b) => b.profit - a.profit);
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
          forecastSeries: generateStockForecastSeries(top.e.item, startMs, endMs, nowMs)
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
        alternativeItem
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
        ...twoWayEnabled ? { totalOutboundProfit, totalInboundProfit } : {},
        totalCashTurnover,
        peakCashRequired,
        totalTrips: trips.length,
        totalItemsBought,
        totalFlightMinutes,
        idleMinutes,
        utilizationPercent,
        profitPerHour: totalMinutes > 0 ? totalProfit / totalMinutes * 60 : 0,
        endsAbroad,
        endLocationLabel: endsAbroad ? lastTrip.countryName : "Torn"
      },
      evaluatedItems
    };
  }
  __name(generateTravelPlan, "generateTravelPlan");

  // src/platform.ts
  var PDA_INJECTED_KEY = "###PDA-APIKEY###";
  var STORAGE_PREFIX = "torntravelFree.us.v1.";
  function getInjectedPdaApiKey() {
    const candidate = PDA_INJECTED_KEY.trim();
    if (!candidate || candidate.includes("PDA-APIKEY") || candidate.length < 8) {
      return null;
    }
    return candidate;
  }
  __name(getInjectedPdaApiKey, "getInjectedPdaApiKey");
  function storageGet(key) {
    const fullKey = `${STORAGE_PREFIX}${key}`;
    try {
      if (typeof GM_getValue === "function") {
        const val = GM_getValue(fullKey);
        if (typeof val === "string" && val.length > 0) return val;
      }
    } catch {
    }
    try {
      return window.localStorage.getItem(fullKey);
    } catch {
      return null;
    }
  }
  __name(storageGet, "storageGet");
  function storageSet(key, value) {
    const fullKey = `${STORAGE_PREFIX}${key}`;
    try {
      if (typeof GM_setValue === "function") {
        GM_setValue(fullKey, value);
      }
    } catch {
    }
    try {
      window.localStorage.setItem(fullKey, value);
    } catch {
    }
  }
  __name(storageSet, "storageSet");
  function storageRemove(key) {
    const fullKey = `${STORAGE_PREFIX}${key}`;
    try {
      if (typeof GM_setValue === "function") {
        GM_setValue(fullKey, "");
      }
    } catch {
    }
    try {
      window.localStorage.removeItem(fullKey);
    } catch {
    }
  }
  __name(storageRemove, "storageRemove");
  function getActiveApiKey() {
    const pdaKey = getInjectedPdaApiKey();
    if (pdaKey) return { key: pdaKey, source: "pda" };
    const localKey = storageGet("apiKey")?.trim();
    if (localKey && localKey.length >= 8) return { key: localKey, source: "local" };
    return { key: null, source: "none" };
  }
  __name(getActiveApiKey, "getActiveApiKey");
  async function httpGetJson(url) {
    if (typeof PDA_httpGet === "function") {
      const res2 = await PDA_httpGet(url, {});
      if (res2.status < 200 || res2.status >= 300) {
        throw new Error(`HTTP ${res2.status}`);
      }
      return JSON.parse(res2.responseText);
    }
    if (typeof GM_xmlhttpRequest === "function") {
      return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: "GET",
          url,
          timeout: 15e3,
          onload: /* @__PURE__ */ __name((res2) => {
            if (res2.status < 200 || res2.status >= 300) {
              reject(new Error(`HTTP ${res2.status}`));
              return;
            }
            try {
              resolve(JSON.parse(res2.responseText));
            } catch {
              reject(new Error("Invalid JSON response"));
            }
          }, "onload"),
          onerror: /* @__PURE__ */ __name(() => reject(new Error("Network error")), "onerror"),
          ontimeout: /* @__PURE__ */ __name(() => reject(new Error("Request timed out")), "ontimeout")
        });
      });
    }
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  }
  __name(httpGetJson, "httpGetJson");
  function formatMoney(amount) {
    const abs = Math.abs(amount);
    const sign = amount < 0 ? "-" : "";
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(abs >= 1e5 ? 0 : 1)}K`;
    return `${sign}$${Math.round(abs).toLocaleString()}`;
  }
  __name(formatMoney, "formatMoney");
  function formatDuration(minutes) {
    const m = Math.max(0, Math.round(minutes));
    const h = Math.floor(m / 60);
    const rem = m % 60;
    if (h === 0) return `${rem}m`;
    if (rem === 0) return `${h}h`;
    return `${h}h ${rem}m`;
  }
  __name(formatDuration, "formatDuration");
  function formatClock(iso, timeDisplay, clockFormat) {
    if (!iso) return "\u2014";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "\u2014";
    return d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: clockFormat === "12h",
      timeZone: timeDisplay === "tct" ? "UTC" : void 0
    });
  }
  __name(formatClock, "formatClock");

  // src/settings-codec.ts
  var PREFIX = "tt2:";
  function toBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  __name(toBase64Url, "toBase64Url");
  function fromBase64Url(b64) {
    const norm = b64.replace(/-/g, "+").replace(/_/g, "/");
    const padded = norm + "=".repeat((4 - norm.length % 4) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  __name(fromBase64Url, "fromBase64Url");
  function encodeSettingsCode(settings) {
    const diff = {};
    for (const key of Object.keys(DEFAULT_PLANNER_SETTINGS)) {
      if (key === "cashOnHand") continue;
      const cur = settings[key];
      const def = DEFAULT_PLANNER_SETTINGS[key];
      if (JSON.stringify(cur) !== JSON.stringify(def)) {
        diff[key] = cur;
      }
    }
    return `${PREFIX}${toBase64Url(JSON.stringify(diff))}`;
  }
  __name(encodeSettingsCode, "encodeSettingsCode");
  function decodeSettingsCode(input) {
    const trimmed = input.trim();
    const payload = trimmed.startsWith(PREFIX) ? trimmed.slice(PREFIX.length) : trimmed;
    if (!payload) throw new Error("Paste a tt2:... settings code first.");
    const raw = trimmed.startsWith("{") ? trimmed : fromBase64Url(payload);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid settings code.");
    }
    const src = parsed;
    const safe = {};
    const allowed = new Set(Object.keys(DEFAULT_PLANNER_SETTINGS));
    for (const [k, v] of Object.entries(src)) {
      if (k === "cashOnHand" || !allowed.has(k)) continue;
      safe[k] = v;
    }
    return safe;
  }
  __name(decodeSettingsCode, "decodeSettingsCode");

  // src/torn-api.ts
  var _TornApiError = class _TornApiError extends Error {
    constructor(message, code) {
      super(message);
      __publicField(this, "code");
      __publicField(this, "fatalKey");
      __publicField(this, "rateLimited");
      this.name = "TornApiError";
      this.code = code;
      this.fatalKey = code === 1 || code === 2 || code === 10 || code === 13 || code === 18;
      this.rateLimited = code === 5 || code === 8 || code === 9 || code === 14;
    }
  };
  __name(_TornApiError, "TornApiError");
  var TornApiError = _TornApiError;
  function tierFromLevel(level) {
    if (level === 4) return "full";
    if (level === 3) return "limited";
    if (level === 2) return "minimal";
    return "public";
  }
  __name(tierFromLevel, "tierFromLevel");
  async function fetchTornUserSnapshot(apiKey) {
    const clean = apiKey.trim();
    if (!clean || clean.length < 8) throw new Error("Enter a valid Torn API key.");
    const encodedKey = encodeURIComponent(clean);
    let tier = null;
    let accessType;
    try {
      const info = await httpGetJson(
        `${EXTERNAL_APIS.TORN_API_V1}/key/?selections=info&key=${encodedKey}`
      );
      if (info.error) {
        if (info.error.code !== 16) {
          throw new TornApiError(info.error.error || `Torn API Error #${info.error.code}`, info.error.code);
        }
      } else if (typeof info.access_level === "number") {
        tier = tierFromLevel(info.access_level);
        accessType = info.access_type;
      }
    } catch (err) {
      if (err instanceof TornApiError) throw err;
    }
    const attempts = tier === "full" || tier === "limited" ? [{ tier, selections: "profile,basic,travel,money,perks,bars,cooldowns", label: accessType ?? tier }] : tier === "minimal" ? [{ tier: "minimal", selections: "profile,basic,travel,perks,bars,cooldowns", label: accessType ?? "Minimal Access" }] : tier === "public" ? [{ tier: "public", selections: "profile,basic", label: accessType ?? "Public Only" }] : [
      { tier: "limited", selections: "profile,basic,travel,money,perks,bars,cooldowns", label: "Limited Access" },
      { tier: "minimal", selections: "profile,basic,travel,perks,bars,cooldowns", label: "Minimal Access" },
      { tier: "public", selections: "profile,basic", label: "Public Only" }
    ];
    let lastError = "Failed to verify API key with Torn.";
    for (const attempt of attempts) {
      const hasTimingTier = attempt.tier !== "public";
      const isRichTier = attempt.tier === "limited" || attempt.tier === "full";
      const [json, invJson, ocJson, rwJson] = await Promise.all([
        httpGetJson(
          `${EXTERNAL_APIS.TORN_API_V1}/user/?selections=${attempt.selections}&key=${encodedKey}`
        ),
        isRichTier ? httpGetJson(
          `${EXTERNAL_APIS.TORN_API_V2}/user/travelinventory?key=${encodedKey}`
        ).catch(() => null) : Promise.resolve(null),
        hasTimingTier ? httpGetJson(
          `${EXTERNAL_APIS.TORN_API_V2}/user/organizedcrime?key=${encodedKey}`
        ).catch(() => null) : Promise.resolve(null),
        hasTimingTier ? httpGetJson(
          `${EXTERNAL_APIS.TORN_API_V2}/faction/rankedwars?key=${encodedKey}`
        ).catch(() => null) : Promise.resolve(null)
      ]);
      if (json.error) {
        if (json.error.code === 16) {
          lastError = json.error.error || "Access level too low";
          continue;
        }
        throw new TornApiError(json.error.error || `Torn API Error #${json.error.code}`, json.error.code);
      }
      const status = parseTornProfileStatus(json);
      status.accessLevel = attempt.tier;
      status.accessType = attempt.label;
      const inv = invJson && !invJson.error ? invJson.travelinventory : void 0;
      if (inv?.capacity) {
        if (typeof inv.capacity.base === "number") status.bagCapacityBase = inv.capacity.base;
        if (typeof inv.capacity.special === "number") status.bagCapacitySpecial = inv.capacity.special;
      }
      if (Array.isArray(inv?.inventory)) {
        const used = inv.inventory.filter((slot) => slot.item !== null && slot.item !== void 0).length;
        status.bagUsedSlots = used;
        status.bagFreeSlots = Math.max(0, inv.inventory.length - used);
        const ids = [];
        const grouped = /* @__PURE__ */ new Map();
        for (const slot of inv.inventory) {
          if (!slot.item) continue;
          const obj = slot.item;
          const itemId = typeof obj.id === "number" && obj.id > 0 ? obj.id : typeof slot.id === "number" && slot.id > 0 ? slot.id : 0;
          if (itemId <= 0) continue;
          ids.push(itemId);
          const existing = grouped.get(itemId);
          if (existing) existing.qty += 1;
          else {
            grouped.set(itemId, {
              itemId,
              itemName: typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : `Item #${itemId}`,
              qty: 1
            });
          }
        }
        status.bagItemIds = ids;
        status.bagItems = [...grouped.values()];
      }
      const nowSec = Math.floor(Date.now() / 1e3);
      const ocReadyAt = ocJson && !ocJson.error ? ocJson.organizedCrime?.ready_at : null;
      const upcomingWar = rwJson && !rwJson.error && Array.isArray(rwJson.rankedwars) ? rwJson.rankedwars.filter((w) => typeof w.start === "number" && !w.end && w.start > nowSec).sort((a, b) => (a.start ?? 0) - (b.start ?? 0))[0]?.start : null;
      if (hasTimingTier) {
        status.timing = {
          ...status.timing ?? {},
          ocReadyAtIso: typeof ocReadyAt === "number" && ocReadyAt > nowSec ? new Date(ocReadyAt * 1e3).toISOString() : null,
          rankedWarStartAtIso: typeof upcomingWar === "number" ? new Date(upcomingWar * 1e3).toISOString() : null
        };
      }
      return { status, accessLevel: attempt.tier, accessType: attempt.label };
    }
    throw new Error(lastError);
  }
  __name(fetchTornUserSnapshot, "fetchTornUserSnapshot");

  // src/ui/hud.ts
  var STYLES = `
  :host {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 12px;
    color: #eceef2;
  }
  * { box-sizing: border-box; }
  .ttf-pill {
    position: fixed;
    right: 12px;
    z-index: 9990;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 999px;
    border: 1px solid #2b313d;
    background: rgba(11, 12, 14, 0.94);
    color: #eceef2;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(8px);
    touch-action: none;
    user-select: none;
    font-size: 12px;
    font-weight: 600;
  }
  .ttf-pill:hover { border-color: #4c5463; }
  .ttf-dot { width: 7px; height: 7px; border-radius: 50%; background: #4ade80; flex-shrink: 0; }
  .ttf-dot.warn { background: #fbbf24; }
  .ttf-dot.low { background: #a78bfa; }
  .ttf-dot.err { background: #f87171; }
  .ttf-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .ttf-green { color: #4ade80; }
  .ttf-amber { color: #fbbf24; }
  .ttf-muted { color: #7c8596; }
  .ttf-red { color: #f87171; }
  .ttf-purple { color: #c4b5fd; }
  .ttf-drawer {
    position: fixed;
    right: 12px;
    z-index: 9995;
    width: min(360px, calc(100vw - 24px));
    max-height: min(74vh, 620px);
    display: flex;
    flex-direction: column;
    border-radius: 12px;
    border: 1px solid #282d38;
    background: #0f1115;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
    overflow: hidden;
  }
  .ttf-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-bottom: 1px solid #20242c;
    background: #0b0c0e;
  }
  .ttf-brand { font-size: 13px; font-weight: 700; letter-spacing: -0.02em; }
  .ttf-brand span { color: #555d6e; }
  .ttf-body { overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  .ttf-card { border: 1px solid #20242c; background: #14171d; border-radius: 8px; padding: 10px; }
  .ttf-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .ttf-chip {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 600;
    background: #1f2430;
    color: #9aa3b2;
  }
  .ttf-chip.wait { background: rgba(251, 191, 36, 0.16); color: #fbbf24; }
  .ttf-chip.beta { background: rgba(251, 191, 36, 0.16); color: #fbbf24; }
  .ttf-chip.live { background: rgba(59, 130, 246, 0.18); color: #93c5fd; }
  .ttf-btn {
    padding: 6px 10px;
    border-radius: 6px;
    border: 1px solid #282d38;
    background: #191d25;
    color: #eceef2;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    min-height: 30px;
  }
  .ttf-btn:hover { border-color: #4c5463; }
  .ttf-btn.primary { background: #eceef2; color: #0b0c0e; border-color: #eceef2; font-weight: 600; }
  .ttf-btn.danger { color: #f87171; border-color: #4a2020; background: #1a0f0f; }
  .ttf-input, .ttf-select {
    width: 100%;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid #282d38;
    background: #0b0c0e;
    color: #eceef2;
    font-size: 12px;
  }
  .ttf-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .ttf-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 0;
    font-size: 11px;
    color: #c9d0dc;
    cursor: pointer;
  }
  .ttf-link { color: #93c5fd; text-decoration: none; font-size: 11px; }
  .ttf-link:hover { text-decoration: underline; }
  .ttf-trip-list { display: flex; flex-direction: column; gap: 5px; }
  .ttf-trip-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 5px 7px;
    border-radius: 6px;
    background: #0e1014;
    border: 1px solid #1c2027;
    font-size: 11px;
  }
  .ttf-notice {
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 11px;
    line-height: 1.35;
    border: 1px solid #3b3355;
    background: #161424;
    color: #c4b5fd;
  }
  .ttf-err {
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 11px;
    border: 1px solid #4a2020;
    background: #1a0f0f;
    color: #fca5a5;
  }
  .ttf-hr { height: 1px; background: #1d2129; margin: 2px 0; }
`;
  function tornBuyUrl(itemId, itemName, buySource) {
    if (buySource === "city_buy") return "https://www.torn.com/shops.php";
    return `https://www.torn.com/page.php?sid=ItemMarket#/market/view=search&itemID=${itemId}&itemName=${encodeURIComponent(itemName)}`;
  }
  __name(tornBuyUrl, "tornBuyUrl");
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== void 0) node.textContent = text;
    return node;
  }
  __name(el, "el");
  var _TornTravelHud = class _TornTravelHud {
    constructor(actions) {
      __publicField(this, "host");
      __publicField(this, "shadow");
      __publicField(this, "actions");
      __publicField(this, "open", false);
      __publicField(this, "bottomOffsetPx", 56);
      __publicField(this, "activeTab", "plan");
      __publicField(this, "lastState", null);
      __publicField(this, "feedbackMsg", null);
      this.actions = actions;
      const savedOffset = Number(storageGet("hudBottomPx") ?? 56);
      if (Number.isFinite(savedOffset) && savedOffset >= 12 && savedOffset <= 420) {
        this.bottomOffsetPx = Math.round(savedOffset);
      }
      const existing = document.getElementById("ttf-hud-host");
      if (existing) existing.remove();
      this.host = document.createElement("div");
      this.host.id = "ttf-hud-host";
      this.shadow = this.host.attachShadow({ mode: "open" });
      document.body.appendChild(this.host);
    }
    render(state) {
      this.lastState = state;
      this.shadow.replaceChildren();
      const style = document.createElement("style");
      style.textContent = STYLES;
      this.shadow.appendChild(style);
      if (!this.open) {
        this.shadow.appendChild(this.buildPill(state));
      } else {
        this.shadow.appendChild(this.buildDrawer(state));
      }
    }
    destroy() {
      this.host.remove();
    }
    buildPill(state) {
      const pill = el("button", "ttf-pill");
      pill.type = "button";
      pill.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;
      const isLowLevel = typeof state.user?.level === "number" && state.user.level < 15;
      const dot = el(
        "span",
        `ttf-dot${state.errorMessage ? " err" : isLowLevel ? " low" : state.betaMode ? " warn" : ""}`
      );
      pill.appendChild(dot);
      const first = state.plan?.trips[0];
      if (state.loading && !first) {
        pill.appendChild(el("span", "ttf-muted", "torn.travel\u2026"));
      } else if (first) {
        pill.appendChild(el("span", "", first.countryName));
        if (first.waitMinutes && first.waitMinutes > 0) {
          pill.appendChild(el("span", "ttf-chip wait ttf-mono", `Wait ${formatDuration(first.waitMinutes)}`));
        }
        if (first.profit > 0) {
          pill.appendChild(el("span", "ttf-mono ttf-green", `+${formatMoney(first.profit)}`));
        }
      } else {
        pill.appendChild(el("span", "", "torn.travel"));
      }
      let startY = 0;
      let startBottom = this.bottomOffsetPx;
      let dragged = false;
      pill.addEventListener("pointerdown", (e) => {
        startY = e.clientY;
        startBottom = this.bottomOffsetPx;
        dragged = false;
        pill.setPointerCapture(e.pointerId);
      });
      pill.addEventListener("pointermove", (e) => {
        if (!pill.hasPointerCapture(e.pointerId)) return;
        const dy = startY - e.clientY;
        if (Math.abs(dy) > 6) {
          dragged = true;
          const maxBottom = Math.max(120, window.innerHeight - 80);
          this.bottomOffsetPx = Math.max(12, Math.min(maxBottom, Math.round(startBottom + dy)));
          pill.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;
        }
      });
      pill.addEventListener("pointerup", (e) => {
        if (pill.hasPointerCapture(e.pointerId)) pill.releasePointerCapture(e.pointerId);
        if (dragged) {
          storageSet("hudBottomPx", String(this.bottomOffsetPx));
        } else {
          this.open = true;
          if (this.lastState) this.render(this.lastState);
        }
      });
      return pill;
    }
    buildDrawer(state) {
      const drawer = el("div", "ttf-drawer");
      drawer.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;
      const head = el("div", "ttf-head");
      const brandWrap = el("div");
      brandWrap.style.cssText = "display:flex;align-items:center;gap:6px;";
      const brand = el("div", "ttf-brand");
      brand.append("torn", el("span", "", "."), "travel");
      brandWrap.appendChild(brand);
      if (state.betaMode) {
        brandWrap.appendChild(el("span", "ttf-chip beta", "BETA"));
      }
      head.appendChild(brandWrap);
      const headRight = el("div");
      headRight.style.cssText = "display:flex;align-items:center;gap:6px;";
      const refreshBtn = el("button", "ttf-btn", state.loading ? "\u2026" : "\u21BB");
      refreshBtn.type = "button";
      refreshBtn.title = "Refresh market feed & profile";
      refreshBtn.addEventListener("click", () => this.actions.onRefresh());
      const closeBtn = el("button", "ttf-btn", "\xD7");
      closeBtn.type = "button";
      closeBtn.title = "Collapse";
      closeBtn.addEventListener("click", () => {
        this.open = false;
        if (this.lastState) this.render(this.lastState);
      });
      headRight.append(refreshBtn, closeBtn);
      head.appendChild(headRight);
      drawer.appendChild(head);
      const tabs = el("div");
      tabs.style.cssText = "display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;padding:6px 12px;border-bottom:1px solid #1d2129;background:#0b0c0e;";
      for (const [key, label] of [
        ["plan", "Plan"],
        ["settings", "Settings"],
        ["key", state.keySource === "none" ? "API key" : "Profile"]
      ]) {
        const b = el("button", `ttf-btn${this.activeTab === key ? " primary" : ""}`, label);
        b.type = "button";
        b.addEventListener("click", () => {
          this.activeTab = key;
          this.feedbackMsg = null;
          if (this.lastState) this.render(this.lastState);
        });
        tabs.appendChild(b);
      }
      drawer.appendChild(tabs);
      const body = el("div", "ttf-body");
      if (state.errorMessage) {
        body.appendChild(el("div", "ttf-err", state.errorMessage));
      }
      if (typeof state.user?.level === "number" && state.user.level < 15) {
        body.appendChild(
          el(
            "div",
            "ttf-notice",
            `You're level ${state.user.level} \u2014 traveling unlocks at Level 15. Feel free to explore routes and plan ahead.`
          )
        );
      }
      if (this.feedbackMsg) {
        body.appendChild(el("div", "ttf-card ttf-green", this.feedbackMsg));
      }
      if (this.activeTab === "plan") {
        this.buildPlanBody(body, state);
      } else if (this.activeTab === "settings") {
        this.buildSettingsBody(body, state);
      } else {
        this.buildKeyBody(body, state);
      }
      drawer.appendChild(body);
      return drawer;
    }
    buildPlanBody(body, state) {
      const plan = state.plan;
      if (!plan || plan.trips.length === 0) {
        body.appendChild(
          el("div", "ttf-card ttf-muted", "No profitable trips fit your current settings, stock, or window.")
        );
      } else {
        const first = plan.trips[0];
        const card = el("div", "ttf-card");
        const top = el("div", "ttf-row");
        const titleWrap = el("div");
        titleWrap.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:5px;";
        const title = el("strong", "", first.countryName);
        title.style.fontSize = "13px";
        titleWrap.appendChild(title);
        if (first.isCurrentTrip) {
          titleWrap.appendChild(
            el("span", "ttf-chip live", first.currentPhase === "in_abroad" ? "Abroad" : first.currentPhase === "returning" ? "Returning" : "In flight")
          );
        }
        if (first.waitMinutes && first.waitMinutes > 0) {
          titleWrap.appendChild(el("span", "ttf-chip wait ttf-mono", `Wait ${formatDuration(first.waitMinutes)}`));
        }
        top.appendChild(titleWrap);
        top.appendChild(el("span", "ttf-mono ttf-green", first.profit > 0 ? `+${formatMoney(first.profit)}` : "\u2014"));
        card.appendChild(top);
        const meta = el(
          "div",
          "ttf-mono ttf-muted",
          `${formatClock(first.departAt, state.settings.timeDisplay, state.settings.clockFormat)} \u2192 ${formatClock(first.returnAt ?? first.landAbroadAt, state.settings.timeDisplay, state.settings.clockFormat)} \xB7 ${formatDuration(first.durationMinutes)} \xB7 carry ${formatMoney(first.totalCashNeeded)}`
        );
        meta.style.cssText = "margin-top:4px;font-size:10px;";
        card.appendChild(meta);
        if (first.items.length > 0) {
          const itemsBox = el("div");
          itemsBox.style.cssText = "margin-top:6px;display:flex;flex-direction:column;gap:3px;";
          for (const bi of first.items) {
            const line = el("div", "ttf-row");
            const left = el("span", "", `${bi.qty}\xD7 ${bi.itemName}`);
            const right = el("span", "ttf-mono ttf-green", `+${formatMoney(bi.profit)}`);
            line.append(left, right);
            itemsBox.appendChild(line);
          }
          card.appendChild(itemsBox);
        }
        if (state.betaMode && first.currentCarryItems && first.currentCarryItems.length > 0) {
          card.appendChild(el("div", "ttf-hr"));
          const lbl = el("div", "ttf-amber", "Carrying outbound");
          lbl.style.fontSize = "10px";
          card.appendChild(lbl);
          for (const ci of first.currentCarryItems) {
            const line = el("div", "ttf-row");
            line.append(
              el("span", "", `${ci.qty}\xD7 ${ci.itemName}`),
              el("span", ci.sellableHere ? "ttf-mono ttf-green" : "ttf-muted", ci.sellableHere ? formatMoney(ci.revenue) : "not sold")
            );
            card.appendChild(line);
          }
        } else if (state.betaMode && first.outboundItems && first.outboundItems.length > 0) {
          card.appendChild(el("div", "ttf-hr"));
          const lbl = el("div", "ttf-amber", "Pack outbound (sell)");
          lbl.style.fontSize = "10px";
          card.appendChild(lbl);
          for (const oi of first.outboundItems) {
            const row = el("div");
            row.style.cssText = "display:flex;flex-direction:column;margin-top:2px;";
            const a = el("a", "ttf-link", `${oi.qty}\xD7 ${oi.itemName} \u2197`);
            a.href = tornBuyUrl(oi.itemId, oi.itemName, oi.buySource);
            a.target = "_blank";
            a.rel = "noreferrer noopener";
            const prices = el(
              "div",
              "ttf-mono ttf-muted",
              `${formatMoney(oi.buyPrice)} \u2192 ${formatMoney(oi.sellPrice)} (+${formatMoney(oi.profit)})`
            );
            prices.style.fontSize = "10px";
            row.append(a, prices);
            card.appendChild(row);
          }
        }
        if (first.predictedStockOnLanding !== null && first.predictedStockOnLanding !== void 0) {
          const stockLine = el(
            "div",
            "ttf-mono ttf-muted",
            first.isLiveSnapshot ? `Live stock: ${first.predictedStockOnLanding.toLocaleString()}` : `Est. stock on landing: ~${first.predictedStockOnLanding.toLocaleString()}`
          );
          stockLine.style.cssText = "margin-top:6px;font-size:10px;";
          card.appendChild(stockLine);
        }
        body.appendChild(card);
        if (plan.trips.length > 1) {
          const listLabel = el("div", "ttf-muted", `Next trips (${plan.trips.length - 1})`);
          listLabel.style.fontSize = "10px";
          body.appendChild(listLabel);
          const list = el("div", "ttf-trip-list");
          for (const t of plan.trips.slice(1, 6)) {
            const item = el("div", "ttf-trip-item");
            const left = el("div");
            const label = t.items[0] ? `${t.countryName} \xB7 ${t.items[0].qty}\xD7 ${t.items[0].itemName}` : t.countryName;
            left.appendChild(el("div", "", label));
            const sub = el(
              "div",
              "ttf-mono ttf-muted",
              `${formatClock(t.departAt, state.settings.timeDisplay, state.settings.clockFormat)}${t.waitMinutes ? ` \xB7 wait ${formatDuration(t.waitMinutes)}` : ""}`
            );
            sub.style.fontSize = "10px";
            left.appendChild(sub);
            item.append(left, el("span", "ttf-mono ttf-green", `+${formatMoney(t.profit)}`));
            list.appendChild(item);
          }
          body.appendChild(list);
        }
      }
      const foot = el("div", "ttf-row");
      const age = state.marketAgeMin !== null ? `Feed ${state.marketAgeMin}m ago` : "Feed ready";
      foot.appendChild(el("span", "ttf-mono ttf-muted", age));
      const link = el("a", "ttf-link", "Full planner \u2197");
      link.href = "https://torn-travel-free.vercel.app";
      link.target = "_blank";
      link.rel = "noreferrer noopener";
      foot.appendChild(link);
      body.appendChild(foot);
    }
    buildSettingsBody(body, state) {
      const card = el("div", "ttf-card");
      const grid = el("div", "ttf-grid2");
      const capWrap = el("label");
      capWrap.appendChild(el("div", "ttf-muted", "Capacity"));
      const capInput = el("input", "ttf-input ttf-mono");
      capInput.type = "number";
      capInput.min = "1";
      capInput.max = "100";
      capInput.value = String(state.settings.capacity);
      capInput.addEventListener("change", () => {
        const v = Math.max(1, Math.min(100, Math.floor(Number(capInput.value) || 10)));
        this.actions.onUpdateSettings({ capacity: v });
      });
      capWrap.appendChild(capInput);
      const methodWrap = el("label");
      methodWrap.appendChild(el("div", "ttf-muted", "Travel method"));
      const sel = el("select", "ttf-select");
      for (const [val, label] of [
        ["standard", "Standard"],
        ["airstrip", "Airstrip"],
        ["private", "WLT Private"],
        ["business", "BCT Business"]
      ]) {
        const opt = el("option", "", label);
        opt.value = val;
        opt.selected = state.settings.travelMethod === val;
        sel.appendChild(opt);
      }
      sel.addEventListener("change", () => {
        this.actions.onUpdateSettings({ travelMethod: sel.value });
      });
      methodWrap.appendChild(sel);
      grid.append(capWrap, methodWrap);
      card.appendChild(grid);
      const addToggle = /* @__PURE__ */ __name((label, checked, onToggle, disabled = false) => {
        const row = el("label", "ttf-toggle");
        if (disabled) row.style.opacity = "0.45";
        row.appendChild(el("span", "", label));
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = checked;
        cb.disabled = disabled;
        cb.addEventListener("change", () => onToggle(cb.checked));
        row.appendChild(cb);
        card.appendChild(row);
      }, "addToggle");
      card.appendChild(el("div", "ttf-hr"));
      addToggle("BETA two-way trading", state.betaMode, () => this.actions.onToggleBeta());
      addToggle(
        "Respect abroad stock",
        state.settings.respectAbroadStock,
        (v) => this.actions.onUpdateSettings({ respectAbroadStock: v })
      );
      addToggle(
        "Pause for next trip restock",
        state.settings.allowPausesForRestock,
        (v) => this.actions.onUpdateSettings({ allowPausesForRestock: v }),
        !state.settings.respectAbroadStock
      );
      addToggle(
        "Market tax (\u22125%)",
        state.settings.applyMarketTax,
        (v) => this.actions.onUpdateSettings({ applyMarketTax: v })
      );
      addToggle("Page highlights & Fill buttons", state.badgesEnabled, () => this.actions.onToggleBadges());
      body.appendChild(card);
      const syncCard = el("div", "ttf-card");
      syncCard.appendChild(el("div", "ttf-muted", "Sync settings with web (tt2:... code)"));
      const codeInput = el("input", "ttf-input ttf-mono");
      codeInput.placeholder = "Paste tt2:... code";
      codeInput.style.marginTop = "6px";
      syncCard.appendChild(codeInput);
      const btnRow = el("div", "ttf-grid2");
      btnRow.style.marginTop = "6px";
      const expBtn = el("button", "ttf-btn", "Copy export code");
      expBtn.type = "button";
      expBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(encodeSettingsCode(state.settings));
          this.feedbackMsg = "Settings code copied.";
        } catch {
          this.feedbackMsg = "Clipboard blocked \u2014 use web Export.";
        }
        if (this.lastState) this.render(this.lastState);
      });
      const impBtn = el("button", "ttf-btn primary", "Import code");
      impBtn.type = "button";
      impBtn.addEventListener("click", () => {
        const err = this.actions.onImportCode(codeInput.value);
        this.feedbackMsg = err ?? "Settings imported.";
        if (this.lastState) this.render(this.lastState);
      });
      btnRow.append(expBtn, impBtn);
      syncCard.appendChild(btnRow);
      body.appendChild(syncCard);
    }
    buildKeyBody(body, state) {
      const card = el("div", "ttf-card");
      if (state.keySource === "pda") {
        card.appendChild(el("div", "ttf-green", "Synced from Torn PDA"));
        const sub = el("div", "ttf-muted", "PDA injected your key locally. It is sent only to api.torn.com.");
        sub.style.marginTop = "4px";
        card.appendChild(sub);
      } else if (state.keySource === "local") {
        card.appendChild(el("div", "ttf-green", "Local API key connected"));
        if (state.user) {
          const who = el("div", "", `${state.user.name} \xB7 ${state.user.accessType ?? state.user.accessLevel ?? ""}`);
          who.style.marginTop = "4px";
          card.appendChild(who);
          if (state.user.moneyOnHand !== void 0) {
            card.appendChild(el("div", "ttf-mono ttf-muted", `Cash: ${formatMoney(state.user.moneyOnHand)}`));
          }
        }
        const sub = el("div", "ttf-muted", "Key stays in local manager storage and only calls api.torn.com.");
        sub.style.cssText = "margin-top:6px;font-size:10px;";
        card.appendChild(sub);
        const rmBtn = el("button", "ttf-btn danger", "Remove key");
        rmBtn.type = "button";
        rmBtn.style.marginTop = "8px";
        rmBtn.addEventListener("click", () => {
          this.actions.onRemoveApiKey();
          this.feedbackMsg = "API key removed.";
        });
        card.appendChild(rmBtn);
      } else {
        card.appendChild(el("div", "", "Connect Torn API key (optional)"));
        const sub = el(
          "div",
          "ttf-muted",
          "Limited recommended (cash, bag slots, timers). Never leaves your browser or hits our server."
        );
        sub.style.cssText = "margin:4px 0 8px;font-size:11px;";
        card.appendChild(sub);
        const keyInput = el("input", "ttf-input");
        keyInput.type = "password";
        keyInput.placeholder = "Paste Torn API key";
        keyInput.autocomplete = "off";
        card.appendChild(keyInput);
        const saveBtn = el("button", "ttf-btn primary", "Save key");
        saveBtn.type = "button";
        saveBtn.style.cssText = "margin-top:8px;width:100%;";
        saveBtn.addEventListener("click", () => {
          if (!keyInput.value.trim()) return;
          this.actions.onSaveApiKey(keyInput.value.trim());
          keyInput.value = "";
        });
        card.appendChild(saveBtn);
      }
      body.appendChild(card);
      const ruleNote = el(
        "div",
        "ttf-muted",
        "Rule-safe: read-only planning + manual Fill qty buttons. Zero auto-buy, zero auto-fly, zero telemetry, polls \u22641\xD7/min while tab is visible."
      );
      ruleNote.style.cssText = "font-size:10px;line-height:1.35;";
      body.appendChild(ruleNote);
    }
  };
  __name(_TornTravelHud, "TornTravelHud");
  var TornTravelHud = _TornTravelHud;

  // src/ui/page-badges.ts
  var BADGE_ATTR = "data-ttf-badge";
  var HIGHLIGHT_ATTR = "data-ttf-highlight";
  function setReactInputValue(input, value) {
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    const text = String(Math.max(1, Math.floor(value)));
    if (nativeSetter) {
      nativeSetter.call(input, text);
    } else {
      input.value = text;
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.focus();
  }
  __name(setReactInputValue, "setReactInputValue");
  function clearOldBadges() {
    document.querySelectorAll(`[${BADGE_ATTR}]`).forEach((el2) => el2.remove());
    document.querySelectorAll(`[${HIGHLIGHT_ATTR}]`).forEach((el2) => {
      el2.style.removeProperty("outline");
      el2.style.removeProperty("outline-offset");
      el2.removeAttribute(HIGHLIGHT_ATTR);
    });
  }
  __name(clearOldBadges, "clearOldBadges");
  function makeBadge(kind, text, bg, fg) {
    const span = document.createElement("span");
    span.setAttribute(BADGE_ATTR, kind);
    span.textContent = text;
    span.style.cssText = [
      "display:inline-flex",
      "align-items:center",
      "gap:4px",
      "margin-left:6px",
      "padding:2px 6px",
      "border-radius:999px",
      `background:${bg}`,
      `color:${fg}`,
      "font-size:10px",
      "font-weight:600",
      "line-height:1.2",
      "font-family:ui-monospace,SFMono-Regular,Menlo,monospace",
      "white-space:nowrap",
      "vertical-align:middle",
      "border:1px solid rgba(255,255,255,0.08)"
    ].join(";");
    return span;
  }
  __name(makeBadge, "makeBadge");
  function makeFillButton(qty, findInput) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute(BADGE_ATTR, "fill");
    btn.textContent = `Fill ${qty}`;
    btn.title = "Pre-fills quantity input only (you manually click Buy)";
    btn.style.cssText = [
      "display:inline-flex",
      "align-items:center",
      "margin-left:5px",
      "padding:2px 7px",
      "border-radius:4px",
      "background:#1e3a5f",
      "color:#93c5fd",
      "border:1px solid rgba(147,197,253,0.35)",
      "font-size:10px",
      "font-weight:600",
      "line-height:1.2",
      "cursor:pointer",
      "vertical-align:middle"
    ].join(";");
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const input = findInput();
      if (!input) return;
      setReactInputValue(input, qty);
      btn.textContent = `Filled ${qty}`;
      setTimeout(() => {
        if (btn.isConnected) btn.textContent = `Fill ${qty}`;
      }, 1200);
    });
    return btn;
  }
  __name(makeFillButton, "makeFillButton");
  function isInsideTornTools(el2) {
    return Boolean(el2.closest('[class^="tt-"], [class*=" tt-"], [id^="tt-"], #ttf-hud-host'));
  }
  __name(isInsideTornTools, "isInsideTornTools");
  function extractItemIdFromImg(root) {
    const img = root.querySelector('img[src*="/images/items/"]');
    if (!img) return null;
    const src = img.getAttribute("src") ?? "";
    const m = src.match(/\/images\/items\/(\d+)\//);
    return m ? Number(m[1]) : null;
  }
  __name(extractItemIdFromImg, "extractItemIdFromImg");
  function applyTravelAgencyBadges(trip) {
    if (!trip || !trip.countryName || trip.isCurrentTrip) return;
    const targetName = trip.countryName.toLowerCase();
    const shortAlias = trip.countryCode === "uni" ? "uk" : trip.countryCode === "uae" ? "uae" : trip.countryCode === "cay" ? "cayman" : targetName;
    const candidates = document.querySelectorAll('h1, h2, h3, h4, button, [role="button"], span, div');
    let marked = 0;
    for (const el2 of candidates) {
      if (marked >= 2 || isInsideTornTools(el2)) continue;
      if (el2.children.length > 2) continue;
      const text = (el2.textContent ?? "").trim().toLowerCase();
      if (!text || text.length > 28) continue;
      if (text === targetName || text === shortAlias) {
        const card = el2.closest('li, [role="option"], [data-destination], [class*="country"], [class*="destination"]') ?? el2.parentElement;
        if (card && !isInsideTornTools(card) && !card.hasAttribute(HIGHLIGHT_ATTR)) {
          card.style.outline = "1px solid rgba(74,222,128,0.55)";
          card.style.outlineOffset = "-1px";
          card.setAttribute(HIGHLIGHT_ATTR, "country");
        }
        const waitTxt = trip.waitMinutes && trip.waitMinutes > 0 ? ` \xB7 Wait ${formatDuration(trip.waitMinutes)}` : "";
        const badge = makeBadge(
          "country",
          `\u2605 +${formatMoney(trip.profitPerHour)}/hr${waitTxt}`,
          "rgba(20,83,45,0.92)",
          "#86efac"
        );
        el2.appendChild(badge);
        marked += 1;
      }
    }
  }
  __name(applyTravelAgencyBadges, "applyTravelAgencyBadges");
  function applyAbroadShopBadges(trip) {
    if (!trip) return;
    const buyMap = new Map(trip.items.map((i) => [i.itemId, i]));
    const sellMap = new Map((trip.currentCarryItems ?? []).filter((c) => c.sellableHere).map((c) => [c.itemId, c]));
    if (buyMap.size === 0 && sellMap.size === 0) return;
    const rows = document.querySelectorAll('li, tr, [class*="row"], [class*="item"]');
    const seen = /* @__PURE__ */ new Set();
    for (const row of rows) {
      if (isInsideTornTools(row)) continue;
      if (row.querySelectorAll('img[src*="/images/items/"]').length !== 1) continue;
      const itemId = extractItemIdFromImg(row);
      if (!itemId) continue;
      const buyItem = buyMap.get(itemId);
      const sellItem = sellMap.get(itemId);
      if (!buyItem && !sellItem) continue;
      const key = `${itemId}:${row.tagName}`;
      if (seen.has(key) || row.querySelector(`[${BADGE_ATTR}]`)) continue;
      seen.add(key);
      row.style.outline = buyItem ? "1px solid rgba(74,222,128,0.5)" : "1px solid rgba(251,191,36,0.55)";
      row.style.outlineOffset = "-1px";
      row.setAttribute(HIGHLIGHT_ATTR, buyItem ? "buy" : "sell");
      const anchor = row.querySelector('[class*="name"], [class*="title"], strong, b') ?? row;
      if (buyItem) {
        anchor.appendChild(
          makeBadge(
            "buy",
            `Buy ${buyItem.qty} \xB7 +${formatMoney(buyItem.profit)}`,
            "rgba(20,83,45,0.92)",
            "#86efac"
          )
        );
        const qtyInput = row.querySelector('input[type="text"], input[type="number"]');
        if (qtyInput && !qtyInput.disabled) {
          anchor.appendChild(
            makeFillButton(
              buyItem.qty,
              () => row.querySelector('input[type="text"], input[type="number"]')
            )
          );
        }
      } else if (sellItem) {
        anchor.appendChild(
          makeBadge(
            "sell",
            `Sell ${sellItem.qty} \xB7 ${formatMoney(sellItem.revenue)}`,
            "rgba(120,53,15,0.92)",
            "#fcd34d"
          )
        );
      }
    }
  }
  __name(applyAbroadShopBadges, "applyAbroadShopBadges");
  function applyOutboundShopBadges(outbound) {
    if (outbound.length === 0) return;
    const byId = new Map(outbound.map((o) => [o.itemId, o]));
    const rows = document.querySelectorAll('li, tr, [class*="row"], [class*="item"]');
    const seen = /* @__PURE__ */ new Set();
    for (const row of rows) {
      if (isInsideTornTools(row)) continue;
      if (row.querySelectorAll('img[src*="/images/items/"]').length !== 1) continue;
      const itemId = extractItemIdFromImg(row);
      if (!itemId || seen.has(itemId)) continue;
      const item = byId.get(itemId);
      if (!item) continue;
      seen.add(itemId);
      row.style.outline = "1px solid rgba(251,191,36,0.5)";
      row.style.outlineOffset = "-1px";
      row.setAttribute(HIGHLIGHT_ATTR, "outbound");
      const anchor = row.querySelector('[class*="name"], [class*="title"], strong, b') ?? row;
      anchor.appendChild(
        makeBadge(
          "outbound",
          `Out: ${item.qty}\xD7 \u2264 ${formatMoney(item.buyPrice)}`,
          "rgba(120,53,15,0.92)",
          "#fcd34d"
        )
      );
      const qtyInput = row.querySelector('input[type="text"], input[type="number"]');
      if (qtyInput && !qtyInput.disabled) {
        anchor.appendChild(
          makeFillButton(
            item.qty,
            () => row.querySelector('input[type="text"], input[type="number"]')
          )
        );
      }
    }
  }
  __name(applyOutboundShopBadges, "applyOutboundShopBadges");
  function syncPageBadges(plan, betaMode, enabled) {
    clearOldBadges();
    if (!enabled || !plan || plan.trips.length === 0) return;
    const url = window.location.href;
    const firstTrip = plan.trips[0];
    if (url.includes("sid=travel")) {
      if (firstTrip.currentPhase === "in_abroad") {
        applyAbroadShopBadges(firstTrip);
      } else if (!firstTrip.isCurrentTrip) {
        applyTravelAgencyBadges(firstTrip);
      }
    } else if (betaMode && (url.includes("shops.php") || url.includes("sid=ItemMarket"))) {
      const nextOutbound = plan.trips.find((t) => !t.isCurrentTrip && (t.outboundItems?.length ?? 0) > 0);
      if (nextOutbound?.outboundItems) {
        applyOutboundShopBadges(nextOutbound.outboundItems);
      }
    }
  }
  __name(syncPageBadges, "syncPageBadges");

  // src/index.ts
  var MARKET_FEED_URL = "https://torn-travel-free.vercel.app/api/market";
  var POLL_MS = 6e4;
  var MARKET_CACHE_MS = 6e4;
  function loadSettings() {
    const raw = storageGet("settings");
    if (!raw) return { settings: { ...DEFAULT_PLANNER_SETTINGS }, hasSaved: false };
    try {
      const parsed = JSON.parse(raw);
      return {
        settings: {
          ...DEFAULT_PLANNER_SETTINGS,
          ...parsed,
          cashOnHand: null,
          returnBefore: { ...DEFAULT_PLANNER_SETTINGS.returnBefore, ...parsed.returnBefore ?? {} },
          enabledCategories: { ...DEFAULT_PLANNER_SETTINGS.enabledCategories, ...parsed.enabledCategories ?? {} }
        },
        hasSaved: true
      };
    } catch {
      return { settings: { ...DEFAULT_PLANNER_SETTINGS }, hasSaved: false };
    }
  }
  __name(loadSettings, "loadSettings");
  function saveSettings(settings) {
    storageSet("settings", JSON.stringify({ ...settings, cashOnHand: null }));
  }
  __name(saveSettings, "saveSettings");
  function bootstrap() {
    const initial = loadSettings();
    let settings = initial.settings;
    const hasSavedSettings = initial.hasSaved;
    let profileAutoApplied = false;
    let betaMode = storageGet("beta") === "1";
    let badgesEnabled = storageGet("badges") !== "0";
    let marketFeed = null;
    let lastMarketFetchMs = 0;
    let user = null;
    let plan = null;
    let loading = false;
    let statusMessage = null;
    let errorMessage = null;
    let pollPaused = false;
    let rateLimitUntilMs = 0;
    let badgeTimer = null;
    const computeAndRender = /* @__PURE__ */ __name(() => {
      const { source } = getActiveApiKey();
      if (marketFeed && marketFeed.items.length > 0) {
        const effectiveSettings = {
          ...settings,
          cashOnHand: user?.moneyOnHand !== void 0 ? user.moneyOnHand : null
        };
        plan = generateTravelPlan(marketFeed.items, effectiveSettings, Date.now(), {
          currentTravel: user ? user.currentTravel : null,
          bctPrice: marketFeed.bctPrice ?? DEFAULT_BCT_PRICE,
          timing: user?.timing ?? null,
          ...betaMode && marketFeed.foreignCatalog ? {
            foreignCatalog: marketFeed.foreignCatalog,
            carriedBagItems: user?.bagItems
          } : {}
        });
      } else {
        plan = null;
      }
      const marketAgeMin = lastMarketFetchMs > 0 ? Math.max(0, Math.floor((Date.now() - lastMarketFetchMs) / 6e4)) : null;
      hud.render({
        plan,
        settings,
        user,
        keySource: source,
        betaMode,
        badgesEnabled,
        marketAgeMin,
        statusMessage,
        errorMessage,
        loading
      });
      syncPageBadges(plan, betaMode, badgesEnabled);
    }, "computeAndRender");
    const applyProfile = /* @__PURE__ */ __name((status) => {
      user = status;
      if (profileAutoApplied || hasSavedSettings) return;
      profileAutoApplied = true;
      const detectedCap = status.bagCapacityBase ?? status.capacityHint;
      let changed = false;
      if (detectedCap && settings.capacity === DEFAULT_PLANNER_SETTINGS.capacity) {
        settings = { ...settings, capacity: detectedCap };
        changed = true;
      }
      if (status.companySpecialHint && status.companySpecialHint !== "none") {
        settings = { ...settings, companySpecial: status.companySpecialHint };
        changed = true;
      }
      if (status.travelMethodHint) {
        settings = { ...settings, travelMethod: status.travelMethodHint };
        changed = true;
      }
      if (status.mailingBookHint !== void 0) {
        settings = { ...settings, mailingBook: status.mailingBookHint };
        changed = true;
      }
      if (status.freeBctHint) {
        settings = { ...settings, deductBctCost: false };
        changed = true;
      }
      if (changed) saveSettings(settings);
    }, "applyProfile");
    const refreshMarket = /* @__PURE__ */ __name(async (force = false) => {
      if (!force && marketFeed && Date.now() - lastMarketFetchMs < MARKET_CACHE_MS) return;
      try {
        const data = await httpGetJson(MARKET_FEED_URL);
        if (Array.isArray(data.items) && data.items.length > 0) {
          marketFeed = data;
          lastMarketFetchMs = Date.now();
          errorMessage = null;
        }
      } catch (err) {
        errorMessage = err instanceof Error ? `Market feed error: ${err.message}` : "Could not reach market feed.";
      }
    }, "refreshMarket");
    const refreshProfile = /* @__PURE__ */ __name(async (force = false) => {
      const { key } = getActiveApiKey();
      if (!key) {
        user = null;
        return;
      }
      if (pollPaused && !force) return;
      if (Date.now() < rateLimitUntilMs) return;
      try {
        const snap = await fetchTornUserSnapshot(key);
        pollPaused = false;
        errorMessage = null;
        applyProfile(snap.status);
      } catch (err) {
        if (err instanceof TornApiError) {
          if (err.fatalKey) {
            pollPaused = true;
            errorMessage = `${err.message} \u2014 polling stopped.`;
          } else if (err.rateLimited) {
            rateLimitUntilMs = Date.now() + 12e4;
            errorMessage = "Torn API rate limit reached \u2014 pausing 2m.";
          } else {
            errorMessage = err.message;
          }
        } else {
          errorMessage = err instanceof Error ? err.message : "Torn API error.";
        }
      }
    }, "refreshProfile");
    const refreshAll = /* @__PURE__ */ __name(async (force = false) => {
      loading = true;
      computeAndRender();
      await Promise.all([refreshMarket(force), refreshProfile(force)]);
      loading = false;
      computeAndRender();
    }, "refreshAll");
    const hud = new TornTravelHud({
      onUpdateSettings: /* @__PURE__ */ __name((patch) => {
        settings = { ...settings, ...patch };
        saveSettings(settings);
        computeAndRender();
      }, "onUpdateSettings"),
      onToggleBeta: /* @__PURE__ */ __name(() => {
        betaMode = !betaMode;
        storageSet("beta", betaMode ? "1" : "0");
        computeAndRender();
      }, "onToggleBeta"),
      onToggleBadges: /* @__PURE__ */ __name(() => {
        badgesEnabled = !badgesEnabled;
        storageSet("badges", badgesEnabled ? "1" : "0");
        computeAndRender();
      }, "onToggleBadges"),
      onSaveApiKey: /* @__PURE__ */ __name((rawKey) => {
        storageSet("apiKey", rawKey);
        pollPaused = false;
        rateLimitUntilMs = 0;
        profileAutoApplied = false;
        errorMessage = null;
        void refreshAll(true);
      }, "onSaveApiKey"),
      onRemoveApiKey: /* @__PURE__ */ __name(() => {
        storageRemove("apiKey");
        user = null;
        pollPaused = false;
        errorMessage = null;
        computeAndRender();
      }, "onRemoveApiKey"),
      onImportCode: /* @__PURE__ */ __name((code) => {
        try {
          const patch = decodeSettingsCode(code);
          settings = {
            ...settings,
            ...patch,
            returnBefore: patch.returnBefore ? { ...settings.returnBefore, ...patch.returnBefore } : settings.returnBefore,
            enabledCategories: patch.enabledCategories ? { ...settings.enabledCategories, ...patch.enabledCategories } : settings.enabledCategories
          };
          saveSettings(settings);
          computeAndRender();
          return null;
        } catch (err) {
          return err instanceof Error ? err.message : "Invalid code.";
        }
      }, "onImportCode"),
      onRefresh: /* @__PURE__ */ __name(() => {
        void refreshAll(true);
      }, "onRefresh")
    });
    void refreshAll(true);
    window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void refreshAll(false);
    }, POLL_MS);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && Date.now() - lastMarketFetchMs >= 3e4) {
        void refreshAll(false);
      }
    });
    const scheduleBadgeSync = /* @__PURE__ */ __name(() => {
      if (badgeTimer !== null) window.clearTimeout(badgeTimer);
      badgeTimer = window.setTimeout(() => {
        badgeTimer = null;
        syncPageBadges(plan, betaMode, badgesEnabled);
      }, 350);
    }, "scheduleBadgeSync");
    const observer = new MutationObserver((mutations) => {
      const external = mutations.some((m) => {
        const target = m.target;
        if (!target || typeof target.closest !== "function") return false;
        return !target.closest("#ttf-hud-host") && !target.hasAttribute("data-ttf-badge");
      });
      if (external) scheduleBadgeSync();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("hashchange", scheduleBadgeSync);
    window.addEventListener("popstate", scheduleBadgeSync);
  }
  __name(bootstrap, "bootstrap");
  bootstrap();
})();
