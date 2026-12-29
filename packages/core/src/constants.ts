import type { CountryCode, CountryInfo, ItemCategory, PlannerSettings } from './types.js';

export const BCT_ITEM_ID = 396;
export const DEFAULT_BCT_PRICE = 6_180_000;
export const REHAB_BASE_COST = 250_000;
/** Verified on Torn Wiki (Travel): random ±3% variance on all flight durations. */
export const FLIGHT_TIME_VARIANCE = 0.03;
/** Verified Travel 2.0 limit: max 100 of any single item sold back to a foreign shop per trip. */
export const MAX_FOREIGN_SELL_PER_ITEM = 100;
/** Verified Torn City domestic shop limit: 100 items bought per day across Torn City shops. */
export const MAX_CITY_SHOP_BUY_PER_DAY = 100;
/** Travel 2.0 non-packable items returned by v2/torn/items shops[] (Small/Medium/Large Suitcases). */
export const NON_PACKABLE_ITEM_IDS = new Set<number>([419, 420, 421]);
/** Stackable temporary weapons sold by foreign Arms Dealers (uniform stats, safe for bulk buys). */
export const STACKABLE_TEMP_WEAPON_IDS = new Set<number>([
  220, // Grenade
  221, // Stick Grenade
  222, // Flash Grenade
  226, // Smoke Grenade
  229, // Claymore Mine
  239, // Ninja Star
  242, // HEG
  246, // Fireworks
  256, // Tear Gas
  257, // Throwing Knife
]);

/**
 * Primary/Secondary/Melee weapons and Armor sold by Arms Dealers have unique stats/quality,
 * so each market listing must be priced and counted individually (never assumed 29x at lowest price).
 */
export function isUniqueOutboundEquip(entry: { shop_name: string; item_id: number }): boolean {
  return entry.shop_name === 'Arms Dealer' && !STACKABLE_TEMP_WEAPON_IDS.has(entry.item_id);
}

export const COUNTRIES: CountryInfo[] = [
  {
    code: 'mex',
    name: 'Mexico',
    shortName: 'Mexico',
    tier: 1,
    flightMinutes: { standard: 24, airstrip: 17, private: 12, business: 7 },
    flightFee: 100,
    sortOrder: 1,
  },
  {
    code: 'cay',
    name: 'Cayman Islands',
    shortName: 'Cayman',
    tier: 1,
    flightMinutes: { standard: 33, airstrip: 23, private: 17, business: 10 },
    flightFee: 150,
    sortOrder: 2,
  },
  {
    code: 'can',
    name: 'Canada',
    shortName: 'Canada',
    tier: 1,
    flightMinutes: { standard: 39, airstrip: 27, private: 19, business: 12 },
    flightFee: 200,
    sortOrder: 3,
  },
  {
    code: 'haw',
    name: 'Hawaii',
    shortName: 'Hawaii',
    tier: 2,
    flightMinutes: { standard: 127, airstrip: 89, private: 63, business: 38 },
    flightFee: 300,
    sortOrder: 4,
  },
  {
    code: 'uni',
    name: 'United Kingdom',
    shortName: 'UK',
    tier: 2,
    flightMinutes: { standard: 151, airstrip: 106, private: 76, business: 45 },
    flightFee: 400,
    sortOrder: 5,
  },
  {
    code: 'arg',
    name: 'Argentina',
    shortName: 'Argentina',
    tier: 2,
    flightMinutes: { standard: 158, airstrip: 111, private: 79, business: 47 },
    flightFee: 450,
    sortOrder: 6,
  },
  {
    code: 'swi',
    name: 'Switzerland',
    shortName: 'Switzerland',
    tier: 2,
    flightMinutes: { standard: 166, airstrip: 116, private: 83, business: 50 },
    flightFee: 500,
    sortOrder: 7,
  },
  {
    code: 'jap',
    name: 'Japan',
    shortName: 'Japan',
    tier: 3,
    flightMinutes: { standard: 213, airstrip: 149, private: 107, business: 64 },
    flightFee: 650,
    sortOrder: 8,
  },
  {
    code: 'chi',
    name: 'China',
    shortName: 'China',
    tier: 3,
    flightMinutes: { standard: 229, airstrip: 160, private: 115, business: 69 },
    flightFee: 750,
    sortOrder: 9,
  },
  {
    code: 'uae',
    name: 'United Arab Emirates',
    shortName: 'UAE',
    tier: 3,
    flightMinutes: { standard: 257, airstrip: 180, private: 129, business: 77 },
    flightFee: 850,
    sortOrder: 10,
  },
  {
    code: 'sou',
    name: 'South Africa',
    shortName: 'South Africa',
    tier: 3,
    flightMinutes: { standard: 281, airstrip: 197, private: 141, business: 85 },
    flightFee: 1000,
    sortOrder: 11,
  },
];

export const COUNTRY_MAP = new Map<CountryCode, CountryInfo>(
  COUNTRIES.map((c) => [c.code, c]),
);

export const COUNTRY_CODES: CountryCode[] = COUNTRIES.map((c) => c.code);

export const COUNTRY_BY_NAME = new Map<string, CountryInfo>(
  COUNTRIES.map((c) => [c.name.toLowerCase(), c]),
);

export function resolveCountryCode(name: string | null | undefined): CountryCode | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  const exact = COUNTRY_BY_NAME.get(n);
  if (exact) return exact.code;
  if (n.includes('united kingdom') || n === 'uk') return 'uni';
  if (n.includes('united arab') || n === 'uae' || n.includes('dubai')) return 'uae';
  if (n.includes('south africa')) return 'sou';
  if (n.includes('cayman')) return 'cay';
  if (n.includes('mexico')) return 'mex';
  if (n.includes('canada')) return 'can';
  if (n.includes('hawaii')) return 'haw';
  if (n.includes('argentina')) return 'arg';
  if (n.includes('switzerland')) return 'swi';
  if (n.includes('japan')) return 'jap';
  if (n.includes('china')) return 'chi';
  return null;
}

export const PLUSHIE_IDS = new Set([258, 261, 266, 268, 269, 273, 274, 281, 384, 618]);
export const FLOWER_IDS = new Set([260, 263, 264, 267, 271, 272, 276, 277, 282, 385, 435, 617]);
export const DRUG_IDS = new Set([196, 197, 198, 199, 200, 201, 203, 204, 205, 206]);
export const CONTRABAND_IDS = new Set([
  358, 1482, 1483, 1484, 1485, 1486, 1487, 1488, 1489, 1490, 1491, 1492, 1493, 1494, 1495,
  1496, 1497, 1498, 1499, 1500, 1501, 1502, 1503, 1504,
]);

export function classifyItemCategory(itemId: number): ItemCategory {
  if (PLUSHIE_IDS.has(itemId)) return 'plushie';
  if (FLOWER_IDS.has(itemId)) return 'flower';
  if (DRUG_IDS.has(itemId)) return 'drug';
  if (CONTRABAND_IDS.has(itemId)) return 'contraband';
  return 'other';
}

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  plushie: 'Plushies',
  flower: 'Flowers',
  drug: 'Drugs',
  contraband: 'Contraband',
  other: 'Other',
};

export const CATEGORY_ORDER: ItemCategory[] = ['plushie', 'flower', 'drug', 'contraband', 'other'];

export const DEFAULT_PLANNER_SETTINGS: PlannerSettings = {
  timeDisplay: 'local',
  clockFormat: '24h',
  capacity: 10,
  companySpecial: 'none',
  bagMode: 'mixed',
  travelMethod: 'standard',
  mailingBook: false,
  applyMarketTax: true,
  deductBctCost: false,
  priceSource: 'auto',
  departureMode: 'now',
  startTimeIso: null,
  endTimeIso: null,
  transferMinutes: 2,
  autoShiftHours: 12,
  preferredEndLocation: 'abroad',
  respectAbroadStock: true,
  minStockProbability: 0.75,
  minStockOnLanding: 1000,
  allowPausesForRestock: true,
  rehabTrip: false,
  returnBefore: {
    drug: { enabled: false, leewayMinutes: 15 },
    medical: { enabled: false, leewayMinutes: 0 },
    booster: { enabled: false, leewayMinutes: 0 },
    oc: { enabled: false, leewayMinutes: 0 },
    rankedWar: { enabled: false, leewayMinutes: 0 },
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
    other: true,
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
  priceOverrides: {},
};

export const EXTERNAL_APIS = {
  PROMBOT_TRAVEL: 'https://prombot.co.uk:8443/api/travel',
  YATA_TRAVEL: 'https://yata.yt/api/v1/travel/export/',
  WEAV3R_MARKET: 'https://weav3r.dev/api/marketplace',
  FLIGHTCLUB_ITEMS: 'https://tornflight.club/api/items/',
  TORN_EXCHANGE_ALL_BEST: 'https://tornexchange.com/api/all_best_listings',
  TORN_EXCHANGE_ALL_PRICES: 'https://tornexchange.com/api/all_prices',
  TORN_API_V1: 'https://api.torn.com',
  TORN_API_V2: 'https://api.torn.com/v2',
} as const;

export function tornItemImageUrl(itemId: number): string {
  return `https://www.torn.com/images/items/${itemId}/large.png`;
}
