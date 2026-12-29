// ==UserScript==
// @name         torn.travel Free — Travel 2.0 Planner
// @namespace    https://torn-travel-free.vercel.app
// @version      3.0.0
// @description  Free, local-only Torn Travel 2.0 route planner (V3 Weibull/conformal predictions, 15s Landing Companion, BETA two-way trading, Torn Web + Torn PDA).
// @author       Lithium69
// @match        https://www.torn.com/page.php?sid=travel*
// @match        https://www.torn.com/shops.php*
// @match        https://www.torn.com/page.php?sid=ItemMarket*
// @match        https://www.torn.com/laptop.php*
// @updateURL    https://torn-travel-free.vercel.app/userscript/torn-travel-free.user.js
// @downloadURL  https://torn-travel-free.vercel.app/userscript/torn-travel-free.user.js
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
  var BCT_ITEM_ID = 396;
  var DEFAULT_BCT_PRICE = 618e4;
  var FLIGHT_TIME_VARIANCE = 0.03;
  var MAX_FOREIGN_SELL_PER_ITEM = 100;
  var MAX_CITY_SHOP_BUY_PER_DAY = 100;
  var NON_PACKABLE_ITEM_IDS = /* @__PURE__ */ new Set([419, 420, 421]);
  var STACKABLE_TEMP_WEAPON_IDS = /* @__PURE__ */ new Set([
    220,
    // Grenade
    221,
    // Stick Grenade
    222,
    // Flash Grenade
    226,
    // Smoke Grenade
    229,
    // Claymore Mine
    239,
    // Ninja Star
    242,
    // HEG
    246,
    // Fireworks
    256,
    // Tear Gas
    257
    // Throwing Knife
  ]);
  function isUniqueOutboundEquip(entry) {
    return entry.shop_name === "Arms Dealer" && !STACKABLE_TEMP_WEAPON_IDS.has(entry.item_id);
  }
  __name(isUniqueOutboundEquip, "isUniqueOutboundEquip");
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
    applyMarketTax: true,
    deductBctCost: false,
    priceSource: "auto",
    departureMode: "now",
    startTimeIso: null,
    endTimeIso: null,
    transferMinutes: 2,
    autoShiftHours: 12,
    preferredEndLocation: "abroad",
    respectAbroadStock: true,
    minStockProbability: 0.75,
    minStockOnLanding: 1e3,
    allowPausesForRestock: true,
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
    maxCarryFlightCash: null,
    outboundCityOnly: true,
    outboundIncludeWeapons: false,
    blacklistedItemIds: [],
    blacklistedOutboundItemIds: [],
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
    let profileImageUrl = null;
    if (typeof raw.profile_image === "string" && raw.profile_image.trim()) {
      try {
        const parsed = new URL(raw.profile_image.trim());
        if (parsed.protocol === "https:" && (parsed.hostname === "profileimages.torn.com" || parsed.hostname === "www.torn.com")) {
          profileImageUrl = parsed.toString();
        }
      } catch {
        profileImageUrl = null;
      }
    }
    return {
      tornId: Number(raw.player_id ?? raw.id ?? 0),
      name: String(raw.name ?? "Unknown"),
      level,
      profileImageUrl,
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

  // ../../packages/core/dist/prediction-v3.js
  var CATEGORY_WEIBULL_PRIOR = {
    plushie: { k: 2.6, lam: 17 },
    flower: { k: 2.2, lam: 54 },
    drug: { k: 1.8, lam: 135 },
    contraband: { k: 1.2, lam: 185 },
    other: { k: 1.6, lam: 68 }
  };
  var HIGH_MUG_COUNTRIES = /* @__PURE__ */ new Set(["sou", "uae", "cay", "chi"]);
  var MID_MUG_COUNTRIES = /* @__PURE__ */ new Set(["jap", "swi", "uni", "arg", "haw"]);
  function weibullSurvival(tMin, k, lam) {
    if (tMin <= 0)
      return 1;
    if (!Number.isFinite(k) || !Number.isFinite(lam) || k <= 0 || lam <= 0)
      return 0;
    return Math.exp(-Math.pow(tMin / lam, k));
  }
  __name(weibullSurvival, "weibullSurvival");
  function weibullConditionalProb(elapsedOosMin, windowDeltaMin, k, lam) {
    if (windowDeltaMin <= 0)
      return 0;
    const e = Math.max(0, elapsedOosMin);
    const sNow = weibullSurvival(e, k, lam);
    if (sNow <= 1e-6)
      return 1;
    const sFuture = weibullSurvival(e + windowDeltaMin, k, lam);
    return Math.max(0, Math.min(1, 1 - sFuture / sNow));
  }
  __name(weibullConditionalProb, "weibullConditionalProb");
  function resolveWeibullParams(item) {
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
  __name(resolveWeibullParams, "resolveWeibullParams");
  function getDowHourMultiplier(utcDow, utcHour, profile) {
    if (!profile)
      return 1;
    const d = (utcDow % 7 + 7) % 7;
    const h = (utcHour % 24 + 24) % 24;
    const v = profile[d]?.[h];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0.5 && v <= 2.2)
      return v;
    return 1;
  }
  __name(getDowHourMultiplier, "getDowHourMultiplier");
  function getClampedEwmaRatio(item) {
    const r = Number(item.ewma_drain_ratio);
    if (!Number.isFinite(r) || r <= 0)
      return 1;
    return Math.max(0.6, Math.min(2.2, r));
  }
  __name(getClampedEwmaRatio, "getClampedEwmaRatio");
  function computeLiquidityTier(item) {
    if (item.city_shop_price !== null && item.city_shop_price !== void 0 && item.city_shop_price > 0 || item.flightclub_price !== null && item.flightclub_price !== void 0 && item.flightclub_price > 0 || item.item_id === 206 || // Xanax
    item.item_id === BCT_ITEM_ID) {
      return "instant";
    }
    const bz = Math.max(0, Number(item.total_bazaars ?? 0));
    if (item.category === "plushie" || item.category === "flower" || bz >= 15)
      return "fast";
    if (bz >= 4 || item.category === "drug")
      return "moderate";
    return "illiquid";
  }
  __name(computeLiquidityTier, "computeLiquidityTier");
  function computeHonestStockDot(probability, worstCaseStock, nominalStock, isLiveSnapshot = false) {
    if (isLiveSnapshot) {
      if ((nominalStock ?? 0) <= 0)
        return "red";
      if ((nominalStock ?? 0) <= 50)
        return "amber";
      return "green";
    }
    if ((nominalStock ?? 0) <= 0)
      return "red";
    const p = typeof probability === "number" && Number.isFinite(probability) ? probability : 0;
    if (p < 0.75)
      return "red";
    if (p < 0.85 || worstCaseStock !== null && worstCaseStock !== void 0 && worstCaseStock <= 0) {
      return "amber";
    }
    return "green";
  }
  __name(computeHonestStockDot, "computeHonestStockDot");
  function computeMugRiskAdvisory(carryFlightCash, countryCode) {
    const cash = Math.max(0, Number(carryFlightCash) || 0);
    if (cash <= 0)
      return { level: "safe", note: "Mug-safe ($0 carried)" };
    if (cash < 25e4)
      return { level: "low", note: null };
    if (!countryCode)
      return { level: "low", note: null };
    const isHigh = HIGH_MUG_COUNTRIES.has(countryCode);
    const isMid = MID_MUG_COUNTRIES.has(countryCode);
    if (cash >= 5e6 && isHigh) {
      return {
        level: "high",
        note: "High mug risk \u2014 buy within 15s grace period, use Cayman/faction vault, or Fly $0 via BETA outbound."
      };
    }
    if (cash >= 1e6 && (isHigh || isMid)) {
      return {
        level: "elevated",
        note: "Carrying >$1M abroad \u2014 keep wallet tight and buy fast inside the 15s landing protection window."
      };
    }
    return { level: "low", note: null };
  }
  __name(computeMugRiskAdvisory, "computeMugRiskAdvisory");
  function getActiveTornEventNotice(nowMs = Date.now()) {
    const d = new Date(nowMs);
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    if (month === 5 && (day === 17 || day === 18 || day === 19)) {
      return {
        name: "Museum Day",
        drainImpact: "high",
        note: "Plushie & flower drain and prices spike heavily around May 18 \u2014 verify live stock before flying."
      };
    }
    if (month === 2 && day >= 13 && day <= 15) {
      return {
        name: "Valentine's Day",
        drainImpact: "moderate",
        note: "Increased candy/flower demand \u2014 double-check restock timing."
      };
    }
    if (month === 10 && day >= 25 || month === 11 && day === 1) {
      return {
        name: "Halloweek",
        drainImpact: "high",
        note: "Elevated global activity and drug/med drain during Halloweek."
      };
    }
    if (month === 12 && day >= 19 && day <= 31) {
      return {
        name: "Christmas Town",
        drainImpact: "moderate",
        note: "Seasonal activity skews typical overseas restock drain rates."
      };
    }
    return null;
  }
  __name(getActiveTornEventNotice, "getActiveTornEventNotice");

  // ../../packages/core/dist/two-way.js
  function expandProfitableUnitPrices(listings, sellPrice, cap) {
    const valid = listings.filter((l) => Number.isFinite(l.price) && l.price > 0 && Number.isFinite(l.amount) && l.amount > 0 && l.price < sellPrice).sort((a, b) => a.price - b.price);
    const out = [];
    for (const l of valid) {
      const count = Math.min(Math.floor(l.amount), cap - out.length);
      const p = Math.round(l.price);
      for (let i = 0; i < count; i++)
        out.push(p);
      if (out.length >= cap)
        break;
    }
    return out;
  }
  __name(expandProfitableUnitPrices, "expandProfitableUnitPrices");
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
  function solveOutboundBag(candidates, baseCapacity, companySpecial, cashBudget, respectCityBuyCap, cityBuyRemaining = MAX_CITY_SHOP_BUY_PER_DAY) {
    const profitable = candidates.filter((c) => c.unitProfit > 0 && c.maxQty > 0).sort((a, b) => b.unitProfit - a.unitProfit);
    if (profitable.length === 0)
      return [];
    const bonusCat = companySpecial === "flowers" ? "flower" : companySpecial === "plushies" ? "plushie" : null;
    const fill = /* @__PURE__ */ __name((order, anchor) => {
      let generalLeft = Math.max(1, Math.floor(baseCapacity));
      let bonusLeft = bonusCat ? 5 : 0;
      let cashLeft = cashBudget === null ? Infinity : Math.max(0, cashBudget);
      let cityBuyLeft = respectCityBuyCap ? Math.max(0, cityBuyRemaining) : Infinity;
      const alloc = /* @__PURE__ */ new Map();
      const take = /* @__PURE__ */ __name((c, desired) => {
        if (desired <= 0)
          return;
        const isBonus = bonusCat !== null && c.entry.category === bonusCat;
        const maxSlots = isBonus ? bonusLeft + generalLeft : generalLeft;
        const maxCity = c.buySource === "city_buy" ? cityBuyLeft : Infinity;
        const limitQty = Math.min(desired, maxSlots, c.maxQty, maxCity);
        if (limitQty <= 0)
          return;
        let qty = 0;
        let spent = 0;
        if (c.unitPrices && c.unitPrices.length > 0) {
          const already = alloc.get(c.entry.item_id) ?? 0;
          for (let i = already; i < c.unitPrices.length && qty < limitQty; i++) {
            const p = c.unitPrices[i];
            if (Number.isFinite(cashLeft) && spent + p > cashLeft)
              break;
            spent += p;
            qty += 1;
          }
        } else {
          const maxAff = c.buyPrice > 0 && Number.isFinite(cashLeft) ? Math.floor(cashLeft / c.buyPrice) : limitQty;
          qty = Math.min(limitQty, maxAff);
          spent = qty * c.buyPrice;
        }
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
          cashLeft -= spent;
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
        const pickedPrices = c.unitPrices ? c.unitPrices.slice(0, qty) : void 0;
        const totalCost = pickedPrices ? pickedPrices.reduce((s, p) => s + p, 0) : qty * c.buyPrice;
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
          ...c.isUniqueEquip ? { isUniqueEquip: true } : {},
          ...c.listingVerified !== void 0 ? { listingVerified: c.listingVerified } : {},
          ...c.cityStockVerified !== void 0 ? { cityStockVerified: c.cityStockVerified } : {},
          ...c.cityInStock !== void 0 ? { cityInStock: c.cityInStock } : {},
          ...pickedPrices ? { unitPrices: pickedPrices } : {}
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
    const blacklisted = new Set(settings.blacklistedOutboundItemIds ?? []);
    const disabledIds = new Set(settings.disabledItemIds);
    const includeWeapons = settings.outboundIncludeWeapons ?? false;
    const map = /* @__PURE__ */ new Map();
    for (const f of foreignCatalog) {
      if (NON_PACKABLE_ITEM_IDS.has(f.item_id))
        continue;
      if (blacklisted.has(f.item_id) || disabledIds.has(f.item_id))
        continue;
      if (!includeWeapons && f.shop_name === "Arms Dealer")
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
  function solveCountryOutbound(rawOut, settings, outboundBuySource, cashBudget, respectCityBuyCap, cityBuyRemaining = MAX_CITY_SHOP_BUY_PER_DAY, marketListingsByItem, cityShopLiveStock) {
    const cityOnly = settings.outboundCityOnly ?? true;
    const effectiveSource = cityOnly ? "city_buy" : outboundBuySource;
    if (cityOnly && !cityShopLiveStock) {
      const hasStaticCity = rawOut.some((e) => typeof e.city_buy_price === "number" && e.city_buy_price > 0);
      if (!hasStaticCity) {
        return {
          items: [],
          totalQty: 0,
          totalCost: 0,
          totalRevenue: 0,
          profit: 0,
          cityQtyUsed: 0,
          noOutboundReason: "Connect an API key (Public) to check live City Shop stock"
        };
      }
    }
    const candidates = [];
    for (const entry of rawOut) {
      const hasLiveBm = entry.is_black_market && typeof entry.live_cost === "number" && entry.live_cost > 0;
      const sellPrice = hasLiveBm ? Math.round(entry.live_cost) : Math.round(entry.static_sell_price);
      if (sellPrice <= 0)
        continue;
      const isUnique = isUniqueOutboundEquip(entry);
      const liveCity = cityShopLiveStock ? cityShopLiveStock[entry.item_id] : void 0;
      const cityPrice = cityShopLiveStock !== void 0 ? liveCity && liveCity.inStock > 0 && liveCity.price > 0 ? Math.round(liveCity.price) : null : typeof entry.city_buy_price === "number" && entry.city_buy_price > 0 ? Math.round(entry.city_buy_price) : null;
      const cityMaxQty = cityShopLiveStock !== void 0 ? liveCity && liveCity.inStock > 0 ? Math.min(liveCity.inStock, MAX_FOREIGN_SELL_PER_ITEM) : 0 : MAX_FOREIGN_SELL_PER_ITEM;
      const cityCapLimit = respectCityBuyCap ? Math.max(0, Math.min(cityBuyRemaining, MAX_CITY_SHOP_BUY_PER_DAY)) : MAX_FOREIGN_SELL_PER_ITEM;
      const effectiveCityQty = Math.min(cityMaxQty, cityCapLimit);
      const cityIsProfitable = cityPrice !== null && cityPrice < sellPrice && effectiveCityQty > 0;
      if (effectiveSource === "city_buy") {
        if (!cityIsProfitable || cityPrice === null)
          continue;
        candidates.push({
          entry,
          buySource: "city_buy",
          buyPrice: cityPrice,
          sellPrice,
          priceIsLive: hasLiveBm,
          unitProfit: sellPrice - cityPrice,
          maxQty: effectiveCityQty,
          isUniqueEquip: isUnique,
          cityStockVerified: cityShopLiveStock !== void 0,
          ...liveCity ? { cityInStock: liveCity.inStock } : {}
        });
        continue;
      }
      const liveListings = marketListingsByItem?.[entry.item_id];
      if (liveListings !== void 0 && (effectiveSource === "best_bulk" || effectiveSource === "market_price" || effectiveSource === "lowest_price")) {
        const unitPrices = expandProfitableUnitPrices(liveListings, sellPrice, MAX_FOREIGN_SELL_PER_ITEM);
        const bestLivePrice = unitPrices[0];
        if (unitPrices.length > 0 && (!cityIsProfitable || bestLivePrice <= cityPrice)) {
          candidates.push({
            entry,
            buySource: "market_price",
            buyPrice: bestLivePrice,
            sellPrice,
            priceIsLive: hasLiveBm,
            unitProfit: sellPrice - bestLivePrice,
            maxQty: unitPrices.length,
            isUniqueEquip: isUnique,
            listingVerified: true,
            unitPrices
          });
          continue;
        }
        if (effectiveSource === "best_bulk" && cityIsProfitable && cityPrice !== null) {
          candidates.push({
            entry,
            buySource: "city_buy",
            buyPrice: cityPrice,
            sellPrice,
            priceIsLive: hasLiveBm,
            unitProfit: sellPrice - cityPrice,
            maxQty: effectiveCityQty,
            isUniqueEquip: isUnique,
            cityStockVerified: cityShopLiveStock !== void 0,
            ...liveCity ? { cityInStock: liveCity.inStock } : {}
          });
          continue;
        }
        continue;
      }
      const resolvedEntry = cityShopLiveStock !== void 0 ? { ...entry, city_buy_price: cityPrice } : entry;
      const buy = resolveDomesticBuy(resolvedEntry, effectiveSource, respectCityBuyCap);
      if (!buy)
        continue;
      const unitProfit = sellPrice - buy.buyPrice;
      if (unitProfit <= 0)
        continue;
      if (buy.buySource === "city_buy") {
        if (effectiveCityQty <= 0)
          continue;
        candidates.push({
          entry,
          buySource: "city_buy",
          buyPrice: buy.buyPrice,
          sellPrice,
          priceIsLive: hasLiveBm,
          unitProfit,
          maxQty: effectiveCityQty,
          isUniqueEquip: isUnique,
          cityStockVerified: cityShopLiveStock !== void 0,
          ...liveCity ? { cityInStock: liveCity.inStock } : {}
        });
        continue;
      }
      const isMarketSource = buy.buySource === "market_price" || buy.buySource === "lowest_price";
      const safeCap = isMarketSource ? 1 : isUnique ? 1 : MAX_FOREIGN_SELL_PER_ITEM;
      const maxQty = Math.min(MAX_FOREIGN_SELL_PER_ITEM, buy.capQty, safeCap);
      if (maxQty <= 0)
        continue;
      candidates.push({
        entry,
        buySource: buy.buySource,
        buyPrice: buy.buyPrice,
        sellPrice,
        priceIsLive: hasLiveBm,
        unitProfit,
        maxQty,
        isUniqueEquip: isUnique,
        ...isMarketSource || isUnique ? { listingVerified: false } : {}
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
        noOutboundReason: cityOnly && cityShopLiveStock ? "No profitable City Shop items in stock right now" : "Fly empty \u2014 no profitable outbound sales"
      };
    }
    const items = solveOutboundBag(candidates, settings.capacity, settings.companySpecial, cashBudget !== null ? Math.max(0, cashBudget) : null, respectCityBuyCap, cityBuyRemaining);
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
  var DEFAULT_GLOBAL_HOUR_PROFILE = [
    1.37,
    0.86,
    0.92,
    0.97,
    1.04,
    0.81,
    0.82,
    0.83,
    0.87,
    0.95,
    1.02,
    1.1,
    1.02,
    1.02,
    1.09,
    1.09,
    1.07,
    1.11,
    1.03,
    1.22,
    1,
    0.94,
    0.94,
    1.01
  ];
  var DEFAULT_RUSH_FACTORS = [1.12, 0.99, 0.97, 0.94, 0.98];
  var CATEGORY_OOS_PRIOR_MIN = {
    plushie: 15,
    flower: 48,
    drug: 120,
    contraband: 168,
    other: 60
  };
  function getHourMultiplier(utcHour, countryCode, profile) {
    const h = (utcHour % 24 + 24) % 24;
    const fromCountry = profile?.byCountry?.[countryCode]?.[h];
    if (typeof fromCountry === "number" && Number.isFinite(fromCountry) && fromCountry > 0)
      return fromCountry;
    const fromGlobal = profile?.global?.[h];
    if (typeof fromGlobal === "number" && Number.isFinite(fromGlobal) && fromGlobal > 0)
      return fromGlobal;
    return DEFAULT_GLOBAL_HOUR_PROFILE[h] ?? 1;
  }
  __name(getHourMultiplier, "getHourMultiplier");
  function integrateDiurnalDrain(baseDrainPerMin, startMs, endMs, countryCode, profile, cycleStartMs, estPeakQty, applyDiurnal, dowProfile) {
    if (baseDrainPerMin <= 0 || endMs <= startMs)
      return 0;
    if (!applyDiurnal)
      return baseDrainPerMin * ((endMs - startMs) / 6e4);
    const stepMs = 5 * 6e4;
    const estDurMs = estPeakQty > 0 ? estPeakQty / baseDrainPerMin * 6e4 : 60 * 6e4;
    let total = 0;
    for (let t = startMs; t < endMs; t += stepMs) {
      const dtMin = (Math.min(endMs, t + stepMs) - t) / 6e4;
      const mid = t + dtMin * 3e4;
      const d = new Date(mid);
      const hMult = dowProfile ? getDowHourMultiplier(d.getUTCDay(), d.getUTCHours(), dowProfile) : getHourMultiplier(d.getUTCHours(), countryCode, profile);
      let rMult = 1;
      if (cycleStartMs !== null && estDurMs > 0 && mid >= cycleStartMs) {
        const frac = Math.min(0.999, Math.max(0, (mid - cycleStartMs) / estDurMs));
        rMult = DEFAULT_RUSH_FACTORS[Math.min(4, Math.floor(frac * 5))] ?? 1;
      }
      total += baseDrainPerMin * hMult * rMult * dtMin;
    }
    return total;
  }
  __name(integrateDiurnalDrain, "integrateDiurnalDrain");
  function getSawtoothParams(item, nowMs) {
    const intervalMin = item.avg_restock_interval_min && item.avg_restock_interval_min >= 10 ? item.avg_restock_interval_min : null;
    const peakQty = Math.max(0, Math.round(item.peak_p90_qty || item.avg_restock_qty || item.last_restock_qty || item.stock || 0));
    const rawDrain = Math.max(0, Number(item.avg_drain_per_min) || 0);
    const durDrain = item.avg_stock_duration_min && item.avg_stock_duration_min > 0 && peakQty > 0 ? peakQty / item.avg_stock_duration_min : 0;
    const baseDrainPerMin = rawDrain > 0 ? rawDrain : durDrain;
    const drainPerMin = baseDrainPerMin * getClampedEwmaRatio(item);
    const wb = resolveWeibullParams(item);
    const hasOosModel = typeof item.oos_cooldown_p50_min === "number" && item.oos_cooldown_p50_min >= 7;
    const oosP50 = hasOosModel ? item.oos_cooldown_p50_min : CATEGORY_OOS_PRIOR_MIN[item.category];
    const oosSpread = typeof item.oos_cooldown_mad_min === "number" && item.oos_cooldown_mad_min > 0 ? item.oos_cooldown_mad_min * 1.4826 : Math.max(2, oosP50 * 0.18);
    const baseP20 = typeof item.oos_cooldown_p20_min === "number" && item.oos_cooldown_p20_min >= 5 ? item.oos_cooldown_p20_min : Math.max(5, oosP50 - oosSpread);
    const baseP80 = typeof item.oos_cooldown_p80_min === "number" && item.oos_cooldown_p80_min >= oosP50 ? item.oos_cooldown_p80_min : oosP50 + oosSpread;
    const hasConformal = (item.oos_samples ?? 0) >= 3 && typeof item.conformal_q_low_min === "number" && Number.isFinite(item.conformal_q_low_min) && typeof item.conformal_q_high_min === "number" && Number.isFinite(item.conformal_q_high_min);
    const conformalLowMin = hasConformal ? Math.max(5, Math.round(oosP50 + item.conformal_q_low_min)) : null;
    const conformalHighMin = hasConformal ? Math.max(Math.round(oosP50), Math.round(oosP50 + item.conformal_q_high_min)) : null;
    const oosP20 = conformalLowMin !== null ? Math.min(baseP20, conformalLowMin) : baseP20;
    const oosP80 = conformalHighMin !== null ? Math.max(baseP80, conformalHighMin) : baseP80;
    const lastSelloutMs = item.last_sellout_at ? Date.parse(item.last_sellout_at) : NaN;
    const prombotIso = item.next_restock_at;
    const prombotMs = prombotIso ? Date.parse(prombotIso) : NaN;
    const explicitPredMs = item.predicted_next_restock_at ? Date.parse(item.predicted_next_restock_at) : NaN;
    const lastRestockMs = item.last_restock_at ? Date.parse(item.last_restock_at) : NaN;
    const blendW = Math.min(0.6, Math.max(0, Number(item.prombot_blend_weight) || 0));
    let nextRestockMs = NaN;
    let predictionModel = "legacy_interval";
    let hazardProb = null;
    if (item.stock <= 0 && Number.isFinite(lastSelloutMs) && lastSelloutMs > 0) {
      const elapsedOosMin = Math.max(0, (nowMs - lastSelloutMs) / 6e4);
      hazardProb = Math.round(weibullConditionalProb(elapsedOosMin, 15, wb.k, wb.lam) * 100) / 100;
      if (hasOosModel) {
        if (elapsedOosMin > oosP50) {
          const sNow = weibullSurvival(elapsedOosMin, wb.k, wb.lam);
          const remMedian = sNow > 1e-4 ? Math.max(1, wb.lam * Math.pow(-Math.log(sNow * 0.5), 1 / wb.k) - elapsedOosMin) : 2;
          const cappedRem = Math.min(remMedian, Math.max(2, oosP50 * 0.5));
          nextRestockMs = nowMs + cappedRem * 6e4;
        } else {
          nextRestockMs = lastSelloutMs + oosP50 * 6e4;
        }
        predictionModel = "semi_markov_oos";
        if (blendW > 0 && Number.isFinite(prombotMs) && prombotMs > nowMs) {
          nextRestockMs = nextRestockMs * (1 - blendW) + prombotMs * blendW;
          predictionModel = "ensemble_prombot";
        }
      }
    } else if (Number.isFinite(explicitPredMs) && explicitPredMs > nowMs) {
      nextRestockMs = explicitPredMs;
      predictionModel = hasOosModel ? "semi_markov_oos" : "legacy_interval";
    } else if (Number.isFinite(prombotMs) && prombotMs > nowMs) {
      nextRestockMs = prombotMs;
      predictionModel = "ensemble_prombot";
    }
    if (!Number.isFinite(nextRestockMs) || nextRestockMs <= nowMs) {
      const cycleMin = hasOosModel && drainPerMin > 0 && peakQty > 0 ? peakQty / drainPerMin + oosP50 : intervalMin;
      const anchor = Number.isFinite(lastRestockMs) && lastRestockMs > 0 ? lastRestockMs : Number.isFinite(explicitPredMs) && explicitPredMs > 0 ? explicitPredMs : Number.isFinite(lastSelloutMs) && lastSelloutMs > 0 ? lastSelloutMs + oosP50 * 6e4 : NaN;
      if (cycleMin && cycleMin >= 10 && Number.isFinite(anchor) && anchor > 0) {
        const cycleMs = cycleMin * 6e4;
        const steps = Math.max(1, Math.ceil((nowMs - anchor) / cycleMs));
        nextRestockMs = anchor + steps * cycleMs;
        predictionModel = hasOosModel ? "semi_markov_oos" : "legacy_interval";
      } else {
        nextRestockMs = NaN;
      }
    }
    const effectiveIntervalMin = intervalMin ?? (hasOosModel && drainPerMin > 0 && peakQty > 0 ? Math.round(peakQty / drainPerMin + oosP50) : null);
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
      predictionModel
    };
  }
  __name(getSawtoothParams, "getSawtoothParams");
  var FLIGHT_QUADRATURE = [
    { frac: -1, weight: 0.1 },
    { frac: -0.5, weight: 0.2 },
    { frac: 0, weight: 0.4 },
    { frac: 0.5, weight: 0.2 },
    { frac: 1, weight: 0.1 }
  ];
  function predictStockDistributionAtTime(item, targetTimeMs, oneWayMinutes, nowMs, neededQty = 1, demandProfile, demandDowHourProfile) {
    const p = getSawtoothParams(item, nowMs);
    const estPeak = p.peakQty > 0 ? p.peakQty : Math.max(10, Math.round(item.stock || 150));
    const useDiurnal = Boolean(demandDowHourProfile || demandProfile);
    const maxFlightShiftMs = Math.ceil(Math.max(1, oneWayMinutes) * FLIGHT_TIME_VARIANCE) * 6e4;
    const oosReady = p.hasOosModel;
    const evalSingle = /* @__PURE__ */ __name((landMs, drainScale, oosShiftMin) => {
      const t = Math.max(nowMs, landMs);
      const shiftedNextMs = Number.isFinite(p.nextRestockMs) ? p.nextRestockMs + oosShiftMin * 6e4 : NaN;
      const drainRate = p.drainPerMin * drainScale;
      const hasRestock = Number.isFinite(shiftedNextMs) && shiftedNextMs <= t;
      if (!hasRestock) {
        const drained2 = integrateDiurnalDrain(drainRate, nowMs, t, item.country_code, demandProfile, Number.isFinite(p.lastRestockMs) ? p.lastRestockMs : null, estPeak, useDiurnal, demandDowHourProfile);
        return Math.max(0, Math.floor(item.stock - drained2));
      }
      let cycleStartMs = shiftedNextMs;
      if (p.intervalMin !== null && p.intervalMin >= 10) {
        const intervalMs = p.intervalMin * 6e4;
        const jumps = Math.floor((t - cycleStartMs) / intervalMs);
        if (jumps > 0)
          cycleStartMs += jumps * intervalMs;
      }
      const drained = integrateDiurnalDrain(drainRate, cycleStartMs, t, item.country_code, demandProfile, cycleStartMs, estPeak, useDiurnal, demandDowHourProfile);
      return Math.max(0, Math.floor(estPeak - drained));
    }, "evalSingle");
    const nominalStock = evalSingle(targetTimeMs, 1, 0);
    const worstCaseStock = evalSingle(targetTimeMs + maxFlightShiftMs, 1.15, oosReady ? p.oosP80 - p.oosP50 : 0);
    const scenarios = [
      { drainScale: 0.85, oosShiftMin: oosReady ? p.oosP20 - p.oosP50 : 0, weight: 0.25 },
      { drainScale: 1, oosShiftMin: 0, weight: 0.5 },
      { drainScale: 1.2, oosShiftMin: oosReady ? p.oosP80 - p.oosP50 : 0, weight: 0.25 }
    ];
    let prob = 0;
    for (const fq of FLIGHT_QUADRATURE) {
      const lMs = targetTimeMs + fq.frac * maxFlightShiftMs;
      for (const sc of scenarios) {
        const qty = evalSingle(lMs, sc.drainScale, sc.oosShiftMin);
        if (qty >= neededQty)
          prob += fq.weight * sc.weight;
        else if (qty > 0 && neededQty > 1)
          prob += fq.weight * sc.weight * (qty / neededQty) * 0.5;
      }
    }
    const probability = Math.round(Math.max(0, Math.min(1, prob)) * 100) / 100;
    const status = nominalStock <= 0 ? "out_of_stock" : Number.isFinite(p.nextRestockMs) && p.nextRestockMs <= targetTimeMs ? nominalStock <= 50 ? "low_stock" : "predicted_restock" : nominalStock <= 50 ? "low_stock" : "in_stock";
    const model = Number.isFinite(p.nextRestockMs) && (item.stock <= 0 || p.nextRestockMs <= targetTimeMs) ? p.predictionModel : "semi_markov_drain";
    return {
      stock: nominalStock,
      worstCaseStock,
      probability,
      status,
      note: nominalStock <= 0 ? item.stock <= 0 && item.is_contraband ? "Out of stock (rare)" : "Likely empty on arrival" : `${Math.round(probability * 100)}% chance (~${nominalStock})`,
      predictionModel: model,
      oosP20Min: oosReady ? p.oosP20 : null,
      oosP50Min: oosReady ? p.oosP50 : null,
      oosP80Min: oosReady ? p.oosP80 : null,
      conformalLowMin: p.conformalLowMin,
      conformalHighMin: p.conformalHighMin,
      hazardProb: p.hazardProb,
      peakQty: estPeak,
      nextRestockMs: p.nextRestockMs
    };
  }
  __name(predictStockDistributionAtTime, "predictStockDistributionAtTime");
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
    const cashLimit = settings.maxCashPerTrip;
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
  function makeBagCandidates(group, respectStock, landMs, nowMs, consumed, isLiveSnapshot = false, minStockProbability = 0.75, demandProfile, minStockOnLanding = 0, distCache, demandDowHourProfile) {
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
      const targetQty = Math.max(1, e.item.stock > 0 ? Math.min(e.effectiveCapacity, e.item.stock) : e.effectiveCapacity);
      const cacheKey = distCache ? `${e.key}:${landMs}:${targetQty}` : "";
      let dist = distCache?.get(cacheKey);
      if (!dist) {
        dist = predictStockDistributionAtTime(e.item, landMs, e.oneWayMinutes, nowMs, targetQty, demandProfile, demandDowHourProfile);
        if (distCache)
          distCache.set(cacheKey, dist);
      }
      if (dist.worstCaseStock <= 0 && dist.probability < minStockProbability) {
        return {
          evalItem: e,
          availableStock: 0,
          stockNote: `Risk: ${Math.round(dist.probability * 100)}% stock chance (below ${Math.round(minStockProbability * 100)}% threshold)`
        };
      }
      if (dist.probability < minStockProbability) {
        return {
          evalItem: e,
          availableStock: 0,
          stockNote: `Risk: ${Math.round(dist.probability * 100)}% stock chance (below ${Math.round(minStockProbability * 100)}% threshold)`
        };
      }
      const predictedRemaining = Math.max(0, dist.stock - used);
      if (minStockOnLanding > 0 && predictedRemaining < minStockOnLanding) {
        return {
          evalItem: e,
          availableStock: 0,
          stockNote: `Predicted ~${predictedRemaining.toLocaleString()} < min ${minStockOnLanding.toLocaleString()}`
        };
      }
      const safeStock = Math.min(dist.stock, dist.worstCaseStock > 0 ? dist.worstCaseStock : dist.stock);
      return {
        evalItem: e,
        availableStock: Math.max(0, safeStock - used),
        stockNote: dist.note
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
    const buyHereCash = outboundCost + params.bctCost;
    const carryFlightCash = Math.max(0, params.bag.totalCost - outboundRevenue);
    const cashNeeded = out ? buyHereCash + carryFlightCash : params.bag.totalCost + params.bctCost;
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
        inboundCost: params.bag.totalCost,
        inboundProfit: params.bag.grossProfit,
        buyHereCash,
        carryFlightCash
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
      return solveCountryOutbound(outboundByCountry.get(cc) ?? [], settings, outboundBuySource, cashBudget !== null ? Math.max(0, cashBudget - tripBct) : null, respectCityBuyCap, cityLeft, options.marketListingsByItem, options.cityShopLiveStock);
    }, "solveOutboundIfEnabled");
    const minNullable = /* @__PURE__ */ __name((a, b) => a === null ? b : b === null ? a : Math.min(a, b), "minNullable");
    const flyCashCap = settings.maxCarryFlightCash ?? null;
    const cashAfterOutbound = /* @__PURE__ */ __name((cashBudget, tripBct, outbound) => {
      const remTotal = cashBudget === null ? null : Math.max(0, cashBudget - tripBct - (outbound?.totalCost ?? 0));
      const maxCarryWallet = minNullable(remTotal, flyCashCap);
      if (maxCarryWallet === null)
        return null;
      return maxCarryWallet + (outbound?.totalRevenue ?? 0);
    }, "cashAfterOutbound");
    const regularCashLimit = twoWayEnabled ? settings.maxCashPerTrip : minNullable(settings.maxCashPerTrip, flyCashCap);
    const currentTripCashLimit = minNullable(settings.cashOnHand ?? settings.maxCashPerTrip, flyCashCap);
    const minStockOnLanding = Math.max(0, Math.floor(settings.minStockOnLanding ?? 0));
    const minProb = 0.75;
    const demandProfile = options.demandHourProfile ?? null;
    const demandDowProfile = options.demandDowHourProfile ?? null;
    const distCache = /* @__PURE__ */ new Map();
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
        const cands = makeBagCandidates(rawGroup, settings.respectAbroadStock, landMs, nowMs, void 0, isNearLanding, minProb, demandProfile, minStockOnLanding, distCache, demandDowProfile);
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
          plannedCurrent.buyHereCash = 0;
          plannedCurrent.carryFlightCash = Math.max(0, bag.totalCost - currentCarryRevenue);
          plannedCurrent.inboundCost = bag.totalCost;
          plannedCurrent.totalCashNeeded = plannedCurrent.carryFlightCash;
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
        const rehabCash = regularCashLimit;
        const rehabOutbound = solveOutboundIfEnabled("swi", rehabCash, bctPrice, initialCityBuyLeft);
        if (rehabOutbound)
          initialCityBuyLeft = Math.max(0, initialCityBuyLeft - rehabOutbound.cityQtyUsed);
        const bag = solveCountryBag(makeBagCandidates(rawGroup, settings.respectAbroadStock, landMs, nowMs, initialConsumed, false, minProb, demandProfile, minStockOnLanding, distCache, demandDowProfile), futureBagSettings, cashAfterOutbound(rehabCash, bctPrice, rehabOutbound));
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
        const getRestockWaitCandidates = /* @__PURE__ */ __name((group, currentMs, oneWay, timeLeft, maxWaitOverride) => {
          if (!allowPauses)
            return [];
          const maxWait = maxWaitOverride !== void 0 ? Math.min(maxPauseMin, maxWaitOverride) : Math.min(maxPauseMin, timeLeft - oneWay);
          if (maxWait < 1)
            return [];
          const earlyBufMin = Math.ceil(oneWay * FLIGHT_TIME_VARIANCE);
          const earliestOneWay = Math.max(1, oneWay - earlyBufMin);
          const waits = /* @__PURE__ */ new Set();
          for (const e of group) {
            if (e.unitProfit <= 0)
              continue;
            const sp = getSawtoothParams(e.item, nowMs);
            if (!Number.isFinite(sp.nextRestockMs))
              continue;
            const p80ExtraMs = sp.hasOosModel && sp.oosP80 > sp.oosP50 ? (sp.oosP80 - sp.oosP50) * 6e4 : 0;
            const intervalMs = sp.intervalMin ? sp.intervalMin * 6e4 : 0;
            let rMs = sp.nextRestockMs;
            const minLandMs = currentMs + (earliestOneWay + 1) * 6e4;
            if (rMs < minLandMs && intervalMs > 0) {
              const jumps = Math.ceil((minLandMs - rMs) / intervalMs);
              rMs += jumps * intervalMs;
            }
            for (let k = 0; k < 2; k++) {
              const wP50 = Math.ceil((rMs - earliestOneWay * 6e4 - currentMs) / 6e4);
              if (wP50 >= 1 && wP50 <= maxWait)
                waits.add(wP50);
              if (p80ExtraMs > 0) {
                const wP80 = Math.ceil((rMs + p80ExtraMs - earliestOneWay * 6e4 - currentMs) / 6e4);
                if (wP80 >= 1 && wP80 <= maxWait)
                  waits.add(wP80);
              }
              if (intervalMs <= 0)
                break;
              rMs += intervalMs;
            }
          }
          return [...waits].sort((a, b) => a - b).slice(0, 4);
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
                const bag = solveCountryBag(makeBagCandidates(group, true, landMs, nowMs, node.consumed, false, minProb, demandProfile, minStockOnLanding, distCache, demandDowProfile), futureBagSettings, bagCash);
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
          const scoreNode = /* @__PURE__ */ __name((n) => n.totalProfit + (totalMinutes - n.offset) * bestRate * 0.55, "scoreNode");
          nextBeam.sort((a, b) => {
            const sa = scoreNode(a);
            const sb = scoreNode(b);
            if (sb !== sa)
              return sb - sa;
            if (a.totalWaitMin !== b.totalWaitMin)
              return a.totalWaitMin - b.totalWaitMin;
            return b.totalProfit - a.totalProfit;
          });
          const kept = [];
          const keptSet = /* @__PURE__ */ new Set();
          const bucketBest = /* @__PURE__ */ new Map();
          for (const n of nextBeam) {
            const bucket = Math.floor(n.offset / 30);
            if (!bucketBest.has(bucket))
              bucketBest.set(bucket, n);
          }
          const eliteLimit = Math.max(4, beamWidth - Math.min(6, bucketBest.size));
          for (const n of nextBeam) {
            if (kept.length >= eliteLimit)
              break;
            kept.push(n);
            keptSet.add(n);
          }
          for (const n of bucketBest.values()) {
            if (kept.length >= beamWidth)
              break;
            if (!keptSet.has(n)) {
              kept.push(n);
              keptSet.add(n);
            }
          }
          for (const n of nextBeam) {
            if (kept.length >= beamWidth)
              break;
            if (!keptSet.has(n)) {
              kept.push(n);
              keptSet.add(n);
            }
          }
          beam = kept;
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
        const winningTrips = completed[0]?.trips ?? [];
        const rtByCountry = /* @__PURE__ */ new Map();
        for (const cc of enabledCodes) {
          const oneWay = getOneWayFlightMinutes(cc, settings.travelMethod, settings.mailingBook);
          rtByCountry.set(cc, { oneWay, rt: oneWay * 2 + transferMin });
        }
        const minRt = Math.min(...[...rtByCountry.values()].map((v) => v.rt));
        const allTripsForCity = [...winningTrips];
        let globalCityBuyLeft = initialCityBuyLeft;
        if (twoWayEnabled) {
          for (const t of allTripsForCity) {
            const used = (t.outboundItems ?? []).reduce((s, item) => s + (item.buySource === "city_buy" ? item.qty : 0), 0);
            globalCityBuyLeft = Math.max(0, globalCityBuyLeft - used);
          }
        }
        const replaceWaitNote = /* @__PURE__ */ __name((note, newWaitMin) => {
          const parts = (note ?? "").split(" \xB7 ").map((s) => s.trim()).filter((s) => s.length > 0 && !/^Wait \d+m for restock$/.test(s));
          if (newWaitMin > 0)
            parts.unshift(`Wait ${newWaitMin}m for restock`);
          return parts.length > 0 ? parts.join(" \xB7 ") : null;
        }, "replaceWaitNote");
        const leavesLaterTripsValid = /* @__PURE__ */ __name((laterTrips, baseConsumed, extraConsumed) => {
          const running = new Map(baseConsumed);
          for (const [k, qty] of extraConsumed) {
            running.set(k, (running.get(k) ?? 0) + qty);
          }
          for (const later of laterTrips) {
            if (!later.countryCode || later.currentPhase === "returning")
              continue;
            const group = enabledCountryGroups.get(later.countryCode);
            if (!group)
              continue;
            const landMs = later.landAbroadAt ? Date.parse(later.landAbroadAt) : Date.parse(later.departAt);
            for (const bi of later.items) {
              const k = `${later.countryCode}:${bi.itemId}`;
              if ((extraConsumed.get(k) ?? 0) > 0) {
                const ev = group.find((e) => e.item.item_id === bi.itemId);
                if (!ev)
                  return false;
                const used = running.get(k) ?? 0;
                const targetQty = Math.max(1, ev.item.stock > 0 ? Math.min(ev.effectiveCapacity, ev.item.stock) : ev.effectiveCapacity);
                const cacheKey = `${k}:${landMs}:${targetQty}`;
                let dist = distCache.get(cacheKey);
                if (!dist) {
                  dist = predictStockDistributionAtTime(ev.item, landMs, ev.oneWayMinutes, nowMs, targetQty, demandProfile, demandDowProfile);
                  distCache.set(cacheKey, dist);
                }
                const remaining = Math.max(0, dist.stock - used);
                if (minStockOnLanding > 0 && remaining < minStockOnLanding)
                  return false;
                const safe = Math.min(dist.stock, dist.worstCaseStock > 0 ? dist.worstCaseStock : dist.stock);
                if (safe - used < bi.qty)
                  return false;
              }
              running.set(k, (running.get(k) ?? 0) + bi.qty);
            }
          }
          return true;
        }, "leavesLaterTripsValid");
        const solvePauseGap = /* @__PURE__ */ __name((gapStartMs, gapDuration, baseConsumed, laterTrips, cityBuyCap) => {
          if (!allowPauses || gapDuration < minRt)
            return null;
          const maxDepth = Math.min(12, Math.floor(gapDuration / minRt));
          const gapBeamWidth = 8;
          let gBeam = [
            { offsetMin: 0, totalProfit: 0, totalWaitMin: 0, added: /* @__PURE__ */ new Map(), cityUsed: 0, trips: [] }
          ];
          const gDone = [];
          for (let depth = 0; depth < maxDepth && gBeam.length > 0; depth++) {
            const nextG = [];
            for (const g of gBeam) {
              const rem = gapDuration - g.offsetMin;
              if (rem < minRt) {
                gDone.push(g);
                continue;
              }
              const curMs = gapStartMs + g.offsetMin * 6e4;
              let expanded = false;
              const mergedConsumed = new Map(baseConsumed);
              for (const [k, qty] of g.added) {
                mergedConsumed.set(k, (mergedConsumed.get(k) ?? 0) + qty);
              }
              for (const cc of enabledCodes) {
                const timing = rtByCountry.get(cc);
                if (timing.rt > rem)
                  continue;
                const group = enabledCountryGroups.get(cc) ?? [];
                const outbound = solveOutboundIfEnabled(cc, regularCashLimit, bctPrice, Math.max(0, cityBuyCap - g.cityUsed));
                const bagCash = cashAfterOutbound(regularCashLimit, bctPrice, outbound);
                const slack = rem - timing.rt;
                const evalAtDelay = /* @__PURE__ */ __name((delay) => {
                  const departMs = curMs + delay * 6e4;
                  const landMs = departMs + timing.oneWay * 6e4;
                  const bag = solveCountryBag(makeBagCandidates(group, true, landMs, nowMs, mergedConsumed, false, minProb, demandProfile, minStockOnLanding, distCache, demandDowProfile), futureBagSettings, bagCash);
                  const netProfit = (outbound?.profit ?? 0) + bag.grossProfit - bctPrice;
                  if (bag.totalQty <= 0 && (outbound?.totalQty ?? 0) <= 0 || netProfit <= 0)
                    return null;
                  return { bag, netProfit, departMs, landMs };
                }, "evalAtDelay");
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
                if (!picked)
                  continue;
                const nextAdded = new Map(g.added);
                for (const bi of picked.bag.items) {
                  const k = `${cc}:${bi.itemId}`;
                  nextAdded.set(k, (nextAdded.get(k) ?? 0) + bi.qty);
                }
                if (!leavesLaterTripsValid(laterTrips, baseConsumed, nextAdded))
                  continue;
                expanded = true;
                const pauseNote = pickedDelay > 0 ? `Wait ${pickedDelay}m for restock` : null;
                const loadNote = picked.bag.items.length > 1 ? `Mixed load (${picked.bag.items.length} items)` : null;
                const fillerTrip = toPlannedTrip({
                  tripNumber: 0,
                  countryCode: cc,
                  bag: picked.bag,
                  outbound,
                  departMs: picked.departMs,
                  landMs: picked.landMs,
                  returnMs: picked.departMs + timing.oneWay * 2 * 6e4,
                  waitMinutes: pickedDelay,
                  oneWayMinutes: timing.oneWay,
                  durationMinutes: timing.rt,
                  bctCost: bctPrice,
                  isCurrentTrip: false,
                  currentPhase: null,
                  isRehab: false,
                  isOneWayEnd: false,
                  note: [pauseNote, loadNote].filter(Boolean).join(" \xB7 ") || null
                });
                nextG.push({
                  offsetMin: g.offsetMin + pickedDelay + timing.rt,
                  totalProfit: g.totalProfit + picked.netProfit,
                  totalWaitMin: g.totalWaitMin + pickedDelay,
                  added: nextAdded,
                  cityUsed: g.cityUsed + (outbound?.cityQtyUsed ?? 0),
                  trips: [...g.trips, fillerTrip]
                });
              }
              if (!expanded && g.trips.length > 0)
                gDone.push(g);
            }
            nextG.sort((a, b) => {
              if (b.totalProfit !== a.totalProfit)
                return b.totalProfit - a.totalProfit;
              if (a.totalWaitMin !== b.totalWaitMin)
                return a.totalWaitMin - b.totalWaitMin;
              return a.offsetMin - b.offsetMin;
            });
            gBeam = nextG.slice(0, gapBeamWidth);
          }
          for (const g of gBeam) {
            if (g.trips.length > 0)
              gDone.push(g);
          }
          gDone.sort((a, b) => {
            if (b.totalProfit !== a.totalProfit)
              return b.totalProfit - a.totalProfit;
            if (a.totalWaitMin !== b.totalWaitMin)
              return a.totalWaitMin - b.totalWaitMin;
            return b.offsetMin - a.offsetMin;
          });
          return gDone[0]?.trips.length ? gDone[0] : null;
        }, "solvePauseGap");
        const filledTrips = [];
        const consumedSoFar = new Map(initialConsumed);
        const minWindowStartMs = startMs + startOffset * 6e4;
        for (let i = 0; i < winningTrips.length; i++) {
          const anchor = winningTrips[i];
          const origWait = anchor.waitMinutes ?? 0;
          let updatedAnchor = anchor;
          if (allowPauses && origWait >= minRt) {
            const gapEndMs = Date.parse(anchor.departAt);
            const prevTrip = filledTrips[filledTrips.length - 1] ?? trips[trips.length - 1];
            const prevReadyMs = prevTrip?.returnAt ? Date.parse(prevTrip.returnAt) + transferMin * 6e4 : minWindowStartMs;
            const gapStartMs = Math.max(minWindowStartMs, prevReadyMs, gapEndMs - origWait * 6e4);
            const effectiveGap = Math.floor((gapEndMs - gapStartMs) / 6e4);
            if (effectiveGap >= minRt) {
              const bestGap = solvePauseGap(gapStartMs, effectiveGap, consumedSoFar, winningTrips.slice(i), globalCityBuyLeft);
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
                  ...leftoverWait > 0 ? { waitMinutes: leftoverWait } : {},
                  note: replaceWaitNote(anchor.note, leftoverWait)
                };
              }
            }
          }
          filledTrips.push(updatedAnchor);
          if (updatedAnchor.countryCode && updatedAnchor.currentPhase !== "returning") {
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
    const totalInboundProfit = trips.reduce((s, t) => s + (t.inboundProfit ?? t.profit + t.bctCost), 0);
    const totalCashTurnover = trips.reduce((s, t) => s + t.totalCashNeeded, 0);
    const peakCashRequired = trips.reduce((m, t) => Math.max(m, t.totalCashNeeded), 0);
    const totalItemsBought = trips.reduce((s, t) => s + t.totalQty, 0);
    const totalFlightMinutes = trips.reduce((s, t) => s + t.durationMinutes, 0);
    const idleMinutes = Math.max(0, totalMinutes - totalFlightMinutes);
    const utilizationPercent = totalMinutes > 0 ? Math.min(100, totalFlightMinutes / totalMinutes * 100) : 0;
    const lastTrip = trips[trips.length - 1];
    const endsAbroad = Boolean(lastTrip?.isOneWayEnd);
    const cashForAlt = twoWayEnabled ? minNullable(regularCashLimit, flyCashCap) : regularCashLimit;
    const enrichedTrips = trips.map((trip) => {
      if (!trip.countryCode || trip.currentPhase === "returning")
        return trip;
      const landMs = trip.landAbroadAt ? Date.parse(trip.landAbroadAt) : Date.parse(trip.departAt);
      const group = allCountryGroups.get(trip.countryCode) ?? [];
      const primaryBag = trip.items[0];
      const primaryEval = primaryBag ? group.find((e) => e.item.item_id === primaryBag.itemId) : void 0;
      let predictedStockOnLanding = primaryBag?.predictedStockOnLanding ?? null;
      let worstCaseStockOnLanding = null;
      let stockProbability;
      let expectedProfit;
      let predictionModel;
      let oosCooldownP20Min = null;
      let oosCooldownP50Min = null;
      let oosCooldownP80Min = null;
      let conformalLowMin = null;
      let conformalHighMin = null;
      let hazardProb = null;
      let peakP90Qty = null;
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
          stockProbability = primaryEval.item.stock > 0 ? 1 : 0;
          expectedProfit = trip.profit * stockProbability;
          predictionModel = "live";
          predictedStockStatus = primaryEval.item.stock <= 0 ? "out_of_stock" : primaryEval.item.stock <= 50 ? "low_stock" : "in_stock";
        } else {
          const dist = predictStockDistributionAtTime(primaryEval.item, landMs, primaryEval.oneWayMinutes, nowMs, Math.max(1, primaryBag?.qty ?? 1), options.demandHourProfile ?? null, options.demandDowHourProfile ?? null);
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
          predictedStockStatus = dist.worstCaseStock <= 0 ? "out_of_stock" : dist.status;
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
        const dist = isLiveSnapshot ? {
          stock: e.item.stock,
          probability: e.item.stock > 0 ? 1 : 0,
          status: e.item.stock <= 0 ? "out_of_stock" : e.item.stock <= 50 ? "low_stock" : "in_stock"
        } : predictStockDistributionAtTime(e.item, landMs, e.oneWayMinutes, nowMs, cap, options.demandHourProfile ?? null, options.demandDowHourProfile ?? null);
        const meetsMinStock = !settings.respectAbroadStock || isLiveSnapshot || minStockOnLanding <= 0 || dist.stock >= minStockOnLanding;
        const maxStock = settings.respectAbroadStock ? meetsMinStock ? dist.stock : 0 : cap;
        const limitCash = trip.isCurrentTrip ? currentTripCashLimit : cashForAlt;
        const maxAff = limitCash !== null && e.buyCost > 0 ? Math.floor(Math.max(0, limitCash) / e.buyCost) : cap;
        const qty = Math.min(cap, maxStock, maxAff);
        const profit = qty * e.unitProfit;
        return { e, pred: dist, qty, profit, ev: profit * dist.probability };
      }).filter((x) => x.qty > 0 && x.profit > 0).sort((a, b) => b.ev - a.ev);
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
          forecastSeries: generateStockForecastSeries(top.e.item, startMs, endMs, nowMs)
        };
      }
      const stockDotColor = computeHonestStockDot(stockProbability, worstCaseStockOnLanding, predictedStockOnLanding, isLiveSnapshot);
      const primaryLiquidity = primaryEval ? computeLiquidityTier(primaryEval.item) : void 0;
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
        mugRiskNote: mug.note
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

  // ../../packages/core/dist/settings-codec.js
  var MAX_CODE_LENGTH = 16384;
  var MAX_ARRAY_ITEMS = 500;
  var MAX_OVERRIDES = 400;
  var MAX_PARSED_CASH = 1e12;
  var VALID_COUNTRIES = new Set(COUNTRY_CODES);
  var VALID_METHODS = /* @__PURE__ */ new Set(["standard", "airstrip", "private", "business"]);
  var VALID_SPECIALS = /* @__PURE__ */ new Set(["none", "flowers", "plushies"]);
  var VALID_PRICE_SOURCES = /* @__PURE__ */ new Set([
    "auto",
    "city_shop",
    "flightclub",
    "trader_price",
    "bazaar_average",
    "market_price",
    "lowest_price"
  ]);
  var VALID_CATEGORIES = ["plushie", "flower", "drug", "contraband", "other"];
  var VALID_RETURN_KEYS = ["drug", "medical", "booster", "oc", "rankedWar"];
  function isPlainObject(v) {
    return Boolean(v) && typeof v === "object" && !Array.isArray(v);
  }
  __name(isPlainObject, "isPlainObject");
  function clampInt(v, min, max) {
    if (typeof v !== "number" || !Number.isFinite(v))
      return null;
    return Math.max(min, Math.min(max, Math.round(v)));
  }
  __name(clampInt, "clampInt");
  function cleanIdList(v) {
    if (!Array.isArray(v))
      return void 0;
    const out = [];
    for (const el2 of v.slice(0, MAX_ARRAY_ITEMS)) {
      if (typeof el2 !== "number" || !Number.isInteger(el2) || el2 < 1 || el2 > 99999)
        continue;
      if (!out.includes(el2))
        out.push(el2);
    }
    return out;
  }
  __name(cleanIdList, "cleanIdList");
  function parseCashInput(raw) {
    const cleaned = raw.trim().toLowerCase().replace(/[$,_\s]/g, "");
    if (cleaned === "" || cleaned === "\u221E" || cleaned === "inf" || cleaned === "infinity" || cleaned === "unlimited" || cleaned === "max" || cleaned === "none") {
      return { ok: true, value: null };
    }
    const match = /^(\d+(?:\.\d+)?)([kmb])?$/.exec(cleaned);
    if (!match)
      return { ok: false };
    const num = Number(match[1]);
    if (!Number.isFinite(num) || num < 0)
      return { ok: false };
    const suffix = match[2];
    const mult = suffix === "b" ? 1e9 : suffix === "m" ? 1e6 : suffix === "k" ? 1e3 : 1;
    const value = Math.round(num * mult);
    if (!Number.isFinite(value) || value < 0 || value > MAX_PARSED_CASH)
      return { ok: false };
    return { ok: true, value };
  }
  __name(parseCashInput, "parseCashInput");
  function formatCashInputValue(value) {
    if (value === null || value === void 0)
      return "";
    if (value === 0)
      return "0";
    if (value >= 1e9 && value % 1e8 === 0)
      return `${value / 1e9}b`;
    if (value >= 1e6 && value % 1e5 === 0)
      return `${value / 1e6}m`;
    if (value >= 1e3 && value % 1e3 === 0)
      return `${value / 1e3}k`;
    return String(value);
  }
  __name(formatCashInputValue, "formatCashInputValue");
  function sanitizeSettingsObject(parsed) {
    const out = {};
    const keys = Object.keys(parsed).filter((k) => k !== "__proto__" && k !== "constructor" && k !== "prototype");
    for (const k of keys) {
      const val = parsed[k];
      switch (k) {
        case "timeDisplay":
          if (val === "local" || val === "tct")
            out.timeDisplay = val;
          break;
        case "clockFormat":
          if (val === "12h" || val === "24h")
            out.clockFormat = val;
          break;
        case "bagMode":
          if (val === "mixed" || val === "single")
            out.bagMode = val;
          break;
        case "departureMode":
          if (val === "now" || val === "custom")
            out.departureMode = val;
          break;
        case "startTimeIso":
        case "endTimeIso":
          if (val === null || typeof val === "string" && Number.isFinite(Date.parse(val))) {
            out[k] = val;
          }
          break;
        case "preferredEndLocation":
          if (val === "torn" || val === "abroad")
            out.preferredEndLocation = val;
          break;
        case "travelMethod":
          if (typeof val === "string" && VALID_METHODS.has(val))
            out.travelMethod = val;
          break;
        case "companySpecial":
          if (typeof val === "string" && VALID_SPECIALS.has(val))
            out.companySpecial = val;
          break;
        case "priceSource":
          if (typeof val === "string" && VALID_PRICE_SOURCES.has(val))
            out.priceSource = val;
          break;
        case "mailingBook":
        case "applyMarketTax":
        case "deductBctCost":
        case "respectAbroadStock":
        case "allowPausesForRestock":
        case "rehabTrip":
        case "showStockPrediction":
        case "showAlternativeItem":
        case "outboundCityOnly":
        case "outboundIncludeWeapons":
          if (typeof val === "boolean")
            out[k] = val;
          break;
        case "capacity": {
          const n = clampInt(val, 1, 100);
          if (n !== null)
            out.capacity = n;
          break;
        }
        case "transferMinutes": {
          const n = clampInt(val, 0, 60);
          if (n !== null)
            out.transferMinutes = n;
          break;
        }
        case "autoShiftHours": {
          const n = clampInt(val, 1, 72);
          if (n !== null)
            out.autoShiftHours = n;
          break;
        }
        case "minStockOnLanding": {
          const n = clampInt(val, 0, 5e4);
          if (n !== null)
            out.minStockOnLanding = n;
          break;
        }
        case "wasteEnergyLimit":
        case "wasteNerveLimit": {
          if (val === null)
            out[k] = null;
          else {
            const n = clampInt(val, 0, 1e3);
            if (n !== null)
              out[k] = n;
          }
          break;
        }
        case "maxCashPerTrip":
        case "maxCarryFlightCash": {
          if (val === null)
            out[k] = null;
          else {
            const n = clampInt(val, 0, MAX_PARSED_CASH);
            if (n !== null)
              out[k] = n;
          }
          break;
        }
        case "enabledCountries": {
          if (Array.isArray(val)) {
            const list = val.slice(0, 20).filter((c) => typeof c === "string" && VALID_COUNTRIES.has(c));
            out.enabledCountries = [...new Set(list)];
          }
          break;
        }
        case "blacklistedItemIds":
        case "blacklistedOutboundItemIds":
        case "disabledItemIds": {
          const list = cleanIdList(val);
          if (list)
            out[k] = list;
          break;
        }
        case "enabledCategories": {
          if (isPlainObject(val)) {
            const catOut = { ...DEFAULT_PLANNER_SETTINGS.enabledCategories };
            for (const cat of VALID_CATEGORIES) {
              if (typeof val[cat] === "boolean")
                catOut[cat] = val[cat];
            }
            out.enabledCategories = catOut;
          }
          break;
        }
        case "returnBefore": {
          if (isPlainObject(val)) {
            const rbOut = { ...DEFAULT_PLANNER_SETTINGS.returnBefore };
            for (const rk of VALID_RETURN_KEYS) {
              const entry = val[rk];
              if (isPlainObject(entry) && typeof entry.enabled === "boolean") {
                const leeway = clampInt(entry.leewayMinutes, -180, 180) ?? 0;
                rbOut[rk] = { enabled: entry.enabled, leewayMinutes: leeway };
              }
            }
            out.returnBefore = rbOut;
          }
          break;
        }
        case "priceOverrides": {
          if (isPlainObject(val)) {
            const ovOut = {};
            let count = 0;
            for (const [idStr, ov] of Object.entries(val)) {
              if (count >= MAX_OVERRIDES)
                break;
              if (!/^\d{1,6}$/.test(idStr) || !isPlainObject(ov))
                continue;
              const id = Number(idStr);
              if (!Number.isInteger(id) || id <= 0)
                continue;
              const entry = {};
              if (typeof ov.cost === "number" && Number.isFinite(ov.cost) && ov.cost >= 0) {
                entry.cost = Math.round(ov.cost);
              }
              if (typeof ov.sellPrice === "number" && Number.isFinite(ov.sellPrice) && ov.sellPrice >= 0) {
                entry.sellPrice = Math.round(ov.sellPrice);
              }
              if (typeof ov.sellSource === "string" && VALID_PRICE_SOURCES.has(ov.sellSource)) {
                entry.sellSource = ov.sellSource;
              }
              if (Object.keys(entry).length > 0) {
                ovOut[id] = entry;
                count += 1;
              }
            }
            out.priceOverrides = ovOut;
          }
          break;
        }
        default:
          break;
      }
    }
    return out;
  }
  __name(sanitizeSettingsObject, "sanitizeSettingsObject");
  function utf8ToBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++)
      bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  __name(utf8ToBase64Url, "utf8ToBase64Url");
  function base64UrlToUtf8(b64u) {
    const padded = b64u.replace(/-/g, "+").replace(/_/g, "/");
    const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - padded.length % 4);
    const bin = atob(padded + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++)
      bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  __name(base64UrlToUtf8, "base64UrlToUtf8");
  function encodeSettingsCode(settings, version = "tt3") {
    const diff = {};
    const defaults = DEFAULT_PLANNER_SETTINGS;
    const current = settings;
    for (const key of Object.keys(defaults)) {
      if (key === "cashOnHand" || key === "startTimeIso" || key === "endTimeIso")
        continue;
      const curVal = current[key];
      const defVal = defaults[key];
      if (JSON.stringify(curVal) !== JSON.stringify(defVal)) {
        diff[key] = curVal;
      }
    }
    return `${version}:${utf8ToBase64Url(JSON.stringify(diff))}`;
  }
  __name(encodeSettingsCode, "encodeSettingsCode");
  function decodeSettingsCode(raw) {
    if (typeof raw !== "string")
      throw new Error("Settings code must be text.");
    const trimmed = raw.trim();
    if (!trimmed)
      throw new Error("Paste a settings code first.");
    if (trimmed.length > MAX_CODE_LENGTH)
      throw new Error("Settings code is too large.");
    let jsonText = trimmed;
    if (trimmed.startsWith("tt3:") || trimmed.startsWith("tt2:")) {
      try {
        jsonText = base64UrlToUtf8(trimmed.slice(4));
      } catch {
        throw new Error("Invalid settings code encoding.");
      }
    }
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error("Invalid settings JSON.");
    }
    if (!isPlainObject(parsed))
      throw new Error("Settings code must decode to an object.");
    return sanitizeSettingsObject(parsed);
  }
  __name(decodeSettingsCode, "decodeSettingsCode");

  // src/platform.ts
  var PDA_INJECTED_KEY = "###PDA-APIKEY###";
  var STORAGE_PREFIX = "torntravelFree.us.v3.";
  var LEGACY_PREFIX = "torntravelFree.us.v1.";
  function getInjectedPdaApiKey() {
    const candidate = PDA_INJECTED_KEY.trim();
    if (!candidate || candidate.includes("PDA-APIKEY") || candidate.length < 8) {
      return null;
    }
    return candidate;
  }
  __name(getInjectedPdaApiKey, "getInjectedPdaApiKey");
  function readRaw(fullKey) {
    try {
      if (typeof GM_getValue === "function") {
        const val = GM_getValue(fullKey);
        if (typeof val === "string" && val.length > 0) return val;
      }
    } catch {
    }
    try {
      const ls = window.localStorage.getItem(fullKey);
      if (ls && ls.length > 0) return ls;
    } catch {
    }
    return null;
  }
  __name(readRaw, "readRaw");
  function storageGet(key) {
    const v3 = readRaw(`${STORAGE_PREFIX}${key}`);
    if (v3 !== null) return v3;
    const legacy = readRaw(`${LEGACY_PREFIX}${key}`);
    if (legacy !== null) {
      storageSet(key, legacy);
      return legacy;
    }
    return null;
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
    for (const prefix of [STORAGE_PREFIX, LEGACY_PREFIX]) {
      const fullKey = `${prefix}${key}`;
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
  function parseHeaderEtag(rawHeaders) {
    if (!rawHeaders) return null;
    const lines = rawHeaders.split(/\r?\n/);
    for (const line of lines) {
      const idx = line.indexOf(":");
      if (idx <= 0) continue;
      if (line.slice(0, idx).trim().toLowerCase() === "etag") {
        return line.slice(idx + 1).trim() || null;
      }
    }
    return null;
  }
  __name(parseHeaderEtag, "parseHeaderEtag");
  async function httpGetJson(url, headers = {}) {
    if (typeof PDA_httpGet === "function") {
      const res2 = await PDA_httpGet(url, headers);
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
          headers,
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
    const res = await fetch(url, { cache: "no-store", headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  }
  __name(httpGetJson, "httpGetJson");
  async function httpGetJsonWithEtag(url, prevEtag) {
    const headers = {};
    if (prevEtag) headers["If-None-Match"] = prevEtag;
    if (typeof PDA_httpGet === "function") {
      const res2 = await PDA_httpGet(url, headers);
      if (res2.status === 304) return { status: 304 };
      if (res2.status < 200 || res2.status >= 300) throw new Error(`HTTP ${res2.status}`);
      return { status: 200, data: JSON.parse(res2.responseText), etag: parseHeaderEtag(res2.responseHeaders) };
    }
    if (typeof GM_xmlhttpRequest === "function") {
      return new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: "GET",
          url,
          headers,
          timeout: 15e3,
          onload: /* @__PURE__ */ __name((res2) => {
            if (res2.status === 304) {
              resolve({ status: 304 });
              return;
            }
            if (res2.status < 200 || res2.status >= 300) {
              reject(new Error(`HTTP ${res2.status}`));
              return;
            }
            try {
              resolve({
                status: 200,
                data: JSON.parse(res2.responseText),
                etag: parseHeaderEtag(res2.responseHeaders)
              });
            } catch {
              reject(new Error("Invalid JSON response"));
            }
          }, "onload"),
          onerror: /* @__PURE__ */ __name(() => reject(new Error("Network error")), "onerror"),
          ontimeout: /* @__PURE__ */ __name(() => reject(new Error("Request timed out")), "ontimeout")
        });
      });
    }
    const res = await fetch(url, { cache: "no-store", headers });
    if (res.status === 304) return { status: 304 };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { status: 200, data: await res.json(), etag: res.headers.get("etag") };
  }
  __name(httpGetJsonWithEtag, "httpGetJsonWithEtag");
  function playSoftChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 660;
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(1e-3, ctx.currentTime + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.34);
    } catch {
    }
  }
  __name(playSoftChime, "playSoftChime");
  function triggerOptInAlert(title, body, opts) {
    if (opts.sound) playSoftChime();
    if (opts.vibrate && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(120);
      } catch {
      }
    }
    if (opts.notify && typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification(title, { body });
      } catch {
      }
    }
  }
  __name(triggerOptInAlert, "triggerOptInAlert");
  function safeProfileImageUrl(raw) {
    if (!raw || typeof raw !== "string") return null;
    try {
      const u = new URL(raw);
      if (u.protocol !== "https:") return null;
      if (u.hostname !== "profileimages.torn.com" && u.hostname !== "www.torn.com") return null;
      return u.toString();
    } catch {
      return null;
    }
  }
  __name(safeProfileImageUrl, "safeProfileImageUrl");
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
      { tier: "public", selections: "profile,basic", label: accessType ?? "Public Only" }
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
  async function fetchItemMarketListings(apiKey, itemId) {
    if (!Number.isInteger(itemId) || itemId <= 0) return [];
    const encodedKey = encodeURIComponent(apiKey.trim());
    const data = await httpGetJson(
      `${EXTERNAL_APIS.TORN_API_V2}/market/${itemId}/itemmarket?limit=30&key=${encodedKey}`
    );
    if (data.error) {
      throw new TornApiError(data.error.error || `Torn API Error #${data.error.code}`, data.error.code);
    }
    const rawList = Array.isArray(data.itemmarket) ? data.itemmarket : Array.isArray(data.itemmarket?.listings) ? data.itemmarket.listings : [];
    const listings = [];
    for (const row of rawList) {
      const price = Number(row.price ?? row.cost ?? 0);
      const amount = Number(row.amount ?? row.quantity ?? 0);
      if (Number.isFinite(price) && price > 0 && Number.isFinite(amount) && amount > 0) {
        listings.push({ price: Math.round(price), amount: Math.floor(amount) });
      }
    }
    listings.sort((a, b) => a.price - b.price);
    return listings;
  }
  __name(fetchItemMarketListings, "fetchItemMarketListings");
  async function fetchCityShopsLive(apiKey) {
    const clean = apiKey.trim();
    if (!clean) return {};
    const data = await httpGetJson(
      `${EXTERNAL_APIS.TORN_API_V2}/torn/cityshops?key=${encodeURIComponent(clean)}`
    );
    if (data.error) {
      throw new TornApiError(data.error.error || `Torn API Error #${data.error.code}`, data.error.code);
    }
    const container = data.cityshops ?? data.shops;
    const shopList = Array.isArray(container) ? container : container && typeof container === "object" ? Object.values(container) : [];
    const result = {};
    for (const shop of shopList) {
      if (!shop || typeof shop !== "object") continue;
      const shopName = typeof shop.name === "string" && shop.name.trim() ? shop.name.trim() : "City Shop";
      const items = Array.isArray(shop.inventory) ? shop.inventory : Array.isArray(shop.stocks) ? shop.stocks : Array.isArray(shop.items) ? shop.items : [];
      for (const row of items) {
        if (!row || typeof row !== "object") continue;
        const id = Number(row.id ?? row.item_id ?? 0);
        const price = Number(row.price ?? row.cost ?? 0);
        const stock = Number(row.in_stock ?? row.amount ?? row.quantity ?? row.stock ?? 0);
        if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(price) || price <= 0) continue;
        const cleanStock = Number.isFinite(stock) && stock > 0 ? Math.floor(stock) : 0;
        const cleanPrice = Math.round(price);
        const existing = result[id];
        if (!existing) result[id] = { price: cleanPrice, inStock: cleanStock, shopName };
        else if (cleanStock > 0 && (existing.inStock <= 0 || cleanPrice < existing.price)) {
          result[id] = { price: cleanPrice, inStock: cleanStock + Math.max(0, existing.inStock), shopName };
        } else if (cleanStock > 0) existing.inStock += cleanStock;
      }
    }
    return result;
  }
  __name(fetchCityShopsLive, "fetchCityShopsLive");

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
    background: #0b0c0e;
    color: #eceef2;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
    touch-action: none;
    user-select: none;
    font-size: 12px;
    font-weight: 600;
  }
  .ttf-pill:hover { border-color: #4c5463; }
  .ttf-dot { width: 7px; height: 7px; border-radius: 50%; background: #4ade80; flex-shrink: 0; }
  .ttf-dot.amber { background: #fbbf24; }
  .ttf-dot.red { background: #f87171; }
  .ttf-dot.low { background: #a78bfa; }
  .ttf-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .ttf-green { color: #4ade80; }
  .ttf-amber { color: #fbbf24; }
  .ttf-muted { color: #838c9d; }
  .ttf-red { color: #f87171; }
  .ttf-drawer {
    position: fixed;
    right: 12px;
    z-index: 9995;
    width: min(376px, calc(100vw - 24px));
    max-height: min(76vh, 650px);
    display: flex;
    flex-direction: column;
    border-radius: 12px;
    border: 1px solid #262b35;
    background: #0b0c0e;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.68);
    overflow: hidden;
  }
  .ttf-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 12px;
    border-bottom: 1px solid #20242c;
    background: #0b0c0e;
  }
  .ttf-brand { font-size: 13px; font-weight: 700; letter-spacing: -0.02em; }
  .ttf-brand span { color: #555d6e; }
  .ttf-tabs {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
    padding: 6px 12px;
    border-bottom: 1px solid #20242c;
    background: #0b0c0e;
  }
  .ttf-body { overflow-y: auto; padding: 11px; display: flex; flex-direction: column; gap: 9px; background: #0f1115; }
  .ttf-card { border: 1px solid #20242c; background: #111317; border-radius: 8px; padding: 9px 10px; }
  .ttf-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .ttf-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
  .ttf-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 600;
    background: #1a1e26;
    color: #9aa3b2;
    border: 1px solid #252a34;
  }
  .ttf-chip.wait, .ttf-chip.beta { background: rgba(251, 191, 36, 0.14); color: #fbbf24; border-color: rgba(251, 191, 36, 0.3); }
  .ttf-chip.safe { background: rgba(74, 222, 128, 0.14); color: #86efac; border-color: rgba(74, 222, 128, 0.28); }
  .ttf-chip.live { background: rgba(59, 130, 246, 0.16); color: #93c5fd; border-color: rgba(59, 130, 246, 0.3); }
  .ttf-chip.high { background: rgba(248, 113, 113, 0.14); color: #fca5a5; border-color: rgba(248, 113, 113, 0.3); }
  .ttf-btn {
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid #262b35;
    background: #161a22;
    color: #eceef2;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    min-height: 28px;
  }
  .ttf-btn:hover { border-color: #4c5463; }
  .ttf-btn.primary { background: #eceef2; color: #0b0c0e; border-color: #eceef2; font-weight: 600; }
  .ttf-btn.danger { color: #fca5a5; border-color: #4a2020; background: #1a0f0f; }
  .ttf-btn.sm { padding: 2px 6px; font-size: 10px; min-height: 22px; }
  .ttf-input, .ttf-select {
    width: 100%;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid #262b35;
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
    padding: 6px 8px;
    border-radius: 6px;
    background: #0b0c0e;
    border: 1px solid #1e222a;
    font-size: 11px;
  }
  .ttf-notice {
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 11px;
    line-height: 1.35;
    border: 1px solid #3d3320;
    background: #17140d;
    color: #fcd34d;
  }
  .ttf-err {
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 11px;
    border: 1px solid #4a2020;
    background: #1a0f0f;
    color: #fca5a5;
  }
  .ttf-hr { height: 1px; background: #20242c; margin: 5px 0; }
  .ttf-avatar { width: 22px; height: 22px; border-radius: 999px; object-fit: cover; border: 1px solid #2b313d; }
`;
  var PRICE_SOURCE_OPTIONS = [
    ["auto", "Best assured"],
    ["city_shop", "City Shop"],
    ["flightclub", "Flight Club"],
    ["trader_price", "Traders avg"],
    ["bazaar_average", "Bazaar avg"],
    ["market_price", "Item Market"],
    ["lowest_price", "Lowest listing"]
  ];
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
      __publicField(this, "editingKey", false);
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
    buildPill(state) {
      const pill = el("button", "ttf-pill");
      pill.type = "button";
      pill.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;
      const first = state.plan?.trips[0];
      const isLowLevel = typeof state.user?.level === "number" && state.user.level < 15;
      const dotCls = state.errorMessage ? "red" : isLowLevel ? "low" : first?.stockDotColor === "red" ? "red" : first?.stockDotColor === "amber" || state.betaMode ? "amber" : "";
      pill.appendChild(el("span", `ttf-dot${dotCls ? ` ${dotCls}` : ""}`));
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
        if (dragged) storageSet("hudBottomPx", String(this.bottomOffsetPx));
        else {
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
      const brandWrap = el("div", "ttf-wrap");
      const brand = el("div", "ttf-brand");
      brand.append("torn", el("span", "", "."), "travel");
      brandWrap.appendChild(brand);
      if (state.betaMode) brandWrap.appendChild(el("span", "ttf-chip beta", "BETA"));
      brandWrap.appendChild(el("span", "ttf-chip", "v3"));
      head.appendChild(brandWrap);
      const headRight = el("div", "ttf-wrap");
      const safeAvatar = safeProfileImageUrl(state.user?.profileImageUrl);
      if (safeAvatar) {
        const img = document.createElement("img");
        img.className = "ttf-avatar";
        img.src = safeAvatar;
        img.alt = state.user?.name ?? "Torn avatar";
        img.referrerPolicy = "no-referrer";
        headRight.appendChild(img);
      }
      const betaBtn = el("button", `ttf-btn sm${state.betaMode ? " primary" : ""}`, "BETA");
      betaBtn.type = "button";
      betaBtn.addEventListener("click", () => this.actions.onToggleBeta());
      const refreshBtn = el("button", "ttf-btn sm", state.loading ? "\u2026" : "\u21BB");
      refreshBtn.type = "button";
      refreshBtn.title = "Refresh feed & profile";
      refreshBtn.addEventListener("click", () => this.actions.onRefresh());
      const closeBtn = el("button", "ttf-btn sm", "\xD7");
      closeBtn.type = "button";
      closeBtn.title = "Collapse";
      closeBtn.addEventListener("click", () => {
        this.open = false;
        if (this.lastState) this.render(this.lastState);
      });
      headRight.append(betaBtn, refreshBtn, closeBtn);
      head.appendChild(headRight);
      drawer.appendChild(head);
      const tabs = el("div", "ttf-tabs");
      for (const [key, label] of [
        ["plan", "Plan"],
        ["prices", "Prices"],
        ["alerts", "Alerts"],
        ["settings", "Settings"]
      ]) {
        const b = el("button", `ttf-btn sm${this.activeTab === key ? " primary" : ""}`, label);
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
      if (state.errorMessage) body.appendChild(el("div", "ttf-err", state.errorMessage));
      if (state.plan?.eventNotice) {
        body.appendChild(
          el("div", "ttf-notice", `${state.plan.eventNotice.name}: ${state.plan.eventNotice.note}`)
        );
      }
      if (typeof state.user?.level === "number" && state.user.level < 15) {
        body.appendChild(
          el(
            "div",
            "ttf-notice",
            `Level ${state.user.level}: overseas travel unlocks at Level 15. Feel free to explore routes ahead of time.`
          )
        );
      }
      if (this.feedbackMsg) body.appendChild(el("div", "ttf-card ttf-green", this.feedbackMsg));
      if (this.activeTab === "plan") this.buildPlanBody(body, state);
      else if (this.activeTab === "prices") this.buildPricesBody(body, state);
      else if (this.activeTab === "alerts") this.buildAlertsBody(body, state);
      else this.buildSettingsBody(body, state);
      drawer.appendChild(body);
      return drawer;
    }
    buildPlanBody(body, state) {
      const trips = (state.plan?.trips ?? []).filter(
        (t) => state.liquidityFilter === "all" ? true : !t.primaryLiquidity || t.primaryLiquidity === state.liquidityFilter
      );
      const first = trips[0];
      if (first && first.isCurrentTrip && (first.currentPhase === "in_abroad" || first.currentPhase === "flying_to" && first.landAbroadAt && (Date.parse(first.landAbroadAt) - Date.now()) / 6e4 <= 15)) {
        const comp = el("div", "ttf-card");
        comp.style.borderColor = "#4d3b17";
        const head = el("div", "ttf-row");
        head.appendChild(el("strong", "ttf-amber", "15s Landing Companion"));
        head.appendChild(
          el(
            "span",
            "ttf-chip wait ttf-mono",
            first.currentPhase === "in_abroad" ? "Abroad now" : `ETA ${formatDuration(Math.max(1, Math.ceil((Date.parse(first.landAbroadAt) - Date.now()) / 6e4)))}`
          )
        );
        comp.appendChild(head);
        const sellList = (first.currentCarryItems ?? []).filter((c) => c.sellableHere);
        if (sellList.length > 0) {
          comp.appendChild(
            el(
              "div",
              "ttf-muted",
              `1. Sell ${sellList.map((s) => `${s.qty}\xD7 ${s.itemName}`).join(", ")} (+${formatMoney(first.currentCarryRevenue ?? 0)})`
            )
          );
        }
        if (first.items.length > 0) {
          comp.appendChild(
            el(
              "div",
              "ttf-green",
              `${sellList.length > 0 ? "2" : "1"}. Buy ${first.items.map((b) => `${b.qty}\xD7 ${b.itemName}`).join(", ")}`
            )
          );
        }
        comp.appendChild(el("div", "ttf-muted", "3. Board return flight immediately after buying."));
        body.appendChild(comp);
      }
      if (!first) {
        body.appendChild(
          el("div", "ttf-card ttf-muted", "No trips match your current settings, liquidity filter, or window.")
        );
      } else {
        const card = el("div", "ttf-card");
        const top = el("div", "ttf-row");
        const titleWrap = el("div", "ttf-wrap");
        const dot = el(
          "span",
          `ttf-dot${first.stockDotColor === "red" ? " red" : first.stockDotColor === "amber" ? " amber" : ""}`
        );
        titleWrap.appendChild(dot);
        titleWrap.appendChild(el("strong", "", first.countryName));
        if (first.isCurrentTrip) {
          titleWrap.appendChild(
            el(
              "span",
              "ttf-chip live",
              first.currentPhase === "in_abroad" ? "Abroad" : first.currentPhase === "returning" ? "Returning" : "In flight"
            )
          );
        }
        if (first.waitMinutes && first.waitMinutes > 0) {
          titleWrap.appendChild(el("span", "ttf-chip wait ttf-mono", `Wait ${formatDuration(first.waitMinutes)}`));
        }
        if (state.betaMode && first.carryFlightCash === 0) {
          titleWrap.appendChild(el("span", "ttf-chip safe ttf-mono", "Fly $0"));
        }
        top.append(titleWrap, el("span", "ttf-mono ttf-green", first.profit > 0 ? `+${formatMoney(first.profit)}` : "\u2014"));
        card.appendChild(top);
        const metaParts = [
          `${formatClock(first.departAt, state.settings.timeDisplay, state.settings.clockFormat)} \u2192 ${formatClock(first.returnAt ?? first.landAbroadAt, state.settings.timeDisplay, state.settings.clockFormat)}`,
          formatDuration(first.durationMinutes),
          state.betaMode && first.buyHereCash !== void 0 ? `Here ${formatMoney(first.buyHereCash)} \xB7 Fly ${formatMoney(first.carryFlightCash ?? 0)}` : `Carry ${formatMoney(first.totalCashNeeded)}`
        ];
        const meta = el("div", "ttf-mono ttf-muted", metaParts.join(" \xB7 "));
        meta.style.cssText = "margin-top:4px;font-size:10px;";
        card.appendChild(meta);
        if (first.mugRiskNote && (first.mugRiskLevel === "high" || first.mugRiskLevel === "elevated")) {
          const mug = el("div", first.mugRiskLevel === "high" ? "ttf-err" : "ttf-notice", first.mugRiskNote);
          mug.style.marginTop = "6px";
          card.appendChild(mug);
        }
        if (first.items.length > 0) {
          const box = el("div");
          box.style.cssText = "margin-top:6px;display:flex;flex-direction:column;gap:3px;";
          for (const bi of first.items) {
            const line = el("div", "ttf-row");
            line.append(
              el("span", "", `${bi.qty}\xD7 ${bi.itemName}`),
              el("span", "ttf-mono ttf-green", `+${formatMoney(bi.profit)}`)
            );
            box.appendChild(line);
          }
          card.appendChild(box);
        }
        if (state.betaMode && (!first.outboundItems || first.outboundItems.length === 0) && first.noOutboundReason) {
          card.appendChild(el("div", "ttf-hr"));
          const reasonEl = el("div", "ttf-muted", `Out: ${first.noOutboundReason}`);
          reasonEl.style.fontSize = "10px";
          card.appendChild(reasonEl);
        } else if (state.betaMode && first.outboundItems && first.outboundItems.length > 0) {
          card.appendChild(el("div", "ttf-hr"));
          const lbl = el("div", "ttf-amber", "Pack outbound (sell)");
          lbl.style.fontSize = "10px";
          card.appendChild(lbl);
          for (const oi of first.outboundItems) {
            const wrap = el("div");
            wrap.style.marginTop = "3px";
            const row = el("div", "ttf-row");
            const a = el("a", "ttf-link", `${oi.qty}\xD7 ${oi.itemName} \u2197`);
            a.href = tornBuyUrl(oi.itemId, oi.itemName, oi.buySource);
            a.target = "_blank";
            a.rel = "noreferrer noopener";
            const badges = el("div", "ttf-wrap");
            if (oi.cityStockVerified && oi.cityInStock !== void 0) {
              badges.appendChild(el("span", "ttf-chip safe", `${oi.cityInStock} in shop`));
            }
            if (oi.listingVerified !== void 0) {
              badges.appendChild(
                el("span", `ttf-chip ${oi.listingVerified ? "safe" : "wait"}`, oi.listingVerified ? "live mkt" : oi.isUniqueEquip ? "1\xD7 uniq" : "1\xD7 est")
              );
            }
            row.append(a, badges);
            const sub = el(
              "div",
              "ttf-mono ttf-muted",
              `${formatMoney(oi.buyPrice)} \u2192 ${formatMoney(oi.sellPrice)} (+${formatMoney(oi.profit)})`
            );
            sub.style.fontSize = "10px";
            wrap.append(row, sub);
            card.appendChild(wrap);
          }
        }
        if (first.predictedStockOnLanding !== null && first.predictedStockOnLanding !== void 0) {
          const band = first.conformalLowMin !== null && first.conformalLowMin !== void 0 && first.conformalHighMin !== null && first.conformalHighMin !== void 0 ? ` \xB7 Band ${first.conformalLowMin}\u2013${first.conformalHighMin}m` : "";
          const liq = first.primaryLiquidity ? ` \xB7 ${first.primaryLiquidity}` : "";
          const stockText = first.isLiveSnapshot ? `Live stock: ${first.predictedStockOnLanding.toLocaleString()}${liq}` : `Est. on landing: ~${first.predictedStockOnLanding.toLocaleString()}${band}${liq}`;
          const stockLine = el("div", "ttf-mono ttf-muted", stockText);
          stockLine.style.cssText = "margin-top:6px;font-size:10px;";
          card.appendChild(stockLine);
        }
        body.appendChild(card);
        if (trips.length > 1) {
          const listLabel = el("div", "ttf-muted", `Next trips (${trips.length - 1})`);
          listLabel.style.fontSize = "10px";
          body.appendChild(listLabel);
          const list = el("div", "ttf-trip-list");
          for (const t of trips.slice(1, 7)) {
            const item = el("div", "ttf-trip-item");
            const left = el("div");
            const labelRow = el("div", "ttf-wrap");
            const d = el(
              "span",
              `ttf-dot${t.stockDotColor === "red" ? " red" : t.stockDotColor === "amber" ? " amber" : ""}`
            );
            labelRow.append(d, el("span", "", t.items[0] ? `${t.countryName} \xB7 ${t.items[0].qty}\xD7 ${t.items[0].itemName}` : t.countryName));
            left.appendChild(labelRow);
            const sub = el(
              "div",
              "ttf-mono ttf-muted",
              `${formatClock(t.departAt, state.settings.timeDisplay, state.settings.clockFormat)}${t.waitMinutes ? ` \xB7 wait ${formatDuration(t.waitMinutes)}` : ""}${state.betaMode && t.carryFlightCash === 0 ? " \xB7 Fly $0" : ""}`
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
      const age = state.marketAgeMin !== null ? `Feed ${state.marketAgeMin}m ago${state.etagHit ? " (304)" : ""}` : "Feed ready";
      foot.appendChild(el("span", "ttf-mono ttf-muted", age));
      const link = el("a", "ttf-link", "Full web planner \u2197");
      link.href = "https://torn-travel-free.vercel.app";
      link.target = "_blank";
      link.rel = "noreferrer noopener";
      foot.appendChild(link);
      body.appendChild(foot);
    }
    buildPricesBody(body, state) {
      const card = el("div", "ttf-card");
      card.appendChild(el("div", "ttf-muted", "Sell price source"));
      const sel = el("select", "ttf-select");
      sel.style.marginTop = "5px";
      for (const [val, label] of PRICE_SOURCE_OPTIONS) {
        const opt = el("option", "", label);
        opt.value = val;
        opt.selected = state.settings.priceSource === val;
        sel.appendChild(opt);
      }
      sel.addEventListener("change", () => {
        this.actions.onUpdateSettings({ priceSource: sel.value });
      });
      card.appendChild(sel);
      const taxRow = el("label", "ttf-toggle");
      taxRow.style.marginTop = "6px";
      taxRow.appendChild(el("span", "", "Market tax (\u22125% on Item Market only)"));
      const taxCb = document.createElement("input");
      taxCb.type = "checkbox";
      taxCb.checked = state.settings.applyMarketTax;
      taxCb.addEventListener("change", () => this.actions.onUpdateSettings({ applyMarketTax: taxCb.checked }));
      taxRow.appendChild(taxCb);
      card.appendChild(taxRow);
      card.appendChild(el("div", "ttf-hr"));
      card.appendChild(el("div", "ttf-muted", "Liquidity filter"));
      const liqWrap = el("div", "ttf-wrap");
      liqWrap.style.marginTop = "5px";
      for (const [val, label] of [
        ["all", "All"],
        ["instant", "Instant"],
        ["fast", "Fast"],
        ["moderate", "Moderate"]
      ]) {
        const btn = el("button", `ttf-btn sm${state.liquidityFilter === val ? " primary" : ""}`, label);
        btn.type = "button";
        btn.addEventListener("click", () => this.actions.onSetLiquidityFilter(val));
        liqWrap.appendChild(btn);
      }
      card.appendChild(liqWrap);
      body.appendChild(card);
      const blCard = el("div", "ttf-card");
      blCard.appendChild(el("div", "ttf-muted", "Quick blacklist (current plan)"));
      const blCount = state.settings.blacklistedItemIds.length + (state.settings.blacklistedOutboundItemIds?.length ?? 0);
      const first = state.plan?.trips[0];
      const itemsWrap = el("div", "ttf-wrap");
      itemsWrap.style.marginTop = "6px";
      if (first?.items[0]) {
        const bi = first.items[0];
        const b = el("button", "ttf-btn sm danger", `Hide in: ${bi.itemName}`);
        b.type = "button";
        b.addEventListener("click", () => {
          const next = [.../* @__PURE__ */ new Set([...state.settings.blacklistedItemIds, bi.itemId])];
          this.actions.onUpdateSettings({ blacklistedItemIds: next });
        });
        itemsWrap.appendChild(b);
      }
      if (state.betaMode && first?.outboundItems?.[0]) {
        const oi = first.outboundItems[0];
        const b = el("button", "ttf-btn sm danger", `Hide out: ${oi.itemName}`);
        b.type = "button";
        b.addEventListener("click", () => {
          const cur = state.settings.blacklistedOutboundItemIds ?? [];
          this.actions.onUpdateSettings({ blacklistedOutboundItemIds: [.../* @__PURE__ */ new Set([...cur, oi.itemId])] });
        });
        itemsWrap.appendChild(b);
      }
      if (itemsWrap.children.length === 0) {
        itemsWrap.appendChild(el("span", "ttf-muted", "No items to hide from current plan."));
      }
      blCard.appendChild(itemsWrap);
      if (blCount > 0) {
        const clr = el("button", "ttf-btn sm", `Reset blacklists (${blCount})`);
        clr.type = "button";
        clr.style.marginTop = "6px";
        clr.addEventListener("click", () => {
          this.actions.onUpdateSettings({ blacklistedItemIds: [], blacklistedOutboundItemIds: [] });
        });
        blCard.appendChild(clr);
      }
      body.appendChild(blCard);
    }
    buildAlertsBody(body, state) {
      const card = el("div", "ttf-card");
      card.appendChild(el("div", "ttf-muted", "Opt-in alerts (active tab only)"));
      const addAlertToggle = /* @__PURE__ */ __name((label, key) => {
        const row = el("label", "ttf-toggle");
        row.appendChild(el("span", "", label));
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = state.alerts[key];
        cb.addEventListener("change", async () => {
          if (key === "notify" && cb.checked && typeof Notification !== "undefined" && Notification.permission === "default") {
            try {
              await Notification.requestPermission();
            } catch {
            }
          }
          this.actions.onUpdateAlerts({ [key]: cb.checked });
        });
        row.appendChild(cb);
        card.appendChild(row);
      }, "addAlertToggle");
      addAlertToggle("Landing soon (\u2264 2m left)", "landing");
      addAlertToggle("Energy / Nerve full", "barsFull");
      addAlertToggle("Next trip restock window ready", "restockReady");
      card.appendChild(el("div", "ttf-hr"));
      addAlertToggle("Browser Notification", "notify");
      addAlertToggle("Soft chime sound", "sound");
      addAlertToggle("Mobile vibration (PDA)", "vibrate");
      const testBtn = el("button", "ttf-btn", "Test alert");
      testBtn.type = "button";
      testBtn.style.cssText = "margin-top:8px;width:100%;";
      testBtn.addEventListener("click", () => {
        triggerOptInAlert("torn.travel Free", "Alerts are working on this tab.", {
          notify: state.alerts.notify,
          sound: state.alerts.sound,
          vibrate: state.alerts.vibrate
        });
        this.feedbackMsg = "Test alert triggered.";
        if (this.lastState) this.render(this.lastState);
      });
      card.appendChild(testBtn);
      body.appendChild(card);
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
      const cashGrid = el("div", "ttf-grid2");
      cashGrid.style.marginTop = "6px";
      const makeCashField = /* @__PURE__ */ __name((label, val, onCommit) => {
        const wrap = el("label");
        wrap.appendChild(el("div", "ttf-muted", label));
        const inp = el("input", "ttf-input ttf-mono");
        inp.placeholder = "\u221E (e.g. 1.5m)";
        inp.value = formatCashInputValue(val);
        inp.addEventListener("change", () => {
          const res = parseCashInput(inp.value);
          if (res.ok) onCommit(res.value);
          else {
            this.feedbackMsg = "Use formats like 10k, 1.5m, 0, or blank for \u221E.";
            if (this.lastState) this.render(this.lastState);
          }
        });
        wrap.appendChild(inp);
        return wrap;
      }, "makeCashField");
      cashGrid.appendChild(
        makeCashField(
          "Fly with cash",
          state.settings.maxCarryFlightCash,
          (n) => this.actions.onUpdateSettings({ maxCarryFlightCash: n })
        )
      );
      if (state.betaMode) {
        cashGrid.appendChild(
          makeCashField(
            "Torn buy budget",
            state.settings.maxCashPerTrip,
            (n) => this.actions.onUpdateSettings({ maxCashPerTrip: n })
          )
        );
      }
      card.appendChild(cashGrid);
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
      addToggle(
        "Respect abroad stock (\u226575% only)",
        state.settings.respectAbroadStock,
        (v) => this.actions.onUpdateSettings({ respectAbroadStock: v })
      );
      if (state.betaMode) {
        addToggle(
          "Buy in Torn City shops only",
          state.settings.outboundCityOnly ?? true,
          (v) => this.actions.onUpdateSettings({ outboundCityOnly: v })
        );
        addToggle(
          "Include weapons & armor (outbound)",
          state.settings.outboundIncludeWeapons ?? false,
          (v) => this.actions.onUpdateSettings({ outboundIncludeWeapons: v })
        );
      }
      if (state.settings.respectAbroadStock) {
        const floorRow = el("div", "ttf-row");
        floorRow.appendChild(el("span", "ttf-muted", "Min stock on landing"));
        const floorInp = el("input", "ttf-input ttf-mono");
        floorInp.type = "number";
        floorInp.min = "0";
        floorInp.max = "50000";
        floorInp.style.width = "90px";
        floorInp.value = String(state.settings.minStockOnLanding ?? 1e3);
        floorInp.addEventListener("change", () => {
          const v = Math.max(0, Math.min(5e4, Math.floor(Number(floorInp.value) || 0)));
          this.actions.onUpdateSettings({ minStockOnLanding: v });
        });
        floorRow.appendChild(floorInp);
        card.appendChild(floorRow);
      }
      addToggle(
        "Pause for next trip restock",
        state.settings.allowPausesForRestock,
        (v) => this.actions.onUpdateSettings({ allowPausesForRestock: v }),
        !state.settings.respectAbroadStock
      );
      addToggle(
        "Mailing book (\u221225% flight time)",
        state.settings.mailingBook,
        (v) => this.actions.onUpdateSettings({ mailingBook: v })
      );
      addToggle("Page highlights & Fill buttons", state.badgesEnabled, () => this.actions.onToggleBadges());
      body.appendChild(card);
      const syncCard = el("div", "ttf-card");
      syncCard.appendChild(el("div", "ttf-muted", "Sync settings (tt3: / tt2: code)"));
      const codeInput = el("input", "ttf-input ttf-mono");
      codeInput.placeholder = "Paste tt3:... or tt2:... code";
      codeInput.style.marginTop = "5px";
      syncCard.appendChild(codeInput);
      const btnRow = el("div", "ttf-grid2");
      btnRow.style.marginTop = "6px";
      const expBtn = el("button", "ttf-btn sm", "Copy tt3 code");
      expBtn.type = "button";
      expBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(encodeSettingsCode(state.settings));
          this.feedbackMsg = "tt3 settings code copied.";
        } catch {
          this.feedbackMsg = "Clipboard blocked \u2014 use web Export.";
        }
        if (this.lastState) this.render(this.lastState);
      });
      const impBtn = el("button", "ttf-btn sm primary", "Import code");
      impBtn.type = "button";
      impBtn.addEventListener("click", () => {
        const err = this.actions.onImportCode(codeInput.value);
        this.feedbackMsg = err ?? "Settings imported.";
        if (this.lastState) this.render(this.lastState);
      });
      btnRow.append(expBtn, impBtn);
      syncCard.appendChild(btnRow);
      body.appendChild(syncCard);
      const keyCard = el("div", "ttf-card");
      if (state.keySource === "pda") {
        keyCard.appendChild(el("div", "ttf-green", "API key synced from Torn PDA"));
        keyCard.appendChild(el("div", "ttf-muted", "Injected locally by PDA; sent only to api.torn.com."));
      } else if (state.keySource === "local" && !this.editingKey) {
        const top = el("div", "ttf-row");
        top.appendChild(el("div", "ttf-green", state.user ? state.user.name : "Local API key connected"));
        const btns = el("div", "ttf-wrap");
        const swap = el("button", "ttf-btn sm", "Edit");
        swap.type = "button";
        swap.addEventListener("click", () => {
          this.editingKey = true;
          if (this.lastState) this.render(this.lastState);
        });
        const rm = el("button", "ttf-btn sm danger", "Remove");
        rm.type = "button";
        rm.addEventListener("click", () => {
          this.actions.onRemoveApiKey();
          this.feedbackMsg = "API key removed.";
        });
        btns.append(swap, rm);
        top.appendChild(btns);
        keyCard.appendChild(top);
        if (state.user?.moneyOnHand !== void 0) {
          keyCard.appendChild(el("div", "ttf-mono ttf-muted", `Wallet: ${formatMoney(state.user.moneyOnHand)}`));
        }
      } else {
        keyCard.appendChild(el("div", "ttf-muted", this.editingKey ? "Replace local Torn API key" : "Optional Torn API key (Limited recommended)"));
        const keyInput = el("input", "ttf-input");
        keyInput.type = "password";
        keyInput.placeholder = "Paste Torn API key";
        keyInput.autocomplete = "off";
        keyInput.style.marginTop = "5px";
        keyCard.appendChild(keyInput);
        const row = el("div", "ttf-grid2");
        row.style.marginTop = "6px";
        const saveBtn = el("button", "ttf-btn sm primary", "Save key");
        saveBtn.type = "button";
        saveBtn.addEventListener("click", () => {
          if (!keyInput.value.trim()) return;
          this.editingKey = false;
          this.actions.onSaveApiKey(keyInput.value.trim());
          keyInput.value = "";
        });
        row.appendChild(saveBtn);
        if (this.editingKey) {
          const cancel = el("button", "ttf-btn sm", "Cancel");
          cancel.type = "button";
          cancel.addEventListener("click", () => {
            this.editingKey = false;
            if (this.lastState) this.render(this.lastState);
          });
          row.appendChild(cancel);
        }
        keyCard.appendChild(row);
      }
      body.appendChild(keyCard);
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
      window.setTimeout(() => {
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
  function parseRowPrice(row) {
    const priceEl = row.querySelector('[class*="price"], [class*="cost"]');
    const text = (priceEl?.textContent ?? row.textContent ?? "").replace(/,/g, "");
    const m = /\$\s*(\d{2,11})/.exec(text);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  __name(parseRowPrice, "parseRowPrice");
  function applyTravelAgencyBadges(trip, betaMode) {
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
        const bagRev = betaMode && trip.outboundRevenue && trip.outboundRevenue > 0 ? ` \xB7 Bag ${formatMoney(trip.outboundRevenue)}` : "";
        el2.appendChild(
          makeBadge(
            "country",
            `\u2605 +${formatMoney(trip.profitPerHour)}/hr${bagRev}${waitTxt}`,
            "rgba(20,83,45,0.92)",
            "#86efac"
          )
        );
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
    const heading = document.querySelector('h4, h3, [class*="title"]');
    if (heading && !isInsideTornTools(heading) && !heading.querySelector(`[${BADGE_ATTR}="mug-guard"]`)) {
      heading.appendChild(
        makeBadge(
          "mug-guard",
          sellMap.size > 0 ? "Sell first \xB7 15s mug grace" : "Buy fast \xB7 15s mug grace",
          "rgba(120,53,15,0.92)",
          "#fcd34d"
        )
      );
    }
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
      row.style.outline = sellItem ? "1px solid rgba(251,191,36,0.65)" : "1px solid rgba(74,222,128,0.5)";
      row.style.outlineOffset = "-1px";
      row.setAttribute(HIGHLIGHT_ATTR, sellItem ? "sell" : "buy");
      const anchor = row.querySelector('[class*="name"], [class*="title"], strong, b') ?? row;
      if (sellItem) {
        anchor.appendChild(
          makeBadge(
            "sell",
            `1. Sell ${sellItem.qty} \xB7 ${formatMoney(sellItem.revenue)}`,
            "rgba(120,53,15,0.92)",
            "#fcd34d"
          )
        );
      }
      if (buyItem) {
        anchor.appendChild(
          makeBadge(
            "buy",
            `${sellItem ? "2. " : ""}Buy ${buyItem.qty} \xB7 +${formatMoney(buyItem.profit)}`,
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
      }
    }
  }
  __name(applyAbroadShopBadges, "applyAbroadShopBadges");
  function applyOutboundShopBadges(outbound, isItemMarket) {
    if (outbound.length === 0) return;
    const byId = new Map(outbound.map((o) => [o.itemId, o]));
    const rows = document.querySelectorAll('li, tr, [class*="row"], [class*="item"]');
    const seen = /* @__PURE__ */ new Set();
    for (const row of rows) {
      if (isInsideTornTools(row)) continue;
      if (row.querySelectorAll('img[src*="/images/items/"]').length !== 1) continue;
      const itemId = extractItemIdFromImg(row);
      if (!itemId) continue;
      const item = byId.get(itemId);
      if (!item) continue;
      if (isItemMarket && item.isUniqueEquip) {
        const rowPrice = parseRowPrice(row);
        if (rowPrice === null || rowPrice >= item.sellPrice) continue;
        if (row.querySelector(`[${BADGE_ATTR}="uniq-deal"]`)) continue;
        const diff = item.sellPrice - rowPrice;
        row.style.outline = "1px solid rgba(74,222,128,0.55)";
        row.style.outlineOffset = "-1px";
        row.setAttribute(HIGHLIGHT_ATTR, "uniq-deal");
        const anchor2 = row.querySelector('[class*="price"], [class*="name"], strong, b') ?? row;
        anchor2.appendChild(
          makeBadge("uniq-deal", `+${formatMoney(diff)} profit`, "rgba(20,83,45,0.92)", "#86efac")
        );
        continue;
      }
      const dedupeKey = `${itemId}:${isItemMarket ? "mkt" : "city"}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      row.style.outline = "1px solid rgba(251,191,36,0.5)";
      row.style.outlineOffset = "-1px";
      row.setAttribute(HIGHLIGHT_ATTR, "outbound");
      const anchor = row.querySelector('[class*="name"], [class*="title"], strong, b') ?? row;
      const cityHint = !isItemMarket && item.buySource === "city_buy" ? " \xB7 100/d" : "";
      const uniqHint = item.isUniqueEquip ? " \xB7 1\xD7 uniq" : "";
      anchor.appendChild(
        makeBadge(
          "outbound",
          `Out ${item.qty}\xD7 \u2264 ${formatMoney(item.buyPrice)} (+${formatMoney(item.profit)})${cityHint}${uniqHint}`,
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
        applyTravelAgencyBadges(firstTrip, betaMode);
      }
    } else if (betaMode && (url.includes("shops.php") || url.includes("sid=ItemMarket"))) {
      const nextOutbound = plan.trips.find((t) => !t.isCurrentTrip && (t.outboundItems?.length ?? 0) > 0);
      if (nextOutbound?.outboundItems) {
        applyOutboundShopBadges(nextOutbound.outboundItems, url.includes("sid=ItemMarket"));
      }
    }
  }
  __name(syncPageBadges, "syncPageBadges");

  // src/index.ts
  var MARKET_FEED_URL = "https://torn-travel-free.vercel.app/api/market";
  var POLL_MS = 6e4;
  var MARKET_CACHE_MS = 6e4;
  var LISTING_POLL_COOLDOWN_MS = 18e4;
  var MAX_LISTINGS_PER_POLL = 12;
  var DEFAULT_ALERTS = {
    landing: false,
    barsFull: false,
    restockReady: false,
    sound: true,
    vibrate: false,
    notify: false
  };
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
          minStockProbability: 0.75,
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
  function loadAlerts() {
    const raw = storageGet("alerts");
    if (!raw) return { ...DEFAULT_ALERTS };
    try {
      return { ...DEFAULT_ALERTS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_ALERTS };
    }
  }
  __name(loadAlerts, "loadAlerts");
  function loadCachedMarket() {
    const etag = storageGet("marketEtag");
    const raw = storageGet("marketCache");
    if (!raw) return { payload: null, etag };
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        return { payload: parsed, etag };
      }
    } catch {
    }
    return { payload: null, etag: null };
  }
  __name(loadCachedMarket, "loadCachedMarket");
  function bootstrap() {
    const initial = loadSettings();
    let settings = initial.settings;
    const hasSavedSettings = initial.hasSaved;
    let profileAutoApplied = false;
    let betaMode = storageGet("beta") === "1";
    let badgesEnabled = storageGet("badges") !== "0";
    let liquidityFilter = storageGet("liqFilter") || "all";
    let alerts = loadAlerts();
    const cachedBoot = loadCachedMarket();
    let marketFeed = cachedBoot.payload;
    let marketEtag = cachedBoot.etag;
    let etagHit = false;
    let lastMarketFetchMs = 0;
    let user = null;
    let plan = null;
    let marketListingsByItem = {};
    let cityShopLiveStock = void 0;
    let lastCityShopsPollMs = 0;
    let lastListingPollMs = 0;
    let loading = false;
    let errorMessage = null;
    let pollPaused = false;
    let rateLimitUntilMs = 0;
    let badgeRafPending = false;
    const firedAlerts = /* @__PURE__ */ new Set();
    const checkAlerts = /* @__PURE__ */ __name(() => {
      if (!alerts.landing && !alerts.barsFull && !alerts.restockReady) return;
      if (alerts.landing && user?.currentTravel.status === "flying_to" && user.currentTravel.timeLeftMinutes <= 2) {
        const id = `land:${user.currentTravel.countryCode}:${Math.floor(Date.now() / 6e5)}`;
        if (!firedAlerts.has(id)) {
          firedAlerts.add(id);
          triggerOptInAlert(
            `Landing in ${user.currentTravel.countryName ?? "destination"}`,
            `${user.currentTravel.timeLeftMinutes}m left \u2014 open shop & stay inside 15s grace window.`,
            alerts
          );
        }
      }
      if (alerts.barsFull && user?.timing) {
        const eFull = typeof user.timing.energyCurrent === "number" && typeof user.timing.energyMax === "number" && user.timing.energyCurrent >= user.timing.energyMax;
        const nFull = typeof user.timing.nerveCurrent === "number" && typeof user.timing.nerveMax === "number" && user.timing.nerveCurrent >= user.timing.nerveMax;
        if (eFull || nFull) {
          const id = `bar:${eFull ? "e" : ""}${nFull ? "n" : ""}:${Math.floor(Date.now() / 18e5)}`;
          if (!firedAlerts.has(id)) {
            firedAlerts.add(id);
            triggerOptInAlert("Bar full in Torn", eFull && nFull ? "Energy and Nerve are full." : eFull ? "Energy is full." : "Nerve is full.", alerts);
          }
        }
      }
      if (alerts.restockReady && plan?.trips[0] && !plan.trips[0].isCurrentTrip) {
        const first = plan.trips[0];
        if (!first.waitMinutes && first.profit > 0 && first.stockDotColor === "green") {
          const id = `rs:${first.countryCode}:${first.primaryItemId}:${Math.floor(Date.now() / 18e5)}`;
          if (!firedAlerts.has(id)) {
            firedAlerts.add(id);
            triggerOptInAlert("Optimal route ready", `${first.countryName}: +${Math.round(first.profit).toLocaleString()}`, alerts);
          }
        }
      }
    }, "checkAlerts");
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
          demandHourProfile: marketFeed.demandHourProfile ?? null,
          demandDowHourProfile: marketFeed.demandDowHourProfile ?? null,
          ...betaMode && marketFeed.foreignCatalog ? {
            foreignCatalog: marketFeed.foreignCatalog,
            carriedBagItems: user?.bagItems,
            marketListingsByItem,
            cityShopLiveStock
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
        liquidityFilter,
        alerts,
        marketAgeMin,
        etagHit,
        errorMessage,
        loading
      });
      syncPageBadges(plan, betaMode, badgesEnabled);
      checkAlerts();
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
        const res = await httpGetJsonWithEtag(MARKET_FEED_URL, marketEtag);
        if (res.status === 304 && marketFeed) {
          etagHit = true;
          lastMarketFetchMs = Date.now();
          errorMessage = null;
          return;
        }
        if (res.status === 200 && Array.isArray(res.data.items) && res.data.items.length > 0) {
          etagHit = false;
          marketFeed = res.data;
          marketEtag = res.etag;
          lastMarketFetchMs = Date.now();
          errorMessage = null;
          storageSet("marketCache", JSON.stringify(res.data));
          if (res.etag) storageSet("marketEtag", res.etag);
        }
      } catch (err) {
        errorMessage = err instanceof Error ? `Market feed error: ${err.message}` : "Could not reach market feed.";
      }
    }, "refreshMarket");
    const refreshCityShops = /* @__PURE__ */ __name(async (force = false) => {
      const { key } = getActiveApiKey();
      if (!betaMode || !key || document.visibilityState !== "visible") return;
      if (user && user.currentTravel.status !== "in_torn") return;
      if (Date.now() < rateLimitUntilMs) return;
      if (!force && Date.now() - lastCityShopsPollMs < MARKET_CACHE_MS) return;
      lastCityShopsPollMs = Date.now();
      try {
        cityShopLiveStock = await fetchCityShopsLive(key);
      } catch (err) {
        if (err instanceof TornApiError && err.rateLimited) {
          rateLimitUntilMs = Date.now() + 12e4;
        }
      }
    }, "refreshCityShops");
    const refreshUniqueMarketListings = /* @__PURE__ */ __name(async () => {
      const { key } = getActiveApiKey();
      if ((settings.outboundCityOnly ?? true) || !betaMode || !key || !marketFeed?.foreignCatalog || document.visibilityState !== "visible") return;
      if (user && user.currentTravel.status !== "in_torn") return;
      if (Date.now() < rateLimitUntilMs) return;
      if (Date.now() - lastListingPollMs < LISTING_POLL_COOLDOWN_MS) return;
      const includeWeapons = settings.outboundIncludeWeapons ?? false;
      const uniqueIds = [
        ...new Set(
          marketFeed.foreignCatalog.filter((fc) => (includeWeapons || fc.shop_name !== "Arms Dealer") && !fc.is_black_market).filter((fc) => fc.market_price && fc.market_price > 0 && fc.market_price < fc.static_sell_price || fc.lowest_price && fc.lowest_price > 0 && fc.lowest_price < fc.static_sell_price).map((fc) => fc.item_id)
        )
      ].slice(0, MAX_LISTINGS_PER_POLL);
      if (uniqueIds.length === 0) return;
      lastListingPollMs = Date.now();
      const next = { ...marketListingsByItem };
      for (const id of uniqueIds) {
        if (document.visibilityState !== "visible") break;
        try {
          next[id] = await fetchItemMarketListings(key, id);
        } catch (err) {
          if (err instanceof TornApiError && err.rateLimited) {
            rateLimitUntilMs = Date.now() + 12e4;
            break;
          }
        }
        await new Promise((r) => window.setTimeout(r, 150));
      }
      marketListingsByItem = next;
    }, "refreshUniqueMarketListings");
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
      await Promise.all([refreshCityShops(force), refreshUniqueMarketListings()]);
      loading = false;
      computeAndRender();
    }, "refreshAll");
    const hud = new TornTravelHud({
      onUpdateSettings: /* @__PURE__ */ __name((patch) => {
        settings = { ...settings, ...patch, minStockProbability: 0.75 };
        saveSettings(settings);
        computeAndRender();
      }, "onUpdateSettings"),
      onToggleBeta: /* @__PURE__ */ __name(() => {
        betaMode = !betaMode;
        storageSet("beta", betaMode ? "1" : "0");
        computeAndRender();
        if (betaMode) void Promise.all([refreshCityShops(true), refreshUniqueMarketListings()]).then(computeAndRender);
      }, "onToggleBeta"),
      onToggleBadges: /* @__PURE__ */ __name(() => {
        badgesEnabled = !badgesEnabled;
        storageSet("badges", badgesEnabled ? "1" : "0");
        computeAndRender();
      }, "onToggleBadges"),
      onSetLiquidityFilter: /* @__PURE__ */ __name((f) => {
        liquidityFilter = f;
        storageSet("liqFilter", f);
        computeAndRender();
      }, "onSetLiquidityFilter"),
      onUpdateAlerts: /* @__PURE__ */ __name((patch) => {
        alerts = { ...alerts, ...patch };
        storageSet("alerts", JSON.stringify(alerts));
        computeAndRender();
      }, "onUpdateAlerts"),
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
        marketListingsByItem = {};
        cityShopLiveStock = void 0;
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
            minStockProbability: 0.75,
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
    const scheduleBadgeSync = /* @__PURE__ */ __name(() => {
      if (badgeRafPending || document.visibilityState !== "visible") return;
      badgeRafPending = true;
      window.requestAnimationFrame(() => {
        badgeRafPending = false;
        syncPageBadges(plan, betaMode, badgesEnabled);
      });
    }, "scheduleBadgeSync");
    const observer = new MutationObserver((mutations) => {
      const external = mutations.some((m) => {
        const target = m.target;
        if (!target || typeof target.closest !== "function") return false;
        return !target.closest("#ttf-hud-host") && !target.hasAttribute("data-ttf-badge");
      });
      if (external) scheduleBadgeSync();
    });
    const attachObserver = /* @__PURE__ */ __name(() => {
      if (document.visibilityState === "visible") {
        observer.observe(document.body, { childList: true, subtree: true });
      } else {
        observer.disconnect();
      }
    }, "attachObserver");
    attachObserver();
    document.addEventListener("visibilitychange", () => {
      attachObserver();
      if (document.visibilityState === "visible" && Date.now() - lastMarketFetchMs >= 3e4) {
        void refreshAll(false);
      }
    });
    window.addEventListener("hashchange", scheduleBadgeSync);
    window.addEventListener("popstate", scheduleBadgeSync);
  }
  __name(bootstrap, "bootstrap");
  bootstrap();
})();
