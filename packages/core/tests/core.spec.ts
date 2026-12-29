import { describe, expect, it } from 'vitest';
import {
  COUNTRY_CODES,
  DEFAULT_PLANNER_SETTINGS,
  classifyItemCategory,
  computeAdjustedConfidence,
  computeDeadlines,
  computeMarketFingerprint,
  computeMaxRoundTripMinutes,
  computeStockFingerprint,
  computeTimelineIndicators,
  decryptApiKey,
  encryptApiKey,
  generateStockForecastSeries,
  generateTravelPlan,
  getEffectiveCapacity,
  getOneWayFlightMinutes,
  maskApiKey,
  mergeStockSources,
  normalizeTravelSource,
  normalizeWeav3rPrices,
  parseTornProfileStatus,
  predictStockAtTime,
  predictStockDistributionAtTime,
  DEFAULT_GLOBAL_HOUR_PROFILE,
  resolveCountryCode,
  resolveEffectiveSellPrice,
  snapToQuarterHourUtc,
  solveCountryBag,
  solveCountryOutbound,
  buildOutboundByCountry,
  computeTwoWayTradePlan,
  classifyTripOutcome,
  bucketDataAgeMinutes,
  bucketPredictedStock,
  floorTo15MinUtcIso,
  tornItemImageUrl,
  type ForeignSellCatalogItem,
  type PlayerTimingState,
  type TravelMarketItem,
} from '@torn-travel/core';

const NOW = Date.parse('2026-12-29T10:00:00.000Z');

function makeItem(overrides: Partial<TravelMarketItem> = {}): TravelMarketItem {
  return {
    country_code: 'swi',
    country_name: 'Switzerland',
    country_short_name: 'Switzerland',
    country_tier: 2,
    flag_emoji: '',
    standard_min: 166,
    airstrip_min: 116,
    private_min: 83,
    business_min: 50,
    flight_fee: 0,
    country_sort_order: 6,
    item_id: 273,
    item_name: 'Chamois Plushie',
    category: 'plushie',
    is_contraband: false,
    stock: 500,
    cost: 400,
    source: 'merged',
    source_updated_at: new Date(NOW - 60_000).toISOString(),
    next_restock_at: null,
    last_changed_at: new Date(NOW - 60_000).toISOString(),
    stock_updated_at: new Date(NOW - 60_000).toISOString(),
    market_price: 20_400,
    bazaar_average: null,
    lowest_price: null,
    trader_price: null,
    flightclub_price: null,
    city_shop_price: null,
    total_bazaars: 5,
    price_updated_at: new Date(NOW - 60_000).toISOString(),
    avg_drain_per_min: 1,
    avg_restock_qty: 200,
    avg_restock_interval_min: 180,
    last_restock_at: null,
    last_sellout_at: null,
    predicted_next_restock_at: null,
    predicted_sellout_at: null,
    restock_samples: 10,
    drain_samples: 10,
    confidence: 0.8,
    ...overrides,
  };
}

describe('constants & travel utilities', () => {
  it('resolves country codes, item categories, and image URLs', () => {
    expect(COUNTRY_CODES.length).toBe(11);
    expect(resolveCountryCode('United Kingdom')).toBe('uni');
    expect(resolveCountryCode('Cayman Islands')).toBe('cay');
    expect(resolveCountryCode('Nonexistent')).toBeNull();
    expect(classifyItemCategory(266)).toBe('plushie');
    expect(classifyItemCategory(260)).toBe('flower');
    expect(classifyItemCategory(206)).toBe('drug');
    expect(tornItemImageUrl(206)).toContain('/206/large.png');
  });

  it('applies Mailing Yourself Abroad book (-25%) and floor >= 1m', () => {
    expect(getOneWayFlightMinutes('swi', 'business', false)).toBe(50);
    expect(getOneWayFlightMinutes('swi', 'business', true)).toBe(38);
    expect(() => getOneWayFlightMinutes('zzz' as never, 'business', false)).toThrow(/Unknown country/);
  });

  it('parses Torn perks, suitcases, WLT/PI, BCT, company specials, and level', () => {
    const parsed = parseTornProfileStatus({
      player_id: 3815420,
      name: 'Lithium69',
      level: 50,
      donator: 1,
      property: 'Private Island',
      money_onhand: 500_000,
      status: { state: 'Traveling', description: 'Traveling to Switzerland' },
      travel: { destination: 'Switzerland', time_left: 600, timestamp: 1_800_000_000, method: 'Business' },
      property_perks: ['+ Airstrip'],
      enhancer_perks: ['+ 3 travel items (Large Suitcase)'],
      faction_perks: ['+ 10 travel item capacity'],
      job_perks: ['+ 5 plushie carrying capacity', 'Free business class flights'],
      book_perks: ['Mailing Yourself Abroad: -25% travel time', 'Smuggling for Beginners'],
      cooldowns: { drug: 1200, medical: 300, booster: 600 },
      energy: { current: 50, maximum: 150, increment: 5, interval: 600 },
      nerve: { current: 10, maximum: 55, increment: 1, interval: 300 },
    });
    expect(parsed.level).toBe(50);
    expect(parsed.capacityHint).toBe(38); // 10 + 5 (PI) + 3 (suit) + 10 (fac) + 10 (book)
    expect(parsed.companySpecialHint).toBe('plushies');
    expect(parsed.travelMethodHint).toBe('business');
    expect(parsed.mailingBookHint).toBe(true);
    expect(parsed.freeBctHint).toBe(true);
    expect(parsed.currentTravel.status).toBe('flying_to');
    expect(parsed.currentTravel.countryCode).toBe('swi');
    expect(parsed.timing?.energyMax).toBe(150);

    const returning = parseTornProfileStatus({
      player_id: 1,
      name: 'Back',
      status: { state: 'Traveling', description: 'Returning to Torn from Mexico' },
      travel: { destination: 'Torn', time_left: 300 },
    });
    expect(returning.currentTravel.status).toBe('returning');
    expect(returning.currentTravel.countryCode).toBe('mex');

    const abroad = parseTornProfileStatus({
      player_id: 2,
      name: 'Away',
      status: { state: 'Abroad', description: 'In Japan' },
    });
    expect(abroad.currentTravel.status).toBe('in_abroad');
    expect(abroad.currentTravel.countryCode).toBe('jap');
  });
});

describe('normalizer', () => {
  it('merges Prombot and YATA preferring fresher timestamps and preserving nextRestock', () => {
    const merged = mergeStockSources(
      {
        timestamp: 1000,
        stocks: {
          swi: {
            update: 1000,
            stocks: [{ id: 273, name: 'Chamois', quantity: 100, cost: 400, nextRestock: '2026-12-29T12:00:00.000Z' }],
          },
          bad: { update: 1000, stocks: [{ id: 1, quantity: 1 }] },
        },
      },
      {
        timestamp: 2000,
        stocks: {
          swi: {
            update: 2000,
            stocks: [{ id: 273, name: 'Item #273', quantity: 55, cost: 400 }],
          },
        },
      },
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].source).toBe('merged');
    expect(merged[0].stock).toBe(55);
    expect(merged[0].next_restock_at).toBe('2026-12-29T12:00:00.000Z');
  });

  it('handles empty/invalid payloads in normalizeTravelSource and normalizeWeav3rPrices', () => {
    expect(normalizeTravelSource('prombot', null)).toEqual([]);
    expect(normalizeWeav3rPrices(null)).toEqual([]);
    const prices = normalizeWeav3rPrices({
      items: [
        { item_id: 0, market_price: 10 },
        { item_id: 206, item_name: 'Xanax', market_price: 840000.4, bazaar_average: 835000, lowest_price: 830000, total_bazaars: 12 },
      ],
    });
    expect(prices).toHaveLength(1);
    expect(prices[0].market_price).toBe(840000);
    expect(prices[0].total_bazaars).toBe(12);
  });
});

describe('crypto utilities', () => {
  it('encrypts, decrypts, rejects tampered/short secrets, and masks keys', async () => {
    const secret = 'this-is-a-strong-test-secret-key';
    const enc = await encryptApiKey('AbCdEfGh12345678', secret);
    expect(enc.ciphertext).not.toContain('AbCdEfGh');
    expect(await decryptApiKey(enc, secret)).toBe('AbCdEfGh12345678');
    await expect(decryptApiKey({ ...enc, tag: btoa('0123456789abcdef') }, secret)).rejects.toThrow();
    await expect(encryptApiKey('abc', 'short')).rejects.toThrow(/16 characters/);
    expect(maskApiKey('1234')).toBe('••••');
    expect(maskApiKey('AbCdEf12')).toBe('Ab••••12');
  });
});

describe('telemetry classification', () => {
  it('buckets stock, age, and time intervals and classifies all 4 trip outcomes', () => {
    expect(bucketPredictedStock(null)).toBe('unknown');
    expect(bucketPredictedStock(0)).toBe('0');
    expect(bucketPredictedStock(20)).toBe('1-25');
    expect(bucketPredictedStock(80)).toBe('26-100');
    expect(bucketPredictedStock(300)).toBe('101-500');
    expect(bucketPredictedStock(999)).toBe('500+');
    expect(bucketDataAgeMinutes(-1)).toBe('unknown');
    expect(bucketDataAgeMinutes(1)).toBe('0-2m');
    expect(bucketDataAgeMinutes(4)).toBe('3-5m');
    expect(bucketDataAgeMinutes(12)).toBe('6-15m');
    expect(bucketDataAgeMinutes(25)).toBe('16m+');
    expect(floorTo15MinUtcIso(Date.parse('2026-12-29T10:14:59Z'))).toBe('2026-12-29T10:00:00.000Z');

    const base = {
      countryCode: 'swi' as const,
      suggestedItemId: 273,
      predictedStock: 120,
      dataAgeMin: 3,
      plannerMode: 'classic' as const,
      travelMethod: 'business' as const,
      preTripItemIds: [1],
      startedAtMs: NOW,
    };
    expect(classifyTripOutcome(base, [1, 273], NOW).outcome).toBe('hit');
    expect(classifyTripOutcome(base, [1, 274], NOW).outcome).toBe('miss_replaced');
    expect(classifyTripOutcome(base, [1, 273, 274], NOW).outcome).toBe('partial_split');
    expect(classifyTripOutcome(base, [1], NOW).outcome).toBe('miss_empty');
    // Multiset diff: carrying 2x item 273 outbound and buying 3 more abroad counts as a hit!
    expect(
      classifyTripOutcome({ ...base, preTripItemIds: [273, 273] }, [273, 273, 273, 273, 273], NOW).outcome,
    ).toBe('hit');
  });
});

describe('planner algorithms & forecasting', () => {
  it('snaps to quarter hour and calibrates confidence by CV stability', () => {
    expect(snapToQuarterHourUtc(Date.parse('2026-12-29T10:08:00Z'))).toBe(Date.parse('2026-12-29T10:15:00Z'));
    expect(computeAdjustedConfidence(0, 60, 5)).toBe(0);
    expect(computeAdjustedConfidence(10, 60, null)).toBe(0.5);
    expect(computeAdjustedConfidence(10, 60, 0)).toBe(1);
    expect(computeAdjustedConfidence(10, 60, 60)).toBeLessThan(0.5);
  });

  it('resolves sell prices prioritizing city shop & Flight Club in auto mode and applies 5% market tax', () => {
    const item = makeItem({
      market_price: 100_000,
      city_shop_price: 96_000,
      flightclub_price: 95_000,
      trader_price: 94_000,
      bazaar_average: 92_000,
    });
    expect(resolveEffectiveSellPrice(item, 'auto', true)).toEqual({
      rawPrice: 96_000,
      effectivePrice: 96_000,
      resolvedSource: 'city_shop',
    });
    expect(resolveEffectiveSellPrice(item, 'market_price', true)).toEqual({
      rawPrice: 100_000,
      effectivePrice: 95_000,
      resolvedSource: 'market_price',
    });
    const empty = makeItem({ market_price: null, bazaar_average: null, lowest_price: null, trader_price: null, flightclub_price: null, city_shop_price: null });
    expect(resolveEffectiveSellPrice(empty, 'auto', false).effectivePrice).toBe(0);
  });

  it('predicts sawtooth restock waves and generates sparkline forecast points', () => {
    const item = makeItem({
      stock: 0,
      avg_drain_per_min: 5,
      avg_restock_qty: 200,
      avg_restock_interval_min: 60,
      predicted_next_restock_at: new Date(NOW + 30 * 60_000).toISOString(),
    });
    expect(predictStockAtTime(item, NOW + 15 * 60_000, NOW).status).toBe('out_of_stock');
    expect(predictStockAtTime(item, NOW + 35 * 60_000, NOW).stock).toBe(175);
    const pts = generateStockForecastSeries(item, NOW, NOW + 180 * 60_000, NOW);
    expect(pts.some((p) => p.isRestock && p.stock === 200)).toBe(true);
    expect(generateStockForecastSeries(item, NOW, NOW - 1000, NOW)).toEqual([]);
  });

  it('computes energy/nerve waste limits, deadlines, and all transparent timeline indicators', () => {
    const timing: PlayerTimingState = {
      isDonator: true,
      energyMax: 150,
      energyCurrent: 100,
      energyIncrement: 5,
      energyIntervalSec: 600,
      nerveMax: 55,
      nerveCurrent: 45,
      nerveIncrement: 1,
      nerveIntervalSec: 300,
      drugCooldownSec: 3600,
      medicalCooldownSec: 1800,
      boosterCooldownSec: 5400,
      ocReadyAtIso: new Date(NOW + 2 * 3600_000).toISOString(),
      rankedWarStartAtIso: new Date(NOW + 3 * 3600_000).toISOString(),
    };
    const settings = {
      ...DEFAULT_PLANNER_SETTINGS,
      wasteEnergyLimit: 0,
      wasteNerveLimit: 0,
      returnBefore: {
        ...DEFAULT_PLANNER_SETTINGS.returnBefore,
        drug: { enabled: true, leewayMinutes: -5 },
      },
    };
    expect(computeMaxRoundTripMinutes(settings, timing)).toBe(275); // min(300, 275)
    const deadlines = computeDeadlines(settings, timing, NOW, NOW + 6 * 3600_000);
    expect(deadlines).toHaveLength(1);
    expect(deadlines[0].key).toBe('drug');
    expect(deadlines[0].offsetMin).toBe(55);
    const indicators = computeTimelineIndicators(settings, timing, NOW, NOW + 6 * 3600_000);
    expect(indicators.length).toBeGreaterThanOrEqual(7);
    expect(indicators.find((i) => i.key === 'drug')?.isEnforced).toBe(true);
    expect(indicators.find((i) => i.key === 'medical')?.isEnforced).toBe(false);
    expect(indicators.find((i) => i.key === 'energyFull')).toBeTruthy();
    expect(indicators.find((i) => i.key === 'nerveFull')).toBeTruthy();
  });

  it('guards paused restock departures against both -3% fast and +3% slow flights', () => {
    const items = [
      makeItem({ item_id: 273, cost: 400, market_price: 20_400, stock: 500 }),
      makeItem({
        item_id: 274,
        item_name: 'Panda Plushie',
        cost: 400,
        market_price: 100_400,
        stock: 0,
        avg_drain_per_min: 2,
        avg_restock_qty: 200,
        avg_restock_interval_min: 180,
        predicted_next_restock_at: new Date(NOW + 65 * 60_000).toISOString(),
      }),
    ];
    const plan = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        bagMode: 'single',
        travelMethod: 'business',
        autoShiftHours: 2,
        preferredEndLocation: 'abroad',
        enabledCountries: ['swi'],
        respectAbroadStock: true,
        minStockOnLanding: 0,
        allowPausesForRestock: true,
      },
      NOW,
    );
    const t = plan.trips[0];
    expect(t?.waitMinutes).toBe(17);
    // Earliest possible arrival (-3% of 50m = 48m) must land >= restock tick (65m)
    const departOffset = (Date.parse(t.departAt) - NOW) / 60_000;
    expect(departOffset + 48).toBeGreaterThanOrEqual(65);
    // Latest possible arrival (+3% = 52m) must still have stock > 0
    expect(predictStockAtTime(items[1], Date.parse(t.departAt) + 52 * 60_000, NOW).stock).toBeGreaterThan(0);
  });

  it('handles Flower/Toy Shop +5 bonus slots, mixed-bag knapsack, and rehab trip', () => {
    expect(getEffectiveCapacity(10, 'plushie', 'plushies')).toBe(15);
    expect(getEffectiveCapacity(10, 'flower', 'plushies')).toBe(10);

    const a = makeItem({ item_id: 1, cost: 100_000, market_price: 130_000 });
    const b = makeItem({ item_id: 2, cost: 10_000, market_price: 20_000, category: 'flower' });
    const evals = [a, b].map((item) => ({
      key: `swi:${item.item_id}`,
      item,
      oneWayMinutes: 50,
      roundTripMinutes: 102,
      effectiveCapacity: 10,
      maxAffordableQty: 10,
      buyCost: item.cost,
      rawSellPrice: item.market_price!,
      effectiveSellPrice: item.market_price!,
      resolvedSellSource: 'market_price' as const,
      unitProfit: item.market_price! - item.cost,
      tripProfit: (item.market_price! - item.cost) * 10,
      roiPercent: ((item.market_price! - item.cost) / item.cost) * 100,
      profitPerHour: 1000,
      fitsInWindow: true,
      stockStatus: 'in_stock' as const,
      predictedStockOnLanding: 500,
      isBlacklisted: false,
      isEnabled: true,
    }));
    const bag = solveCountryBag(
      evals.map((evalItem) => ({ evalItem, availableStock: 500, stockNote: null })),
      { ...DEFAULT_PLANNER_SETTINGS, capacity: 10, bagMode: 'mixed', companySpecial: 'flowers' },
      100_000,
    );
    // Spending 100k on 10x item b ($100K profit) beats 1x item a ($30K profit)
    expect(bag.items[0].itemId).toBe(2);
    expect(bag.items[0].qty).toBe(10);
    expect(bag.grossProfit).toBe(100_000);

    const rehabPlan = generateTravelPlan(
      [makeItem({ country_code: 'swi', stock: 500 })],
      { ...DEFAULT_PLANNER_SETTINGS, rehabTrip: true, travelMethod: 'business', autoShiftHours: 4, enabledCountries: ['swi'] },
      NOW,
    );
    expect(rehabPlan.trips[0]?.isRehab).toBe(true);
  });

  it('solves outbound two-way trading respecting daily city buy cap and excluding non-packable items', () => {
    const catalog: ForeignSellCatalogItem[] = [
      {
        country_code: 'uni',
        country_name: 'United Kingdom',
        item_id: 206,
        item_name: 'Xanax',
        category: 'drug',
        shop_name: 'Black Market',
        is_black_market: true,
        shop_buy_price: 900_000,
        static_sell_price: 880_000,
        live_cost: 900_000,
        live_stock: 10,
        market_price: 840_000,
        bazaar_average: 830_000,
        lowest_price: 825_000,
        city_buy_price: 800_000,
        city_buy_shop_name: 'Pharmacy',
        market_updated_at: null,
        bazaar_updated_at: null,
        catalog_updated_at: new Date(NOW).toISOString(),
      },
      {
        country_code: 'uni',
        country_name: 'United Kingdom',
        item_id: 421, // Large Suitcase (non-packable)
        item_name: 'Large Suitcase',
        category: 'other',
        shop_name: 'Shop',
        is_black_market: false,
        shop_buy_price: 100,
        static_sell_price: 500,
        live_cost: null,
        live_stock: null,
        market_price: 100,
        bazaar_average: null,
        lowest_price: null,
        city_buy_price: null,
        city_buy_shop_name: null,
        market_updated_at: null,
        bazaar_updated_at: null,
        catalog_updated_at: new Date(NOW).toISOString(),
      },
    ];
    const nonCitySettings = { ...DEFAULT_PLANNER_SETTINGS, outboundCityOnly: false, outboundIncludeWeapons: true };
    const byCountry = buildOutboundByCountry(catalog, nonCitySettings);
    const leg = solveCountryOutbound(byCountry.get('uni') ?? [], { ...nonCitySettings, capacity: 10 }, 'best_bulk', null, true, 3);
    expect(leg.cityQtyUsed).toBe(3);
    expect(leg.profit).toBe(3 * (900_000 - 800_000));

    const emptyLeg = solveCountryOutbound([], nonCitySettings, 'market_price', null, true);
    expect(emptyLeg.noOutboundReason).toContain('Fly empty');

    // Cash-constrained outbound mixed-bag + all buy source modes + generateTwoWayPlan
    const twoWayCatalog: ForeignSellCatalogItem[] = [
      ...catalog,
      {
        country_code: 'uni',
        country_name: 'United Kingdom',
        item_id: 266,
        item_name: 'Nessie Plushie',
        category: 'plushie',
        shop_name: 'Gift Shop',
        is_black_market: false,
        shop_buy_price: null,
        static_sell_price: 25_000,
        live_cost: null,
        live_stock: null,
        market_price: 15_000,
        bazaar_average: 14_000,
        lowest_price: 13_000,
        city_buy_price: 12_000,
        city_buy_shop_name: 'Bits n Bobs',
        market_updated_at: null,
        bazaar_updated_at: null,
        catalog_updated_at: new Date(NOW).toISOString(),
      },
    ];
    const twoWayByCountry = buildOutboundByCountry(twoWayCatalog, nonCitySettings);
    const constrained = solveCountryOutbound(
      twoWayByCountry.get('uni') ?? [],
      { ...nonCitySettings, capacity: 10, companySpecial: 'plushies' },
      'best_bulk',
      1_650_000,
      true,
      5,
    );
    expect(constrained.items.length).toBeGreaterThanOrEqual(1);
    expect(constrained.totalCost).toBeLessThanOrEqual(1_650_000);

    expect(
      solveCountryOutbound(twoWayByCountry.get('uni') ?? [], nonCitySettings, 'bazaar_average', null, false).profit,
    ).toBeGreaterThan(0);
    expect(
      solveCountryOutbound(twoWayByCountry.get('uni') ?? [], nonCitySettings, 'lowest_price', null, false).profit,
    ).toBeGreaterThan(0);
    expect(
      solveCountryOutbound(twoWayByCountry.get('uni') ?? [], nonCitySettings, 'city_buy', null, true, 2).cityQtyUsed,
    ).toBe(2);
    expect(
      solveCountryOutbound(twoWayByCountry.get('uni') ?? [], nonCitySettings, 'market_price', 1, true).noOutboundReason,
    ).toContain('insufficient cash');

    const inboundUni = [
      makeItem({
        country_code: 'uni',
        country_name: 'United Kingdom',
        country_short_name: 'UK',
        item_id: 266,
        item_name: 'Nessie Plushie',
        cost: 200,
        market_price: 40_000,
        stock: 500,
      }),
    ];
    const twoWayPlan = computeTwoWayTradePlan(
      inboundUni,
      twoWayCatalog,
      { ...nonCitySettings, capacity: 10, travelMethod: 'business', enabledCountries: ['uni'], autoShiftHours: 4 },
      NOW,
      { outboundBuySource: 'best_bulk', respectCityBuyCap: true },
    );
    expect(twoWayPlan.options.length).toBe(1);
    expect(twoWayPlan.options[0].outboundProfit).toBeGreaterThan(0);
    expect(twoWayPlan.options[0].totalProfit).toBeGreaterThan(twoWayPlan.options[0].inboundProfit);
  });
});

describe('Prediction Engine v2 (Semi-Markov OOS, diurnal curve, quadrature EV & anti-flicker)', () => {
  it('prefers positive stock on near-simultaneous 0 vs >0 source flicker and computes deterministic fingerprints', () => {
    const merged = mergeStockSources(
      { timestamp: 1000, stocks: { sou: { update: 1000, stocks: [{ id: 281, name: 'Lion Plushie', quantity: 0, cost: 400 }] } } },
      { timestamp: 1010, stocks: { sou: { update: 1010, stocks: [{ id: 281, name: 'Lion Plushie', quantity: 1800, cost: 400 }] } } },
    );
    expect(merged[0].stock).toBe(1800);
    const mergedRev = mergeStockSources(
      { timestamp: 1010, stocks: { sou: { update: 1010, stocks: [{ id: 281, name: 'Lion Plushie', quantity: 0, cost: 400 }] } } },
      { timestamp: 1000, stocks: { sou: { update: 1000, stocks: [{ id: 281, name: 'Lion Plushie', quantity: 1800, cost: 400 }] } } },
    );
    expect(mergedRev[0].stock).toBe(1800);

    const fp1 = computeStockFingerprint(merged);
    const fp2 = computeStockFingerprint(mergedRev);
    expect(fp1).toBe(fp2);
    expect(fp1).toMatch(/^[0-9a-f]{8}$/);
    const mfp = computeMarketFingerprint([
      { item_id: 281, item_name: 'Lion', market_price: 59000, bazaar_average: 58000, lowest_price: 57500, total_bazaars: 5 },
    ]);
    expect(mfp).toMatch(/^[0-9a-f]{8}$/);
  });

  it('uses sellout + OOS cooldown quantiles without quarter-hour rounding and applies diurnal multipliers', () => {
    expect(DEFAULT_PLANNER_SETTINGS.minStockProbability).toBe(0.75);
    expect(DEFAULT_GLOBAL_HOUR_PROFILE).toHaveLength(24);
    expect(DEFAULT_GLOBAL_HOUR_PROFILE[0]).toBeGreaterThan(DEFAULT_GLOBAL_HOUR_PROFILE[5]);

    const selloutAt = Date.parse('2026-12-29T10:02:00.000Z');
    const nowV2 = Date.parse('2026-12-29T10:10:00.000Z');
    const lion = makeItem({
      country_code: 'sou',
      item_id: 281,
      item_name: 'Lion Plushie',
      stock: 0,
      last_sellout_at: new Date(selloutAt).toISOString(),
      oos_cooldown_p20_min: 14,
      oos_cooldown_p50_min: 15,
      oos_cooldown_p80_min: 17,
      oos_cooldown_mad_min: 1.2,
      peak_p90_qty: 2450,
      avg_drain_per_min: 50,
      predicted_next_restock_at: null,
    });

    // Restock p50 should be EXACTLY 10:17 (10:02 + 15m), NOT snapped to 10:15!
    const earlyDist = predictStockDistributionAtTime(lion, selloutAt + 14 * 60_000, 10, nowV2, 10);
    const safeDist = predictStockDistributionAtTime(lion, selloutAt + 20 * 60_000, 10, nowV2, 10);
    expect(earlyDist.nextRestockMs).toBe(selloutAt + 15 * 60_000);
    expect(earlyDist.predictionModel).toBe('semi_markov_oos');
    expect(safeDist.probability).toBeGreaterThanOrEqual(0.75);
    expect(safeDist.probability).toBeGreaterThan(earlyDist.probability);
    expect(safeDist.stock).toBeGreaterThan(2000);

    // Diurnal drain difference: 00:00 UTC drains faster than 05:00 UTC
    const peakStart = Date.parse('2026-12-29T00:00:00.000Z');
    const quietStart = Date.parse('2026-12-29T05:00:00.000Z');
    const active = makeItem({ stock: 2000, avg_drain_per_min: 20, predicted_next_restock_at: null });
    const afterPeak = predictStockDistributionAtTime(active, peakStart + 30 * 60_000, 10, peakStart, 10, { global: DEFAULT_GLOBAL_HOUR_PROFILE });
    const afterQuiet = predictStockDistributionAtTime(active, quietStart + 30 * 60_000, 10, quietStart, 10, { global: DEFAULT_GLOBAL_HOUR_PROFILE });
    expect(afterPeak.stock).toBeLessThan(afterQuiet.stock);
  });

  it('includes shadow MAE penalty in computeAdjustedConfidence and populates stockProbability on trips', () => {
    expect(computeAdjustedConfidence(10, 60, 0, 2)).toBeGreaterThan(computeAdjustedConfidence(10, 60, 0, 25));
    const plan = generateTravelPlan(
      [makeItem({ stock: 2000, avg_drain_per_min: 1, oos_cooldown_p20_min: 14, oos_cooldown_p50_min: 15, oos_cooldown_p80_min: 17, peak_p90_qty: 2450 })],
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', autoShiftHours: 4, enabledCountries: ['swi'], capacity: 10 },
      NOW,
      { demandHourProfile: { global: DEFAULT_GLOBAL_HOUR_PROFILE } },
    );
    expect(plan.trips[0]?.stockProbability).toBeGreaterThanOrEqual(0.75);
    expect(plan.trips[0]?.expectedProfit).toBeGreaterThan(0);
    expect(plan.trips[0]?.peakP90Qty).toBe(2450);
  });
});

describe('outbound blacklist & fly-with-cash slider caps ($0 to ∞)', () => {
  const catalogWithXanax: ForeignSellCatalogItem[] = [
    {
      country_code: 'swi',
      country_name: 'Switzerland',
      item_id: 206,
      item_name: 'Xanax',
      category: 'drug',
      shop_name: 'Black Market',
      is_black_market: true,
      shop_buy_price: 900_000,
      static_sell_price: 880_000,
      live_cost: 900_000,
      live_stock: 10,
      market_price: 830_000,
      bazaar_average: 825_000,
      lowest_price: 820_000,
      city_buy_price: null,
      city_buy_shop_name: null,
      market_updated_at: null,
      bazaar_updated_at: null,
      catalog_updated_at: new Date(NOW).toISOString(),
    },
  ];

  it('blacklists outbound items independently from inbound items', () => {
    const out = buildOutboundByCountry(catalogWithXanax, {
      ...DEFAULT_PLANNER_SETTINGS,
      blacklistedOutboundItemIds: [206],
    });
    expect(out.get('swi') ?? []).toEqual([]);

    // Inbound-only blacklist must NOT hide the item from outbound packing
    const outKeep = buildOutboundByCountry(catalogWithXanax, {
      ...DEFAULT_PLANNER_SETTINGS,
      blacklistedItemIds: [206],
      blacklistedOutboundItemIds: [],
    });
    expect(outKeep.get('swi')?.map((i) => i.item_id)).toEqual([206]);
  });

  it('supports $0 and capped maxCarryFlightCash in classic and BETA modes', () => {
    const inbound = [makeItem({ country_code: 'swi', item_id: 273, cost: 400, market_price: 20_400, stock: 500 })];

    // Classic mode with maxCarryFlightCash = 0 cannot buy abroad
    const classicZero = generateTravelPlan(
      inbound,
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', autoShiftHours: 4, enabledCountries: ['swi'], maxCashPerTrip: 10_000_000, maxCarryFlightCash: 0 },
      NOW,
    );
    expect(classicZero.trips).toEqual([]);

    // Classic mode with maxCashPerTrip = 0 produces clean empty plan
    const maxZero = generateTravelPlan(
      inbound,
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', autoShiftHours: 4, enabledCountries: ['swi'], maxCashPerTrip: 0 },
      NOW,
    );
    expect(maxZero.trips).toEqual([]);

    // BETA mode with maxCarryFlightCash = 0 STILL packs outbound in Torn and flies with $0 mug-safe!
    const betaZeroFly = generateTravelPlan(
      inbound,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 10,
        travelMethod: 'business',
        autoShiftHours: 4,
        enabledCountries: ['swi'],
        maxCashPerTrip: 10_000_000,
        maxCarryFlightCash: 0,
        minStockOnLanding: 0,
        outboundCityOnly: false,
      },
      NOW,
      { foreignCatalog: catalogWithXanax, outboundBuySource: 'best_bulk' },
    );
    expect(betaZeroFly.trips.length).toBeGreaterThanOrEqual(1);
    expect(betaZeroFly.trips[0].outboundItems?.length).toBe(1);
    expect(betaZeroFly.trips[0].carryFlightCash).toBe(0);
    expect(betaZeroFly.trips[0].items.length).toBe(1);

    // computeTwoWayTradePlan also enforces maxCarryFlightCash cap
    const expensiveInbound = [makeItem({ country_code: 'swi', item_id: 273, cost: 1_000_000, market_price: 1_200_000, stock: 500 })];
    const twoWayCapped = computeTwoWayTradePlan(
      expensiveInbound,
      catalogWithXanax,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 10,
        travelMethod: 'business',
        enabledCountries: ['swi'],
        maxCashPerTrip: null,
        maxCarryFlightCash: 0,
        outboundCityOnly: false,
      },
      NOW,
    );
    const swi = twoWayCapped.options[0];
    // Outbound sells 10x Xanax for 9M, so max affordable return items at 1M each is 9 (0 extra wallet cash carried!)
    expect(swi.outboundRevenue).toBe(9_000_000);
    expect(swi.inboundQty).toBe(9);
  });

  it('defaults minStockOnLanding to 1000 and filters low-stock predicted trips while keeping near-landing live snapshots', () => {
    expect(DEFAULT_PLANNER_SETTINGS.minStockOnLanding).toBe(1000);

    const low = makeItem({ country_code: 'swi', item_id: 274, item_name: 'Panda Plushie', stock: 500, avg_drain_per_min: 0, cost: 400, market_price: 90_000 });
    const high = makeItem({ country_code: 'swi', item_id: 273, item_name: 'Chamois Plushie', stock: 1200, avg_drain_per_min: 0, cost: 400, market_price: 20_000 });

    const withDefault1000 = generateTravelPlan(
      [low, high],
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', autoShiftHours: 4, enabledCountries: ['swi'] },
      NOW,
    );
    expect(withDefault1000.trips[0]?.items[0]?.itemId).toBe(273);

    const withZeroMin = generateTravelPlan(
      [low, high],
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', autoShiftHours: 4, enabledCountries: ['swi'], minStockOnLanding: 0 },
      NOW,
    );
    expect(withZeroMin.trips[0]?.items[0]?.itemId).toBe(274);

    // Near-landing live snapshot (<=10m) still surfaces live stock even when below minStockOnLanding
    const liveNearLanding = generateTravelPlan(
      [low],
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', autoShiftHours: 4, enabledCountries: ['swi'] },
      NOW,
      {
        currentTravel: {
          status: 'flying_to',
          countryCode: 'swi',
          countryName: 'Switzerland',
          timeLeftMinutes: 5,
          arrivesAtIso: new Date(NOW + 5 * 60_000).toISOString(),
        },
      },
    );
    expect(liveNearLanding.trips[0]?.isLiveSnapshot).toBe(true);
    expect(liveNearLanding.trips[0]?.items[0]?.itemId).toBe(274);
  });

  it('strictly enforces >=75% availability floor even if stale settings pass 0.5 and stays stable across all travel phases', () => {
    const risky = makeItem({
      country_code: 'swi',
      item_id: 274,
      item_name: 'Panda Plushie',
      stock: 0,
      last_sellout_at: new Date(NOW).toISOString(),
      oos_cooldown_p20_min: 35,
      oos_cooldown_p50_min: 50,
      oos_cooldown_p80_min: 80,
      peak_p90_qty: 2000,
      avg_drain_per_min: 10,
      cost: 400,
      market_price: 90_000,
    });
    // At 50m (p50 restock), probability is ~0.5 — MUST be blocked by hardcoded 0.75 floor even when caller passes 0.5!
    const blocked = generateTravelPlan(
      [risky],
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 10,
        travelMethod: 'business',
        autoShiftHours: 2,
        enabledCountries: ['swi'],
        minStockProbability: 0.5,
        minStockOnLanding: 0,
        allowPausesForRestock: false,
      },
      NOW,
    );
    expect(blocked.trips).toEqual([]);

    const steady = makeItem({ country_code: 'swi', item_id: 273, stock: 2500, avg_drain_per_min: 1, cost: 400, market_price: 20_400 });
    const phases = [
      { status: 'in_torn' as const, countryCode: null, countryName: null, timeLeftMinutes: 0, arrivesAtIso: null },
      { status: 'flying_to' as const, countryCode: 'swi' as const, countryName: 'Switzerland', timeLeftMinutes: 25, arrivesAtIso: new Date(NOW + 25 * 60_000).toISOString() },
      { status: 'flying_to' as const, countryCode: 'swi' as const, countryName: 'Switzerland', timeLeftMinutes: 5, arrivesAtIso: new Date(NOW + 5 * 60_000).toISOString() },
      { status: 'in_abroad' as const, countryCode: 'swi' as const, countryName: 'Switzerland', timeLeftMinutes: 0, arrivesAtIso: null },
      { status: 'returning' as const, countryCode: 'swi' as const, countryName: 'Switzerland', timeLeftMinutes: 15, arrivesAtIso: new Date(NOW + 15 * 60_000).toISOString() },
    ];
    for (const currentTravel of phases) {
      for (const allowPausesForRestock of [false, true]) {
        for (const beta of [false, true]) {
          const p = generateTravelPlan(
            [steady, risky],
            {
              ...DEFAULT_PLANNER_SETTINGS,
              capacity: 15,
              travelMethod: 'business',
              autoShiftHours: 6,
              enabledCountries: ['swi'],
              allowPausesForRestock,
              rehabTrip: beta,
              maxCashPerTrip: beta ? 5_000_000 : null,
              maxCarryFlightCash: beta ? 0 : null,
            },
            NOW,
            {
              currentTravel,
              foreignCatalog: beta ? catalogWithXanax : undefined,
              carriedBagItems: beta && currentTravel.status === 'flying_to' ? [{ itemId: 206, itemName: 'Xanax', qty: 2 }] : undefined,
            },
          );
          expect(Number.isFinite(p.summary.totalProfit)).toBe(true);
          expect(Number.isFinite(p.summary.profitPerHour)).toBe(true);
        }
      }
    }
  });

  it('fills long pauses with profitable nearby round trips and protects BCT, stock & city buy limits', () => {
    const countries = [
      { cc: 'mex' as const, name: 'Mexico', tier: 1 as const, s: 24, a: 17, p: 12, b: 7, id: 258, profit: 5_000 },
      { cc: 'cay' as const, name: 'Cayman Islands', tier: 1 as const, s: 33, a: 23, p: 17, b: 10, id: 618, profit: 8_000 },
      { cc: 'can' as const, name: 'Canada', tier: 1 as const, s: 39, a: 27, p: 19, b: 12, id: 261, profit: 22_000 },
      { cc: 'haw' as const, name: 'Hawaii', tier: 2 as const, s: 127, a: 89, p: 63, b: 38, id: 264, profit: 14_000 },
      { cc: 'uni' as const, name: 'United Kingdom', tier: 2 as const, s: 151, a: 106, p: 76, b: 45, id: 266, profit: 18_000 },
      { cc: 'arg' as const, name: 'Argentina', tier: 2 as const, s: 158, a: 111, p: 79, b: 47, id: 269, profit: 16_000 },
      { cc: 'swi' as const, name: 'Switzerland', tier: 2 as const, s: 166, a: 116, p: 83, b: 50, id: 273, profit: 20_000 },
      { cc: 'chi' as const, name: 'China', tier: 3 as const, s: 229, a: 160, p: 115, b: 69, id: 274, profit: 21_000 },
      { cc: 'uae' as const, name: 'United Arab Emirates', tier: 3 as const, s: 257, a: 180, p: 129, b: 77, id: 384, profit: 23_000 },
      { cc: 'sou' as const, name: 'South Africa', tier: 3 as const, s: 281, a: 197, p: 141, b: 85, id: 281, profit: 24_000 },
    ];
    const makeAll = (japWaveOffsetMin: number, mexStock = 4000, mexRestockOffsetMin: number | null = null): TravelMarketItem[] => [
      ...countries.map((c) =>
        makeItem({
          country_code: c.cc,
          country_name: c.name,
          country_short_name: c.name,
          country_tier: c.tier,
          standard_min: c.s,
          airstrip_min: c.a,
          private_min: c.p,
          business_min: c.b,
          item_id: c.id,
          item_name: `Item ${c.id}`,
          category: 'plushie',
          stock: c.cc === 'mex' && mexRestockOffsetMin !== null ? 0 : c.cc === 'mex' ? mexStock : 4000,
          cost: 1000,
          market_price: 1000 + c.profit,
          avg_drain_per_min: c.cc === 'mex' && mexRestockOffsetMin !== null ? 2 : 0,
          avg_restock_qty: c.cc === 'mex' && mexRestockOffsetMin !== null ? 2000 : null,
          avg_restock_interval_min: c.cc === 'mex' && mexRestockOffsetMin !== null ? 180 : null,
          predicted_next_restock_at:
            c.cc === 'mex' && mexRestockOffsetMin !== null
              ? new Date(NOW + mexRestockOffsetMin * 60_000).toISOString()
              : null,
        }),
      ),
      makeItem({
        country_code: 'jap',
        country_name: 'Japan',
        country_short_name: 'Japan',
        country_tier: 3,
        standard_min: 213,
        airstrip_min: 149,
        private_min: 107,
        business_min: 64,
        item_id: 206,
        item_name: 'Xanax',
        category: 'drug',
        stock: 0,
        cost: 700_000,
        market_price: 873_000,
        avg_drain_per_min: 100,
        avg_restock_qty: 2200,
        avg_restock_interval_min: 390,
        predicted_next_restock_at: new Date(NOW + (japWaveOffsetMin + 149) * 60_000).toISOString(),
      }),
    ];

    // 1. 11-country Airstrip plan leaves zero pauses >= 36m (Mexico RT)
    const crowded = generateTravelPlan(
      makeAll(66),
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'airstrip',
        autoShiftHours: 12,
        preferredEndLocation: 'abroad',
        enabledCountries: [...countries.map((c) => c.cc), 'jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      NOW,
    );
    for (const t of crowded.trips) {
      expect(t.waitMinutes ?? 0).toBeLessThan(36);
    }

    // 2. BETA mode with crowded 11-country + city_buy catalog keeps city buys within cap
    const cityCatalog = countries.slice(0, 3).map((c) => ({
      country_code: c.cc,
      country_name: c.name,
      item_id: 1000 + c.id,
      item_name: `CityItem ${c.id}`,
      category: 'other' as const,
      shop_name: 'General Store',
      is_black_market: false,
      shop_buy_price: 10_000,
      static_sell_price: 15_000,
      live_cost: null,
      live_stock: null,
      market_price: 20_000,
      bazaar_average: 20_000,
      lowest_price: 20_000,
      city_buy_price: 10_000,
      city_buy_shop_name: 'Bits n Bobs',
      market_updated_at: null,
      bazaar_updated_at: null,
      catalog_updated_at: new Date(NOW).toISOString(),
    }));
    const betaPlan = generateTravelPlan(
      makeAll(66),
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'airstrip',
        autoShiftHours: 12,
        preferredEndLocation: 'abroad',
        enabledCountries: [...countries.map((c) => c.cc), 'jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      NOW,
      { foreignCatalog: cityCatalog, outboundBuySource: 'city_buy', respectCityBuyCap: true },
    );
    const totalCityUsed = betaPlan.trips.reduce(
      (s, t) => s + (t.outboundItems ?? []).reduce((a, i) => a + (i.buySource === 'city_buy' ? i.qty : 0), 0),
      0,
    );
    expect(totalCityUsed).toBeLessThanOrEqual(100);

    // 3. Restock-aligned filler inside a pause + no overlapping departures
    const delayed = generateTravelPlan(
      makeAll(66, 0, 27),
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'airstrip',
        autoShiftHours: 8,
        preferredEndLocation: 'abroad',
        enabledCountries: ['mex', 'jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      NOW,
    );
    expect(delayed.trips[0]?.countryCode).toBe('mex');
    for (let i = 1; i < delayed.trips.length; i++) {
      const prevEnd = Date.parse(delayed.trips[i - 1].returnAt!) + 2 * 60_000;
      expect(Date.parse(delayed.trips[i].departAt)).toBeGreaterThanOrEqual(prevEnd);
    }

    // 4. BCT cost skips unprofitable filler
    const bctSkipped = generateTravelPlan(
      makeAll(60),
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'business',
        deductBctCost: true,
        autoShiftHours: 4,
        preferredEndLocation: 'abroad',
        enabledCountries: ['mex', 'jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      NOW,
    );
    expect(bctSkipped.trips.filter((t) => t.countryCode === 'mex')).toHaveLength(0);
  });

  it('defaults market tax and pause-filling ON and safely validates Torn profile_image URLs', () => {
    expect(DEFAULT_PLANNER_SETTINGS.applyMarketTax).toBe(true);
    expect(DEFAULT_PLANNER_SETTINGS.allowPausesForRestock).toBe(true);

    const valid = parseTornProfileStatus({
      player_id: 3815420,
      name: 'Lithium69',
      profile_image: 'https://profileimages.torn.com/3815420-abc.png',
      status: { state: 'Okay' },
    });
    expect(valid.profileImageUrl).toBe('https://profileimages.torn.com/3815420-abc.png');

    const badHost = parseTornProfileStatus({
      player_id: 1,
      name: 'Evil',
      profile_image: 'https://evil.example/avatar.png',
      status: { state: 'Okay' },
    });
    expect(badHost.profileImageUrl).toBeNull();

    const badScheme = parseTornProfileStatus({
      player_id: 1,
      name: 'Http',
      profile_image: 'http://profileimages.torn.com/1.png',
      status: { state: 'Okay' },
    });
    expect(badScheme.profileImageUrl).toBeNull();
  });

  it('caps unique Arms Dealer weapons/armor to 1x without live listings, prices individual listings when verified, and keeps temp weapons stackable', () => {
    const axe = {
      country_code: 'mex' as const,
      country_name: 'Mexico',
      item_id: 8,
      item_name: 'Axe',
      category: 'other' as const,
      shop_name: 'Arms Dealer',
      is_black_market: false,
      shop_buy_price: 4_200,
      static_sell_price: 3_150,
      live_cost: null,
      live_stock: null,
      market_price: 2_600,
      bazaar_average: 2_700,
      lowest_price: 2_500,
      city_buy_price: null,
      city_buy_shop_name: null,
      market_updated_at: null,
      bazaar_updated_at: null,
      catalog_updated_at: new Date(NOW).toISOString(),
    };
    const grenade = {
      ...axe,
      item_id: 220, // Stackable temporary weapon
      item_name: 'Grenade',
      static_sell_price: 7_500,
      market_price: 6_900,
      bazaar_average: 7_000,
      lowest_price: 6_800,
    };

    const marketSettings = {
      ...DEFAULT_PLANNER_SETTINGS,
      capacity: 29,
      outboundCityOnly: false,
      outboundIncludeWeapons: true,
    };
    // 1. Without live listings: Axe capped strictly to 1x (flagged isUniqueEquip + !listingVerified); Grenade stays bulk 29x when on bazaar_average!
    const fallback = solveCountryOutbound([axe], marketSettings, 'best_bulk', null, true);
    expect(fallback.items).toHaveLength(1);
    expect(fallback.items[0].qty).toBe(1);
    expect(fallback.items[0].isUniqueEquip).toBe(true);
    expect(fallback.items[0].listingVerified).toBe(false);

    const tempBulk = solveCountryOutbound([grenade], marketSettings, 'bazaar_average', null, true);
    expect(tempBulk.items[0].qty).toBe(29);
    expect(tempBulk.items[0].isUniqueEquip).toBeUndefined();

    // 2. With live Item Market listings: picks ONLY the 2 profitable listings ($2,500 and $2,950), skipping $3,400 (loss)!
    const verified = solveCountryOutbound(
      [axe],
      marketSettings,
      'best_bulk',
      null,
      true,
      100,
      {
        8: [
          { price: 2_950, amount: 1 },
          { price: 3_400, amount: 5 },
          { price: 2_500, amount: 1 },
        ],
      },
    );
    expect(verified.items).toHaveLength(1);
    expect(verified.items[0].qty).toBe(2);
    expect(verified.items[0].listingVerified).toBe(true);
    expect(verified.items[0].unitPrices).toEqual([2_500, 2_950]);
    expect(verified.items[0].totalCost).toBe(5_450);
    expect(verified.items[0].profit).toBe(2 * 3_150 - 5_450);

    // 3. Respects cash budget per individual unit price ($3,000 buys only the $2,500 Axe, not the $2,950 one)
    const tightCash = solveCountryOutbound(
      [axe],
      marketSettings,
      'best_bulk',
      3_000,
      true,
      100,
      { 8: [{ price: 2_500, amount: 1 }, { price: 2_950, amount: 1 }] },
    );
    expect(tightCash.items[0].qty).toBe(1);
    expect(tightCash.items[0].totalCost).toBe(2_500);

    // 4. Zero profitable live listings -> skips item completely instead of trusting stale average!
    const noneProfitable = solveCountryOutbound(
      [axe],
      marketSettings,
      'best_bulk',
      null,
      true,
      100,
      { 8: [{ price: 3_500, amount: 10 }] },
    );
    expect(noneProfitable.items).toHaveLength(0);
  });

  it('simulates Trench Coat 1x market equalization, outboundCityOnly (default ON) with live /v2/torn/cityshops, and outboundIncludeWeapons (default OFF)', () => {
    const trenchCoat: ForeignSellCatalogItem = {
      country_code: 'mex',
      country_name: 'Mexico',
      item_id: 107,
      item_name: 'Trench Coat',
      category: 'other',
      shop_name: 'General Store',
      is_black_market: false,
      shop_buy_price: null,
      static_sell_price: 375_000,
      live_cost: null,
      live_stock: null,
      market_price: 372_318,
      bazaar_average: 374_241,
      lowest_price: 370_000,
      city_buy_price: null,
      city_buy_shop_name: null,
      market_updated_at: null,
      bazaar_updated_at: null,
      catalog_updated_at: new Date(NOW).toISOString(),
    };
    const axe: ForeignSellCatalogItem = {
      ...trenchCoat,
      item_id: 8,
      item_name: 'Axe',
      shop_name: 'Arms Dealer',
      static_sell_price: 3_150,
      market_price: 2_600,
    };

    // 1. Default settings (outboundCityOnly=true, outboundIncludeWeapons=false):
    //    No API key -> honest prompt asking for API key (Public), excludes Trench Coat market & Axe weapons!
    expect(DEFAULT_PLANNER_SETTINGS.outboundCityOnly).toBe(true);
    expect(DEFAULT_PLANNER_SETTINGS.outboundIncludeWeapons).toBe(false);
    const noKeyCity = solveCountryOutbound([trenchCoat, axe], DEFAULT_PLANNER_SETTINGS, 'best_bulk', null, true);
    expect(noKeyCity.items).toHaveLength(0);
    expect(noKeyCity.noOutboundReason).toContain('(Public)');

    // 2. With live City Shop stock: buys ONLY in-stock City Shop items capped to live stock & 100/d!
    const withLiveCity = solveCountryOutbound(
      [trenchCoat, axe],
      { ...DEFAULT_PLANNER_SETTINGS, capacity: 29 },
      'best_bulk',
      null,
      true,
      100,
      undefined,
      { 107: { price: 350_000, inStock: 12, shopName: 'Bits n Bobs' } },
    );
    expect(withLiveCity.items).toHaveLength(1);
    expect(withLiveCity.items[0].itemId).toBe(107);
    expect(withLiveCity.items[0].qty).toBe(12);
    expect(withLiveCity.items[0].cityStockVerified).toBe(true);
    expect(withLiveCity.items[0].cityInStock).toBe(12);

    // 3. Out-of-stock City Shop (inStock: 0) -> skipped!
    const oosCity = solveCountryOutbound(
      [trenchCoat],
      { ...DEFAULT_PLANNER_SETTINGS, capacity: 29 },
      'best_bulk',
      null,
      true,
      100,
      undefined,
      { 107: { price: 350_000, inStock: 0, shopName: 'Bits n Bobs' } },
    );
    expect(oosCity.items).toHaveLength(0);
    expect(oosCity.noOutboundReason).toContain('in stock');

    // 4. City-only OFF + live market listings showing 1x @ $372K and 28x @ $375K -> returns qty 1 (NEVER 29x)!
    const tcVerified = solveCountryOutbound(
      [trenchCoat],
      { ...DEFAULT_PLANNER_SETTINGS, capacity: 29, outboundCityOnly: false },
      'best_bulk',
      null,
      true,
      100,
      { 107: [{ price: 372_000, amount: 1 }, { price: 375_000, amount: 28 }] },
    );
    expect(tcVerified.items).toHaveLength(1);
    expect(tcVerified.items[0].qty).toBe(1);
    expect(tcVerified.items[0].profit).toBe(3_000);
    expect(tcVerified.items[0].listingVerified).toBe(true);

    // 5. City-only OFF without live listings -> caps General Store market buy to 1x safely!
    const tcUnverified = solveCountryOutbound(
      [trenchCoat],
      { ...DEFAULT_PLANNER_SETTINGS, capacity: 29, outboundCityOnly: false },
      'best_bulk',
      null,
      true,
    );
    expect(tcUnverified.items[0].qty).toBe(1);
    expect(tcUnverified.items[0].listingVerified).toBe(false);

    // 6. outboundIncludeWeapons=false excludes Arms Dealer even when city-only is OFF; true includes it!
    const filteredOut = buildOutboundByCountry([trenchCoat, axe], { ...DEFAULT_PLANNER_SETTINGS, outboundCityOnly: false });
    expect(filteredOut.get('mex')?.map((i) => i.item_id)).toEqual([107]);
    const includedIn = buildOutboundByCountry([trenchCoat, axe], { ...DEFAULT_PLANNER_SETTINGS, outboundCityOnly: false, outboundIncludeWeapons: true });
    expect(includedIn.get('mex')?.map((i) => i.item_id)).toEqual([107, 8]);
  });
});

describe('V3 prediction engine, advisories, and shared settings codec', () => {
  it('computes Weibull survival & monotone rising conditional hazard for overdue OOS items', async () => {
    const {
      weibullSurvival,
      weibullConditionalProb,
      resolveWeibullParams,
      getDowHourMultiplier,
      getClampedEwmaRatio,
      computeLiquidityTier,
      computeHonestStockDot,
      computeMugRiskAdvisory,
      getActiveTornEventNotice,
      encodeSettingsCode,
      decodeSettingsCode,
      parseCashInput,
      formatCashInputValue,
    } = await import('@torn-travel/core');

    expect(weibullSurvival(0, 2.5, 20)).toBe(1);
    expect(weibullSurvival(20, 2.5, 20)).toBeCloseTo(Math.exp(-1), 5);
    expect(weibullSurvival(10, -1, 20)).toBe(0);

    // Wear-out regime (k > 1): conditional arrival probability rises as OOS drags on
    const pEarly = weibullConditionalProb(5, 10, 2.6, 17);
    const pLate = weibullConditionalProb(25, 10, 2.6, 17);
    expect(pLate).toBeGreaterThan(pEarly);
    expect(weibullConditionalProb(20, 0, 2.6, 17)).toBe(0);
    expect(weibullConditionalProb(500, 10, 2.6, 17)).toBe(1);

    // Empirical-Bayes shrinkage
    const uncal = resolveWeibullParams(makeItem({ oos_samples: 1, weibull_shape_k: 6, weibull_scale_lam: 50 }));
    expect(uncal.calibrated).toBe(false);
    const cal = resolveWeibullParams(makeItem({ oos_samples: 10, weibull_shape_k: 3.0, weibull_scale_lam: 18 }));
    expect(cal.calibrated).toBe(true);
    expect(cal.k).toBeCloseTo(3.0, 2);

    // 168h seasonality & EWMA clamping
    const dowProfile = Array.from({ length: 7 }, (_, d) =>
      Array.from({ length: 24 }, (_, h) => (d === 2 && h === 10 ? 1.4 : 1.0)),
    );
    expect(getDowHourMultiplier(2, 10, dowProfile)).toBe(1.4);
    expect(getDowHourMultiplier(0, 0, null)).toBe(1);
    expect(getClampedEwmaRatio(makeItem({ ewma_drain_ratio: 5 }))).toBe(2.2);
    expect(getClampedEwmaRatio(makeItem({ ewma_drain_ratio: 0.1 }))).toBe(0.6);
    expect(getClampedEwmaRatio(makeItem({ ewma_drain_ratio: null }))).toBe(1);

    // Liquidity tiers
    expect(computeLiquidityTier(makeItem({ item_id: 206 }))).toBe('instant');
    expect(computeLiquidityTier(makeItem({ city_shop_price: 5000 }))).toBe('instant');
    expect(computeLiquidityTier(makeItem({ category: 'plushie', total_bazaars: 2 }))).toBe('fast');
    expect(computeLiquidityTier(makeItem({ category: 'other', total_bazaars: 6 }))).toBe('moderate');
    expect(computeLiquidityTier(makeItem({ category: 'contraband', total_bazaars: 1 }))).toBe('illiquid');

    // Honest stock dot colors
    expect(computeHonestStockDot(0.95, 200, 300, false)).toBe('green');
    expect(computeHonestStockDot(0.78, 120, 200, false)).toBe('amber');
    expect(computeHonestStockDot(0.9, 0, 200, false)).toBe('amber');
    expect(computeHonestStockDot(0.65, 0, 100, false)).toBe('red');
    expect(computeHonestStockDot(null, null, 0, true)).toBe('red');
    expect(computeHonestStockDot(null, null, 30, true)).toBe('amber');
    expect(computeHonestStockDot(null, null, 120, true)).toBe('green');

    // Mug-risk advisory
    expect(computeMugRiskAdvisory(0, 'sou').level).toBe('safe');
    expect(computeMugRiskAdvisory(100_000, 'sou').level).toBe('low');
    expect(computeMugRiskAdvisory(1_500_000, 'swi').level).toBe('elevated');
    expect(computeMugRiskAdvisory(8_000_000, 'sou').level).toBe('high');

    // Torn Event Calendar
    expect(getActiveTornEventNotice(Date.parse('2026-05-18T12:00:00Z'))?.name).toBe('Museum Day');
    expect(getActiveTornEventNotice(Date.parse('2026-02-14T12:00:00Z'))?.name).toBe("Valentine's Day");
    expect(getActiveTornEventNotice(Date.parse('2026-10-28T12:00:00Z'))?.name).toBe('Halloweek');
    expect(getActiveTornEventNotice(Date.parse('2026-12-25T12:00:00Z'))?.name).toBe('Christmas Town');
    expect(getActiveTornEventNotice(Date.parse('2026-07-04T12:00:00Z'))).toBeNull();

    // Shared tt3:/tt2: codec & cash parser
    const encoded = encodeSettingsCode({
      ...DEFAULT_PLANNER_SETTINGS,
      capacity: 29,
      cashOnHand: 99_999,
      maxCashPerTrip: 2_500_000,
    });
    expect(encoded.startsWith('tt3:')).toBe(true);
    const decoded = decodeSettingsCode(encoded);
    expect(decoded.capacity).toBe(29);
    expect(decoded.maxCashPerTrip).toBe(2_500_000);
    expect('cashOnHand' in decoded).toBe(false);
    const legacy = encodeSettingsCode({ ...DEFAULT_PLANNER_SETTINGS, capacity: 19 }, 'tt2');
    expect(legacy.startsWith('tt2:')).toBe(true);
    expect(decodeSettingsCode(legacy).capacity).toBe(19);
    expect(decodeSettingsCode('{"minStockProbability":0.2,"capacity":15}').minStockProbability).toBeUndefined();
    expect(parseCashInput('1.5m')).toEqual({ ok: true, value: 1_500_000 });
    expect(formatCashInputValue(1_500_000)).toBe('1.5m');
  });

  it('wires overdue Weibull conditional restock, conformal bands, 168h seasonality, and V3 trip metadata into generateTravelPlan', () => {
    const overdueItem = makeItem({
      item_id: 273,
      stock: 0,
      avg_drain_per_min: 10,
      avg_restock_qty: 1200,
      peak_p90_qty: 1200,
      last_sellout_at: new Date(NOW - 30 * 60_000).toISOString(),
      oos_cooldown_p20_min: 14,
      oos_cooldown_p50_min: 18,
      oos_cooldown_p80_min: 24,
      oos_samples: 12,
      weibull_shape_k: 2.8,
      weibull_scale_lam: 20,
      conformal_q_low_min: -4,
      conformal_q_high_min: 6,
      ewma_drain_ratio: 1.25,
    });
    const dist = predictStockDistributionAtTime(
      overdueItem,
      NOW + 50 * 60_000,
      50,
      NOW,
      29,
      null,
      Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 1.0)),
    );
    expect(dist.conformalLowMin).toBe(14);
    expect(dist.conformalHighMin).toBe(24);
    expect(dist.hazardProb).not.toBeNull();
    expect(dist.hazardProb!).toBeGreaterThan(0.5);
    expect(dist.nextRestockMs).toBeGreaterThan(NOW);
    expect(dist.nextRestockMs).toBeLessThan(NOW + 12 * 60_000);

    const healthy = makeItem({
      country_code: 'sou',
      country_name: 'South Africa',
      country_short_name: 'South Africa',
      country_tier: 3,
      item_id: 206,
      item_name: 'Xanax',
      category: 'drug',
      cost: 745_000,
      market_price: 840_000,
      stock: 6000,
      avg_drain_per_min: 10,
      peak_p90_qty: 6000,
      oos_cooldown_p50_min: 120,
      oos_samples: 10,
      conformal_q_low_min: -8,
      conformal_q_high_min: 12,
    });
    const plan = generateTravelPlan(
      [healthy],
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        maxCashPerTrip: null,
        autoShiftHours: 12,
        respectAbroadStock: true,
        minStockOnLanding: 0,
        travelMethod: 'business',
      },
      Date.parse('2026-12-24T12:00:00Z'),
      { demandDowHourProfile: Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 1.0)) },
    );
    expect(plan.eventNotice?.name).toBe('Christmas Town');
    expect(plan.trips.length).toBeGreaterThan(0);
    expect(plan.trips[0].primaryLiquidity).toBe('instant');
    expect(plan.trips[0].stockDotColor).toBeDefined();
    expect(plan.trips[0].mugRiskLevel).toBe('high');
    expect(plan.trips[0].mugRiskNote).toContain('15s');
    expect(plan.trips[0].conformalLowMin).toBe(112);
    expect(plan.trips[0].conformalHighMin).toBe(132);
  });
});
