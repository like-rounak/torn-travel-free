export type CountryCode =
  | 'mex'
  | 'cay'
  | 'can'
  | 'haw'
  | 'uni'
  | 'arg'
  | 'swi'
  | 'jap'
  | 'chi'
  | 'uae'
  | 'sou';

export type ItemCategory = 'plushie' | 'flower' | 'drug' | 'contraband' | 'other';

export type TravelMethod = 'standard' | 'airstrip' | 'private' | 'business';

export type CompanySpecial = 'none' | 'flowers' | 'plushies';

export type BagMode = 'mixed' | 'single';

export type PriceSource =
  | 'auto'
  | 'city_shop'
  | 'flightclub'
  | 'trader_price'
  | 'bazaar_average'
  | 'market_price'
  | 'lowest_price';

export type ResolvedPriceSource = Exclude<PriceSource, 'auto'> | 'manual';

export type EndLocation = 'torn' | 'abroad';

export type ClockFormat = '12h' | '24h';

export type TimeDisplay = 'local' | 'tct';

export interface CountryInfo {
  code: CountryCode;
  name: string;
  shortName: string;
  tier: 1 | 2 | 3;
  flightMinutes: Record<TravelMethod, number>;
  flightFee: number;
  sortOrder: number;
}

export interface NormalizedStockRow {
  country_code: CountryCode;
  item_id: number;
  item_name: string;
  category: ItemCategory;
  is_contraband: boolean;
  stock: number;
  cost: number;
  source: 'prombot' | 'yata' | 'merged';
  source_updated_at: string | null;
  next_restock_at: string | null;
}

export interface NormalizedMarketPriceRow {
  item_id: number;
  item_name: string;
  market_price: number | null;
  bazaar_average: number | null;
  lowest_price: number | null;
  total_bazaars: number;
}

export interface TravelMarketItem {
  country_code: CountryCode;
  country_name: string;
  country_short_name: string;
  country_tier: 1 | 2 | 3;
  flag_emoji: string;
  standard_min: number;
  airstrip_min: number;
  private_min: number;
  business_min: number;
  flight_fee: number;
  country_sort_order: number;
  item_id: number;
  item_name: string;
  category: ItemCategory;
  is_contraband: boolean;
  stock: number;
  cost: number;
  source: string;
  source_updated_at: string | null;
  next_restock_at: string | null;
  last_changed_at: string;
  stock_updated_at: string;
  market_price: number | null;
  bazaar_average: number | null;
  lowest_price: number | null;
  total_bazaars: number;
  price_updated_at: string | null;
  trader_price?: number | null;
  trader_updated_at?: string | null;
  flightclub_price?: number | null;
  flightclub_updated_at?: string | null;
  city_shop_price?: number | null;
  city_shop_name?: string | null;
  city_shop_updated_at?: string | null;
  market_updated_at?: string | null;
  bazaar_updated_at?: string | null;
  avg_drain_per_min: number;
  avg_restock_qty: number;
  avg_restock_interval_min: number | null;
  last_restock_at: string | null;
  last_sellout_at: string | null;
  predicted_next_restock_at: string | null;
  predicted_sellout_at: string | null;
  restock_samples: number;
  drain_samples: number;
  confidence: number;
  last_restock_qty?: number | null;
  restock_interval_stddev_min?: number | null;
  avg_stock_duration_min?: number | null;
  last_stock_duration_min?: number | null;
  cycle_samples?: number;
  // Prediction Engine v2 (Semi-Markov OOS cooldown, uncensored peak, shadow accuracy)
  oos_cooldown_p20_min?: number | null;
  oos_cooldown_p50_min?: number | null;
  oos_cooldown_p80_min?: number | null;
  oos_cooldown_mad_min?: number | null;
  oos_samples?: number;
  peak_p90_qty?: number | null;
  restock_qty_censored?: boolean;
  model_mae_min?: number | null;
  interval_mae_min?: number | null;
  prombot_mae_min?: number | null;
  prombot_blend_weight?: number;
  weibull_shape_k?: number | null;
  weibull_scale_lam?: number | null;
  conformal_q_low_min?: number | null;
  conformal_q_high_min?: number | null;
  conformal_coverage_pct?: number | null;
  ewma_drain_ratio?: number | null;
}

/** Empirical 7x24 UTC Day-of-Week x Hour demand multipliers (`[0..6][0..23]`). */
export type DemandDowHourProfile = number[][];

export type StockLiquidity = 'instant' | 'fast' | 'moderate' | 'illiquid';
export type StockDotColor = 'green' | 'amber' | 'red';
export type MugRiskLevel = 'safe' | 'low' | 'elevated' | 'high';

export interface TornEventNotice {
  name: string;
  drainImpact: 'moderate' | 'high';
  note: string;
}

export interface DemandHourProfileMap {
  /** Global 24-hour UTC drain multipliers (0..23). */
  global: number[];
  /** Per-country shrunk 24-hour UTC drain multipliers (0..23). */
  byCountry?: Partial<Record<CountryCode, number[]>>;
}

export interface PriceOverride {
  cost?: number;
  sellPrice?: number;
  sellSource?: PriceSource;
}

export interface CurrentTravelState {
  status: 'in_torn' | 'flying_to' | 'in_abroad' | 'returning';
  countryCode: CountryCode | null;
  countryName: string | null;
  timeLeftMinutes: number;
  arrivesAtIso: string | null;
}

export type ReturnBeforeKey = 'drug' | 'medical' | 'booster' | 'oc' | 'rankedWar';

export interface ReturnBeforeRule {
  enabled: boolean;
  leewayMinutes: number;
}

export interface StockForecastPoint {
  offsetMin: number;
  stock: number;
  isRestock?: boolean;
}

export interface AlternativeBagItem {
  itemId: number;
  itemName: string;
  category: ItemCategory;
  qty: number;
  profit: number;
  predictedStockOnLanding: number | null;
  stockProbability?: number;
  stockStatus: EvaluatedMarketItem['stockStatus'];
  forecastSeries: StockForecastPoint[];
}

export type IndicatorKey = ReturnBeforeKey | 'energyFull' | 'nerveFull';

export interface TimelineIndicator {
  key: IndicatorKey;
  label: string;
  atIso: string;
  effectiveAtIso: string;
  offsetMin: number;
  isEnforced: boolean;
}

export interface CarriedBagItem {
  itemId: number;
  itemName: string;
  qty: number;
}

export interface CarriedItemSaleValue {
  itemId: number;
  itemName: string;
  qty: number;
  sellPrice: number;
  revenue: number;
  priceIsLive: boolean;
  shopName: string;
  sellableHere: boolean;
}

export interface DeadlineMarker {
  key: ReturnBeforeKey;
  label: string;
  atIso: string;
  effectiveAtIso: string;
  offsetMin: number;
}

export interface PlayerTimingState {
  drugCooldownSec?: number;
  medicalCooldownSec?: number;
  boosterCooldownSec?: number;
  ocReadyAtIso?: string | null;
  rankedWarStartAtIso?: string | null;
  energyMax?: number;
  energyCurrent?: number;
  energyIncrement?: number;
  energyIntervalSec?: number;
  nerveMax?: number;
  nerveCurrent?: number;
  nerveIncrement?: number;
  nerveIntervalSec?: number;
  isDonator?: boolean;
}

export interface PlannerSettings {
  timeDisplay: TimeDisplay;
  clockFormat: ClockFormat;
  capacity: number;
  companySpecial: CompanySpecial;
  bagMode: BagMode;
  travelMethod: TravelMethod;
  mailingBook: boolean;
  applyMarketTax: boolean;
  deductBctCost: boolean;
  priceSource: PriceSource;
  departureMode: 'now' | 'custom';
  startTimeIso: string | null;
  endTimeIso: string | null;
  transferMinutes: number;
  autoShiftHours: number;
  preferredEndLocation: EndLocation;
  respectAbroadStock: boolean;
  /** Minimum arrival availability probability (0..1) when respectAbroadStock is enabled. Default 0.75 (Conservative). */
  minStockProbability?: number;
  /** Minimum predicted item count required on landing when respectAbroadStock is enabled (default 1000; 0 disables floor). */
  minStockOnLanding?: number;
  allowPausesForRestock: boolean;
  rehabTrip: boolean;
  returnBefore: Record<ReturnBeforeKey, ReturnBeforeRule>;
  wasteEnergyLimit: number | null;
  wasteNerveLimit: number | null;
  showStockPrediction: boolean;
  showAlternativeItem: boolean;
  enabledCategories: Record<ItemCategory, boolean>;
  disabledItemIds: number[];
  enabledCountries: CountryCode[];
  /** Cash currently carried (auto-detected via Limited access API key only). Null = unlimited. */
  cashOnHand: number | null;
  /** Max total cash per subsequent trip from Torn (0 = $0, null = ∞). */
  maxCashPerTrip: number | null;
  /** Max wallet cash to carry abroad on flights (0 = $0 mug-safe, null = ∞). */
  maxCarryFlightCash?: number | null;
  /** When true (BETA default), outbound buys only use Torn City shops with verified stock. */
  outboundCityOnly?: boolean;
  /** When false (BETA default), Arms Dealer weapons & armor are excluded from outbound buys. */
  outboundIncludeWeapons?: boolean;
  blacklistedItemIds: number[];
  /** Outbound-only blacklist (items excluded from packing to sell abroad in BETA mode). */
  blacklistedOutboundItemIds?: number[];
  priceOverrides: Record<number, PriceOverride>;
}

export interface EvaluatedMarketItem {
  key: string;
  item: TravelMarketItem;
  oneWayMinutes: number;
  roundTripMinutes: number;
  effectiveCapacity: number;
  maxAffordableQty: number;
  buyCost: number;
  rawSellPrice: number;
  effectiveSellPrice: number;
  resolvedSellSource?: ResolvedPriceSource;
  unitProfit: number;
  tripProfit: number;
  roiPercent: number;
  profitPerHour: number;
  fitsInWindow: boolean;
  stockStatus: 'in_stock' | 'low_stock' | 'predicted_restock' | 'out_of_stock';
  predictedStockOnLanding: number;
  isBlacklisted: boolean;
  isEnabled: boolean;
}

export interface PlannedBagItem {
  itemId: number;
  itemName: string;
  category: ItemCategory;
  qty: number;
  buyCost: number;
  sellPrice: number;
  totalCost: number;
  profit: number;
  roiPercent: number;
  resolvedSellSource?: ResolvedPriceSource;
  predictedStockOnLanding: number | null;
  usedBonusSlot: boolean;
  stockNote: string | null;
}

export interface PlannedTrip {
  tripNumber: number;
  isCurrentTrip: boolean;
  currentPhase: 'flying_to' | 'in_abroad' | 'returning' | null;
  isRehab: boolean;
  isOneWayEnd: boolean;
  countryCode: CountryCode | null;
  countryName: string;
  items: PlannedBagItem[];
  totalQty: number;
  departAt: string;
  landAbroadAt: string | null;
  returnAt: string | null;
  /** Minutes spent waiting in Torn before departing for a restock (only set when > 0). */
  waitMinutes?: number;
  oneWayMinutes: number;
  durationMinutes: number;
  bctCost: number;
  totalCashNeeded: number;
  profit: number;
  profitPerHour: number;
  roiPercent: number;
  note: string | null;
  outboundItems?: OutboundBagItem[];
  outboundCost?: number;
  outboundRevenue?: number;
  outboundProfit?: number;
  noOutboundReason?: string | null;
  inboundCost?: number;
  inboundProfit?: number;
  /** Cash spent in Torn before departing (outbound buys + BCT; BETA). */
  buyHereCash?: number;
  /** Cash to carry on the flight / keep on hand abroad after outbound sale proceeds (can be 0; BETA). */
  carryFlightCash?: number;
  /** Live sellback valuation of items currently in the player's travel bag for the active trip (BETA). */
  currentCarryItems?: CarriedItemSaleValue[];
  currentCarryRevenue?: number;
  primaryItemId?: number | null;
  predictedStockOnLanding?: number | null;
  worstCaseStockOnLanding?: number | null;
  /** Calibrated arrival probability (0..1) over ±3% flight variance × OOS/drain uncertainty. */
  stockProbability?: number;
  /** Expected profit weighted by stockProbability (`stockProbability * profit`). */
  expectedProfit?: number;
  /** Which forecaster produced this landing estimate. */
  predictionModel?: 'live' | 'semi_markov_oos' | 'semi_markov_drain' | 'ensemble_prombot' | 'legacy_interval';
  /** OOS cooldown quantile band (minutes) for restock transparency. */
  oosCooldownP20Min?: number | null;
  oosCooldownP50Min?: number | null;
  oosCooldownP80Min?: number | null;
  peakP90Qty?: number | null;
  isLiveSnapshot?: boolean;
  predictedStockStatus?: EvaluatedMarketItem['stockStatus'];
  predictedRestockAtIso?: string | null;
  restockIntervalMin?: number | null;
  restockStddevMin?: number | null;
  avgStockDurationMin?: number | null;
  dataAgeMinutes?: number | null;
  forecastSeries?: StockForecastPoint[];
  alternativeItem?: AlternativeBagItem | null;
  stockDotColor?: StockDotColor;
  primaryLiquidity?: StockLiquidity;
  mugRiskLevel?: MugRiskLevel;
  mugRiskNote?: string | null;
  conformalLowMin?: number | null;
  conformalHighMin?: number | null;
  hazardProb?: number | null;
}

export interface TravelPlanResult {
  windowStartIso: string;
  windowEndIso: string;
  effectiveEndIso: string;
  totalWindowMinutes: number;
  maxRoundTripMinutes: number | null;
  deadlines: DeadlineMarker[];
  /** All upcoming player cooldown/bar/war/OC icons within the window (info-only unless enforced). */
  indicators?: TimelineIndicator[];
  /** Active Torn event notice (e.g. Museum Day, Halloweek) when baselines skew. */
  eventNotice?: TornEventNotice | null;
  bctPrice: number;
  trips: PlannedTrip[];
  summary: {
    totalProfit: number;
    totalOutboundProfit?: number;
    totalInboundProfit?: number;
    totalCashTurnover: number;
    peakCashRequired: number;
    totalTrips: number;
    totalItemsBought: number;
    totalFlightMinutes: number;
    idleMinutes: number;
    utilizationPercent: number;
    profitPerHour: number;
    endsAbroad: boolean;
    endLocationLabel: string;
  };
  evaluatedItems: EvaluatedMarketItem[];
}

export type TornKeyTier = 'public' | 'minimal' | 'limited' | 'full';

export interface UserTravelStatus {
  tornId: number;
  name: string;
  level?: number;
  profileImageUrl?: string | null;
  state: string;
  description: string;
  destination: string | null;
  destinationCode: CountryCode | null;
  currentTravel: CurrentTravelState;
  timeLeftSeconds: number;
  hasExactTimer?: boolean;
  arrivesAtIso: string | null;
  departedAtIso: string | null;
  methodType: string | null;
  isTraveling: boolean;
  isAbroad: boolean;
  hasPrivateIsland: boolean;
  moneyOnHand?: number;
  capacityHint?: number;
  bagCapacityBase?: number;
  bagCapacitySpecial?: number;
  bagUsedSlots?: number;
  bagFreeSlots?: number;
  /** In-memory only item IDs currently inside travel inventory (never stored or transmitted raw). */
  bagItemIds?: number[];
  /** In-memory only grouped items currently in travel inventory (for BETA active-flight sell value). */
  bagItems?: CarriedBagItem[];
  companySpecialHint?: CompanySpecial;
  travelMethodHint?: TravelMethod;
  mailingBookHint?: boolean;
  freeBctHint?: boolean;
  accessLevel?: TornKeyTier;
  accessType?: string;
  timing?: PlayerTimingState;
  checkedAtIso: string;
}

export interface MarketListing {
  price: number;
  amount: number;
}

export interface CityShopLiveEntry {
  price: number;
  inStock: number;
  shopName: string;
}

export type CityShopLiveStock = Record<number, CityShopLiveEntry>;

export interface PlannerOptions {
  currentTravel?: CurrentTravelState | null;
  bctPrice?: number;
  timing?: PlayerTimingState | null;
  /** Optional empirical 24-hour UTC diurnal demand multipliers from demand_hour_profile. */
  demandHourProfile?: DemandHourProfileMap | null;
  /** Optional V3 7x24 UTC Day-of-Week x Hour seasonality multipliers from demand_dow_hour_profile. */
  demandDowHourProfile?: DemandDowHourProfile | null;
  /** Optional Travel 2.0 foreign shop catalog enabling outbound two-way trading (BETA). */
  foreignCatalog?: ForeignSellCatalogItem[];
  outboundBuySource?: OutboundBuySource;
  respectCityBuyCap?: boolean;
  /** In-memory carried bag items for valuing what the player can sell abroad on Trip #1 (BETA). */
  carriedBagItems?: CarriedBagItem[];
  /** Live per-listing Torn Item Market prices for outbound buys (fetched only in Torn + active tab). */
  marketListingsByItem?: Record<number, MarketListing[]>;
  /** Live Torn City Shop stock/prices from /v2/torn/cityshops (fetched only in Torn + active tab). */
  cityShopLiveStock?: CityShopLiveStock;
}

export type OutboundBuySource =
  | 'best_bulk'
  | 'bazaar_average'
  | 'market_price'
  | 'lowest_price'
  | 'city_buy';

export interface ForeignSellCatalogItem {
  country_code: CountryCode;
  country_name: string;
  item_id: number;
  item_name: string;
  category: ItemCategory;
  shop_name: string;
  is_black_market: boolean;
  shop_buy_price: number | null;
  static_sell_price: number;
  live_cost: number | null;
  live_stock: number | null;
  market_price: number | null;
  bazaar_average: number | null;
  lowest_price: number | null;
  city_buy_price: number | null;
  city_buy_shop_name: string | null;
  market_updated_at: string | null;
  bazaar_updated_at: string | null;
  catalog_updated_at: string;
}

export interface OutboundBagItem {
  itemId: number;
  itemName: string;
  category: ItemCategory;
  shopName: string;
  isBlackMarket: boolean;
  qty: number;
  buySource: Exclude<OutboundBuySource, 'best_bulk'>;
  buyPrice: number;
  sellPrice: number;
  priceIsLive: boolean;
  totalCost: number;
  totalRevenue: number;
  profit: number;
  /** True when item is an Arms Dealer weapon/armor (unique stat roll per listing). */
  isUniqueEquip?: boolean;
  /** True when Item Market quantity/prices were verified against live Torn v2 listings. */
  listingVerified?: boolean;
  /** True when City Shop price/stock was verified against live Torn v2 /torn/cityshops. */
  cityStockVerified?: boolean;
  /** Live City Shop stock count when verified. */
  cityInStock?: number;
  /** Exact per-unit listing prices summed into totalCost (when verified against live listings). */
  unitPrices?: number[];
}

export interface TwoWayTripOption {
  countryCode: CountryCode;
  countryName: string;
  isActiveTrip: boolean;
  activePhase: 'flying_to' | 'in_abroad' | null;
  oneWayMinutes: number;
  roundTripMinutes: number;
  outboundItems: OutboundBagItem[];
  outboundQty: number;
  outboundCost: number;
  outboundRevenue: number;
  outboundProfit: number;
  noOutboundReason: string | null;
  inboundItems: PlannedBagItem[];
  inboundQty: number;
  inboundCost: number;
  inboundRevenue: number;
  inboundProfit: number;
  bctCost: number;
  /** Cash needed on departure (outbound buys + BCT, plus shortfall if return buys exceed outbound revenue). */
  netCashRequired: number;
  totalProfit: number;
  profitPerHour: number;
}

export interface TwoWayOptions {
  outboundBuySource?: OutboundBuySource;
  respectCityBuyCap?: boolean;
  sortBy?: 'profitPerHour' | 'totalProfit';
  currentTravel?: CurrentTravelState | null;
  bctPrice?: number;
  timing?: PlayerTimingState | null;
  marketListingsByItem?: Record<number, MarketListing[]>;
  cityShopLiveStock?: CityShopLiveStock;
}

export interface TwoWayPlanResult {
  evaluatedAtIso: string;
  outboundBuySource: OutboundBuySource;
  sortBy: 'profitPerHour' | 'totalProfit';
  bctPrice: number;
  maxRoundTripMinutes: number | null;
  best: TwoWayTripOption | null;
  options: TwoWayTripOption[];
}
