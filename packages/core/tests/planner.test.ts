import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_PLANNER_SETTINGS,
  classifyTripOutcome,
  computeAdjustedConfidence,
  computeDeadlines,
  computeMaxRoundTripMinutes,
  computeTimelineIndicators,
  computeTwoWayTradePlan,
  decryptApiKey,
  encryptApiKey,
  extractDestinationFromStatus,
  floorTo15MinUtcIso,
  generateStockForecastSeries,
  generateTravelPlan,
  getEffectiveCapacity,
  getOneWayFlightMinutes,
  mergeStockSources,
  normalizeWeav3rPrices,
  parseTornProfileStatus,
  predictStockAtTime,
  resolveEffectiveSellPrice,
  snapToQuarterHourUtc,
} from '@torn-travel/core';
import type { TravelMarketItem } from '@torn-travel/core';

function makeItem(overrides: Partial<TravelMarketItem>): TravelMarketItem {
  return {
    country_code: 'sou',
    country_name: 'South Africa',
    country_short_name: 'South Africa',
    country_tier: 3,
    flag_emoji: '',
    standard_min: 281,
    airstrip_min: 197,
    private_min: 141,
    business_min: 85,
    flight_fee: 1000,
    country_sort_order: 11,
    item_id: 206,
    item_name: 'Xanax',
    category: 'drug',
    is_contraband: false,
    stock: 10,
    cost: 750000,
    source: 'merged',
    source_updated_at: new Date().toISOString(),
    next_restock_at: null,
    last_changed_at: new Date().toISOString(),
    stock_updated_at: new Date().toISOString(),
    market_price: 850000,
    bazaar_average: null,
    lowest_price: null,
    total_bazaars: 15,
    price_updated_at: new Date().toISOString(),
    avg_drain_per_min: 0,
    avg_restock_qty: 200,
    avg_restock_interval_min: 180,
    last_restock_at: null,
    last_sellout_at: null,
    predicted_next_restock_at: null,
    predicted_sellout_at: null,
    restock_samples: 3,
    drain_samples: 5,
    confidence: 0.7,
    ...overrides,
  };
}

describe('flight times & capacity', () => {
  it('matches Torn travel durations and mailing book -25% discount', () => {
    assert.equal(getOneWayFlightMinutes('uae', 'business', false), 77);
    assert.equal(getOneWayFlightMinutes('swi', 'business', false), 50);
    assert.equal(getOneWayFlightMinutes('uae', 'business', true), 58);
  });

  it('adds +5 company bonus exclusively to matching category', () => {
    assert.equal(getEffectiveCapacity(28, 'plushie', 'plushies'), 33);
    assert.equal(getEffectiveCapacity(28, 'flower', 'plushies'), 28);
    assert.equal(getEffectiveCapacity(28, 'flower', 'flowers'), 33);
  });
});

describe('mixed-bag & current-flight planner', () => {
  const now = Date.parse('2026-12-27T10:00:00.000Z');
  const items: TravelMarketItem[] = [
    makeItem({ item_id: 206, item_name: 'Xanax', category: 'drug', stock: 10, cost: 750000, market_price: 850000 }),
    makeItem({ item_id: 281, item_name: 'Lion Plushie', category: 'plushie', stock: 500, cost: 400, market_price: 60000 }),
    makeItem({ item_id: 282, item_name: 'African Violet', category: 'flower', stock: 500, cost: 2000, market_price: 60000 }),
    makeItem({
      country_code: 'swi',
      country_name: 'Switzerland',
      country_short_name: 'Switzerland',
      country_tier: 2,
      standard_min: 166,
      airstrip_min: 116,
      private_min: 83,
      business_min: 50,
      item_id: 273,
      item_name: 'Chamois Plushie',
      category: 'plushie',
      stock: 400,
      cost: 400,
      market_price: 20000,
    }),
  ];

  it('packs multiple item types + exclusive +5 flower shop slots ONLY on current active trip', () => {
    const plan = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        companySpecial: 'flowers',
        bagMode: 'mixed',
        travelMethod: 'business',
        autoShiftHours: 8,
        preferredEndLocation: 'abroad',
        enabledCountries: ['sou'],
        respectAbroadStock: true,
        minStockOnLanding: 0,
      },
      now,
      {
        currentTravel: {
          status: 'flying_to',
          countryCode: 'sou',
          countryName: 'South Africa',
          timeLeftMinutes: 20,
          arrivesAtIso: new Date(now + 20 * 60_000).toISOString(),
        },
      },
    );
    const first = plan.trips[0];
    assert.ok(first);
    const xanax = first.items.find((i) => i.itemId === 206);
    const lion = first.items.find((i) => i.itemId === 281);
    const violet = first.items.find((i) => i.itemId === 282);
    assert.equal(xanax?.qty, 10); // takes all 10 Xanax ($100k unit profit)
    assert.equal(lion?.qty, 18); // fills remaining 18 general slots ($59.6k unit profit)
    assert.equal(violet?.qty, 5); // fills 5 exclusive flower shop bonus slots ($58k unit profit)
    assert.equal(first.totalQty, 33); // 28 general + 5 flower bonus!

    // Future predicted trips stay strictly single-item even when bagMode is 'mixed'
    const futureTrips = plan.trips.slice(1);
    assert.ok(futureTrips.length >= 1);
    for (const ft of futureTrips) {
      assert.equal(ft.items.length, 1);
    }
  });

  it('respects single item mode', () => {
    const plan = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        bagMode: 'single',
        travelMethod: 'business',
        autoShiftHours: 3,
        preferredEndLocation: 'abroad',
        enabledCountries: ['sou'],
        respectAbroadStock: true,
        minStockOnLanding: 0,
      },
      now,
    );
    assert.equal(plan.trips[0]?.items.length, 1);
    assert.equal(plan.trips[0]?.items[0].itemId, 281); // 28 × $59.6k beats 10 × $100k
    assert.equal(plan.trips[0]?.items[0].resolvedSellSource, 'market_price');
  });

  it('starts from active in-flight destination and uses cashOnHand', () => {
    const plan = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        bagMode: 'mixed',
        travelMethod: 'business',
        cashOnHand: 3_000_000, // Only enough cash for 4 Xanax ($3M) or 3 Xanax + cheap plushies!
        autoShiftHours: 6,
        minStockOnLanding: 0,
      },
      now,
      {
        currentTravel: {
          status: 'flying_to',
          countryCode: 'sou',
          countryName: 'South Africa',
          timeLeftMinutes: 20,
          arrivesAtIso: new Date(now + 20 * 60_000).toISOString(),
        },
      },
    );
    const first = plan.trips[0];
    assert.equal(first.isCurrentTrip, true);
    assert.equal(first.countryCode, 'sou');
    assert.ok(first.totalCashNeeded <= 3_000_000);
    // Anchored mixed-bag beats buying 4 Xanax ($400k profit): 3 Xanax ($300k) + 25 Lion ($1.49M) = $1.79M!
    assert.ok(first.profit > 1_500_000);
  });

  it('handles returning to Torn by waiting before departing again', () => {
    const plan = generateTravelPlan(
      items,
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', autoShiftHours: 6, minStockOnLanding: 0 },
      now,
      {
        currentTravel: {
          status: 'returning',
          countryCode: 'swi',
          countryName: 'Switzerland',
          timeLeftMinutes: 30,
          arrivesAtIso: new Date(now + 30 * 60_000).toISOString(),
        },
      },
    );
    assert.equal(plan.trips[0].currentPhase, 'returning');
    assert.equal(plan.trips[0].totalQty, 0);
    assert.equal(plan.trips[1]?.isCurrentTrip, false);
  });

  it('deducts live BCT cost when deductBctCost is enabled', () => {
    const without = generateTravelPlan(
      [items[1]],
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', deductBctCost: false, autoShiftHours: 4, enabledCountries: ['sou'], respectAbroadStock: false },
      now,
      { bctPrice: 6_000_000 },
    );
    const withBct = generateTravelPlan(
      [items[1]],
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', deductBctCost: true, autoShiftHours: 4, enabledCountries: ['sou'], respectAbroadStock: false },
      now,
      { bctPrice: 6_000_000 },
    );
    assert.ok(without.trips.length >= 1);
    assert.equal(withBct.trips.length, 0); // $1.67M trip profit < $6M BCT cost!
  });
});

describe('normalizer, perks parser & crypto', () => {
  it('merges Prombot and YATA preserving nextRestock', () => {
    const merged = mergeStockSources(
      { stocks: { mex: { update: 100, stocks: [{ id: 258, name: 'Jaguar Plushie', quantity: 50, cost: 10000, nextRestock: '2026-12-27T12:00:00.000Z' }] } } },
      { stocks: { mex: { update: 150, stocks: [{ id: 258, name: 'Jaguar Plushie', quantity: 30, cost: 10000 }] } } },
    );
    assert.equal(merged.length, 1);
    assert.equal(merged[0].stock, 30);
    assert.equal(merged[0].next_restock_at, '2026-12-27T12:00:00.000Z');
  });

  it('skips non-positive Weav3r IDs', () => {
    const prices = normalizeWeav3rPrices({ items: [{ item_id: -3, item_name: 'Bunker Bucks', market_price: 10 }, { item_id: 206, item_name: 'Xanax', market_price: 850000 }] });
    assert.equal(prices.length, 1);
  });

  it('auto-detects capacity, company special, mailing book, and flying status from Torn perks', () => {
    assert.equal(extractDestinationFromStatus('Returning to Torn from Cayman Islands'), 'Cayman Islands');
    const parsed = parseTornProfileStatus({
      player_id: 42,
      name: 'Alice',
      property: 'Private Island',
      money_onhand: 12_500_000,
      status: { state: 'Traveling', description: 'Traveling to South Africa' },
      travel: { destination: 'South Africa', time_left: 900, method: 'Airstrip' },
      property_perks: ['+ 5 travel item capacity'],
      faction_perks: ['+ 10 maximum traveling capacity'],
      enhancer_perks: ['+ 3 maximum traveling capacity'],
      job_perks: ['+ 5 travel item capacity for plushies'],
      book_perks: ['-25% travel time'],
    });
    assert.equal(parsed.capacityHint, 28);
    assert.equal(parsed.companySpecialHint, 'plushies');
    assert.equal(parsed.mailingBookHint, true);
    assert.equal(parsed.currentTravel.status, 'flying_to');
    assert.equal(parsed.currentTravel.countryCode, 'sou');
    assert.equal(parsed.currentTravel.timeLeftMinutes, 15);
    assert.equal(parsed.moneyOnHand, 12_500_000);

    // Travel 2.0 standard player (no airstrip): base capacity is 10, not 5
    const starter = parseTornProfileStatus({
      player_id: 99,
      name: 'Newbie',
      status: { state: 'Okay', description: 'Okay' },
      faction_perks: ['+ 1 travel item capacity'],
    });
    assert.equal(starter.capacityHint, 11);

    // WLT stock block shares PI airstrip's +5 cap tier (10 base -> 15)
    const wlt = parseTornProfileStatus({
      player_id: 100,
      name: 'WltUser',
      status: { state: 'Okay', description: 'Okay' },
      stock_perks: ['Wind Lines Travel (free private jet)'],
      enhancer_perks: ['+ 3 travel items (Large Suitcase)'],
    });
    assert.equal(wlt.capacityHint, 18);
    assert.equal(wlt.travelMethodHint, 'private');
  });

  it('matches live Torn perk strings and Traveling from Torn to X descriptions', () => {
    assert.equal(extractDestinationFromStatus('Traveling from Torn to China'), 'China');
    assert.equal(extractDestinationFromStatus('Traveling from China to Torn'), 'China');
    const pub = parseTornProfileStatus({
      player_id: 7,
      name: 'Bob',
      property: 'Private Island',
      status: { state: 'Traveling', description: 'Traveling from Torn to China' },
    });
    assert.equal(pub.destinationCode, 'chi');
    assert.equal(pub.currentTravel.status, 'flying_to');
    assert.equal(pub.hasExactTimer, false);
    assert.equal(pub.travelMethodHint, 'airstrip');

    const full = parseTornProfileStatus({
      player_id: 7,
      name: 'Bob',
      property: 'Private Island',
      money_onhand: 250_000,
      status: { state: 'Traveling', description: 'Traveling from Torn to China' },
      travel: { destination: 'China', method: 'Airstrip', time_left: 3600 },
      property_perks: ['+ Access to airstrip'],
      faction_perks: ['+ 9 travel item capacity'],
      job_perks: ['+ 2 travel item capacity'],
      enhancer_perks: ['+ 3 travel items (Large Suitcase)'],
    });
    assert.equal(full.capacityHint, 29);
    assert.equal(full.hasExactTimer, true);
    assert.equal(full.travelMethodHint, 'airstrip');

    const ret = parseTornProfileStatus({
      player_id: 7,
      name: 'Bob',
      status: { state: 'Traveling', description: 'Traveling from China to Torn' },
      travel: { destination: 'Torn', method: 'Airstrip', time_left: 600 },
    });
    assert.equal(ret.currentTravel.status, 'returning');
    assert.equal(ret.currentTravel.countryCode, 'chi');
  });

  it('round-trips AES-256-GCM encryption', async () => {
    const secret = 'test-encryption-secret-32-chars-minimum!';
    const enc = await encryptApiKey('MyTornKey12345', secret);
    assert.equal(await decryptApiKey(enc, secret), 'MyTornKey12345');
  });
});

describe('sawtooth predictions, deadlines & E/N waste limits', () => {
  const now = Date.parse('2026-12-27T12:00:00.000Z');
  const sharkFin = makeItem({
    country_code: 'haw',
    country_name: 'Hawaii',
    country_short_name: 'Hawaii',
    item_id: 241,
    item_name: 'Shark Fin',
    category: 'other',
    stock: 0,
    cost: 21834,
    market_price: 62119,
    avg_restock_qty: 4500,
    avg_restock_interval_min: 62,
    avg_stock_duration_min: 23,
    avg_drain_per_min: 200,
    last_restock_at: new Date(now - 30 * 60_000).toISOString(),
    predicted_next_restock_at: new Date(now + 32 * 60_000).toISOString(),
    cycle_samples: 8,
  });

  it('forecasts multi-cycle sawtooth restocks and decay curves', () => {
    // At +35m (3m after restock), ~4500 - 3*200 = 3900
    const p1 = predictStockAtTime(sharkFin, now + 35 * 60_000, now);
    assert.equal(p1.stock, 3900);
    assert.equal(p1.status, 'predicted_restock');
    // At +55m (23m after restock), sold out (0)
    const p2 = predictStockAtTime(sharkFin, now + 55 * 60_000, now);
    assert.equal(p2.stock, 0);
    // At +97m (3m after 2nd cycle restock at +94m), ~3900 again!
    const p3 = predictStockAtTime(sharkFin, now + 97 * 60_000, now);
    assert.equal(p3.stock, 3900);

    const series = generateStockForecastSeries(sharkFin, now, now + 180 * 60_000, now);
    const jumps = series.filter((pt) => pt.isRestock);
    assert.ok(jumps.length >= 2);
    assert.equal(jumps[0].stock, 4500);
  });

  it('computes natural E/N waste cap and deadline leeway', () => {
    const cap = computeMaxRoundTripMinutes(
      { ...DEFAULT_PLANNER_SETTINGS, wasteEnergyLimit: 0, wasteNerveLimit: 0 },
      { energyMax: 150, energyIncrement: 5, energyIntervalSec: 600, nerveMax: 55, nerveIncrement: 1, nerveIntervalSec: 300, isDonator: true },
    );
    assert.equal(cap, 275); // 55 * 5m = 04:35h!

    const deadlines = computeDeadlines(
      {
        ...DEFAULT_PLANNER_SETTINGS,
        returnBefore: {
          ...DEFAULT_PLANNER_SETTINGS.returnBefore,
          drug: { enabled: true, leewayMinutes: 15 },
        },
      },
      { drugCooldownSec: 7200 },
      now,
      now + 12 * 3600_000,
    );
    assert.equal(deadlines.length, 1);
    assert.equal(deadlines[0].offsetMin, 135); // 120m + 15m leeway
  });

  it('prioritizes City Shop and Flight Club in auto mode and applies tax only to Market', () => {
    const iv = makeItem({
      item_id: 358,
      item_name: 'Raw Ivory',
      market_price: 72_000, // 72k * 0.95 = 68,400 net
      bazaar_average: 69_000,
      trader_price: 69_500,
      city_shop_price: 70_000,
    });
    const r1 = resolveEffectiveSellPrice(iv, 'auto', true);
    assert.equal(r1.resolvedSource, 'city_shop');
    assert.equal(r1.effectivePrice, 70_000);

    const fc = makeItem({
      item_id: 281,
      item_name: 'Lion Plushie',
      market_price: 60_000, // 60k * 0.95 = 57,000 net
      bazaar_average: 56_000,
      flightclub_price: 57_000,
    });
    const r2 = resolveEffectiveSellPrice(fc, 'auto', true);
    assert.equal(r2.resolvedSource, 'flightclub');
    assert.equal(r2.effectivePrice, 57_000);
  });

  it('uses live stock when almost landed and blocks future trips that sell out within +3% flight variance', () => {
    const fastDrain = makeItem({
      country_code: 'sou',
      item_id: 206,
      item_name: 'Xanax',
      stock: 500,
      avg_drain_per_min: 6, // nominal 85m -> 500 - 510 -> 0; at 80m -> 20 left, +3% (83m) -> 2 left
      avg_restock_interval_min: null,
      predicted_next_restock_at: null,
      cost: 750_000,
      market_price: 860_000,
    });
    // Almost landed (5m left): uses present LIVE stock (500), ignoring decay
    const livePlan = generateTravelPlan(
      [fastDrain],
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', capacity: 28, autoShiftHours: 3, respectAbroadStock: true },
      now,
      { currentTravel: { status: 'flying_to', countryCode: 'sou', countryName: 'South Africa', timeLeftMinutes: 5, arrivesAtIso: new Date(now + 5 * 60_000).toISOString() } },
    );
    assert.equal(livePlan.trips[0]?.isLiveSnapshot, true);
    assert.equal(livePlan.trips[0]?.predictedStockOnLanding, 500);

    // Future trip where nominal 85m leaves 10 items, but +3% (88m) leaves 0 -> must NOT be suggested!
    const borderline = makeItem({
      country_code: 'sou',
      item_id: 206,
      item_name: 'Xanax',
      stock: 860,
      avg_drain_per_min: 10, // at 85m: 10 left; at 85 + ceil(85*0.03)=88m: -20 -> 0!
      avg_restock_interval_min: null,
      predicted_next_restock_at: null,
      cost: 750_000,
      market_price: 860_000,
    });
    const futurePlan = generateTravelPlan(
      [borderline],
      { ...DEFAULT_PLANNER_SETTINGS, travelMethod: 'business', capacity: 28, autoShiftHours: 3, preferredEndLocation: 'abroad', enabledCountries: ['sou'], respectAbroadStock: true },
      now,
    );
    assert.equal(futurePlan.trips.length, 0);
  });
});

describe('BETA two-way live trading solver', () => {
  const now = Date.parse('2026-12-27T12:00:00.000Z');
  const travelItems: TravelMarketItem[] = [
    makeItem({
      country_code: 'uni',
      country_name: 'United Kingdom',
      country_short_name: 'UK',
      item_id: 266,
      item_name: 'Nessie Plushie',
      category: 'plushie',
      stock: 500,
      cost: 200,
      market_price: 50_000,
      bazaar_average: 50_000,
    }),
    makeItem({
      country_code: 'uni',
      country_name: 'United Kingdom',
      country_short_name: 'UK',
      item_id: 206,
      item_name: 'Xanax',
      category: 'drug',
      stock: 0, // Out of stock live — inbound must ignore it even with restock stats!
      cost: 920_000, // Live Black Market sellback!
      market_price: 865_000,
      avg_restock_qty: 200,
      predicted_next_restock_at: new Date(now + 5 * 60_000).toISOString(),
    }),
    makeItem({
      country_code: 'mex',
      country_name: 'Mexico',
      country_short_name: 'Mexico',
      item_id: 258,
      item_name: 'Jaguar Plushie',
      category: 'plushie',
      stock: 400,
      cost: 10_000,
      market_price: 15_000,
      bazaar_average: 15_000,
    }),
  ];

  const foreignCatalog = [
    {
      country_code: 'uni' as const,
      country_name: 'United Kingdom',
      item_id: 206,
      item_name: 'Xanax',
      category: 'drug' as const,
      shop_name: 'Black Market',
      is_black_market: true,
      shop_buy_price: 917_000,
      static_sell_price: 917_000,
      live_cost: 920_000, // live overrides static!
      live_stock: 0,
      market_price: 865_000,
      bazaar_average: 862_000,
      lowest_price: 860_000,
      city_buy_price: null,
      city_buy_shop_name: null,
      market_updated_at: null,
      bazaar_updated_at: null,
      catalog_updated_at: new Date(now).toISOString(),
    },
    {
      country_code: 'haw' as const,
      country_name: 'Hawaii',
      item_id: 419, // Small Suitcase — MUST be excluded!
      item_name: 'Small Suitcase',
      category: 'other' as const,
      shop_name: 'General Store',
      is_black_market: false,
      shop_buy_price: 2_000_000,
      static_sell_price: 1_500_000,
      live_cost: null,
      live_stock: null,
      market_price: 1_300_000,
      bazaar_average: 1_300_000,
      lowest_price: 1_250_000,
      city_buy_price: null,
      city_buy_shop_name: null,
      market_updated_at: null,
      bazaar_updated_at: null,
      catalog_updated_at: new Date(now).toISOString(),
    },
    {
      country_code: 'mex' as const,
      country_name: 'Mexico',
      item_id: 20,
      item_name: 'Desert Eagle',
      category: 'other' as const,
      shop_name: 'Arms Dealer',
      is_black_market: false,
      shop_buy_price: 45_000,
      static_sell_price: 33_750, // loses money vs $36k market!
      live_cost: null,
      live_stock: 50,
      market_price: 36_000,
      bazaar_average: 36_500,
      lowest_price: 35_000,
      city_buy_price: null,
      city_buy_shop_name: null,
      market_updated_at: null,
      bazaar_updated_at: null,
      catalog_updated_at: new Date(now).toISOString(),
    },
  ];

  it('uses live Black Market cost, excludes suitcases, flies empty on all-loss, and ignores future restocks', () => {
    const plan = computeTwoWayTradePlan(
      travelItems,
      foreignCatalog,
      { ...DEFAULT_PLANNER_SETTINGS, capacity: 28, travelMethod: 'business', enabledCountries: ['uni', 'haw', 'mex'], outboundCityOnly: false, outboundIncludeWeapons: true },
      now,
      { outboundBuySource: 'best_bulk' },
    );

    const uk = plan.options.find((o) => o.countryCode === 'uni')!;
    assert.equal(uk.outboundItems.length, 1);
    assert.equal(uk.outboundItems[0].sellPrice, 920_000); // live Black Market!
    assert.equal(uk.outboundItems[0].buyPrice, 862_000); // best_bulk picked bazaar_average!
    assert.equal(uk.outboundProfit, 28 * (920_000 - 862_000));
    assert.equal(uk.inboundItems[0].itemId, 266); // Xanax stock=0 ignored despite restock forecast!

    const haw = plan.options.find((o) => o.countryCode === 'haw')!;
    assert.equal(haw.outboundItems.length, 0); // Small Suitcase excluded!

    const mex = plan.options.find((o) => o.countryCode === 'mex')!;
    assert.equal(mex.outboundItems.length, 0); // Desert Eagle loses money -> fly empty!
    assert.ok(mex.noOutboundReason?.includes('Fly empty'));
    assert.equal(mex.inboundItems[0].itemId, 258); // Still buys profitable return load!
  });

  it('feeds outbound sale proceeds into inbound cash budget', () => {
    // Only $25M wallet cash: buys 28 Xanax ($24.136M), leaves $864k, sells for $25.76M abroad!
    // Enough to afford Nessie return load easily!
    const plan = computeTwoWayTradePlan(
      travelItems,
      foreignCatalog,
      { ...DEFAULT_PLANNER_SETTINGS, capacity: 28, maxCashPerTrip: 25_000_000, enabledCountries: ['uni'], outboundCityOnly: false },
      now,
      { outboundBuySource: 'best_bulk' },
    );
    const uk = plan.best!;
    assert.equal(uk.outboundQty, 28);
    assert.equal(uk.inboundQty, 28);
    assert.equal(uk.netCashRequired, 28 * 862_000);
  });

  it('integrates outbound into multi-trip generateTravelPlan with current travel and predictive inbound restocks', () => {
    const restockItems = [
      makeItem({
        country_code: 'uni',
        country_name: 'United Kingdom',
        country_short_name: 'UK',
        country_tier: 2,
        standard_min: 151,
        airstrip_min: 106,
        private_min: 76,
        business_min: 45,
        item_id: 266,
        item_name: 'Nessie Plushie',
        category: 'plushie',
        stock: 0, // Out of stock RIGHT NOW, but predicted to restock before Trip #2 lands!
        cost: 200,
        market_price: 35_000,
        avg_restock_qty: 1000,
        avg_restock_interval_min: 120,
        avg_drain_per_min: 2,
        predicted_next_restock_at: new Date(now + 60 * 60_000).toISOString(),
      }),
    ];

    const plan = generateTravelPlan(
      restockItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        travelMethod: 'business',
        autoShiftHours: 6,
        enabledCountries: ['uni'],
        respectAbroadStock: true,
        minStockOnLanding: 0,
        outboundCityOnly: false,
      },
      now,
      {
        foreignCatalog,
        outboundBuySource: 'best_bulk',
        currentTravel: {
          status: 'flying_to',
          countryCode: 'uni',
          countryName: 'United Kingdom',
          timeLeftMinutes: 20,
          arrivesAtIso: new Date(now + 20 * 60_000).toISOString(),
        },
      },
    );

    // Trip #1 locks the active flight with zero outbound (already airborne)
    assert.equal(plan.trips[0].isCurrentTrip, true);
    assert.equal(plan.trips[0].currentPhase, 'flying_to');
    assert.equal(plan.trips[0].outboundItems?.length, 0);
    assert.equal(plan.trips[0].noOutboundReason, 'Already in flight');

    // Trip #2 departs from Torn with live outbound Xanax AND predicted restocked Nessie inbound!
    const t2 = plan.trips[1];
    assert.ok(t2);
    assert.equal(t2.isCurrentTrip, false);
    assert.equal(t2.outboundItems?.length, 1);
    assert.equal(t2.outboundItems?.[0].sellPrice, 920_000);
    assert.equal(t2.items[0]?.itemId, 266);
    assert.ok((t2.outboundProfit ?? 0) > 0);
    assert.ok((plan.summary.totalOutboundProfit ?? 0) > 0);

    // Also verifies returning phase waits cleanly before departing Trip #2 with outbound
    const retPlan = generateTravelPlan(
      restockItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        travelMethod: 'business',
        autoShiftHours: 6,
        enabledCountries: ['uni'],
        respectAbroadStock: true,
        minStockOnLanding: 0,
        outboundCityOnly: false,
      },
      now,
      {
        foreignCatalog,
        outboundBuySource: 'best_bulk',
        currentTravel: {
          status: 'returning',
          countryCode: 'uni',
          countryName: 'United Kingdom',
          timeLeftMinutes: 30,
          arrivesAtIso: new Date(now + 30 * 60_000).toISOString(),
        },
      },
    );
    assert.equal(retPlan.trips[0].currentPhase, 'returning');
    assert.equal(retPlan.trips[0].noOutboundReason, 'Returning to Torn');
    assert.ok((retPlan.trips[1]?.outboundItems?.length ?? 0) > 0);
  });
});

describe('anonymous telemetry & trip outcome classifier', () => {
  const baseIntent = {
    countryCode: 'uni' as const,
    suggestedItemId: 266, // Nessie Plushie
    predictedStock: 180,
    dataAgeMin: 3,
    plannerMode: 'classic' as const,
    travelMethod: 'airstrip' as const,
    preTripItemIds: [206], // already carrying Xanax outbound
    startedAtMs: Date.parse('2026-12-27T12:04:33.000Z'),
  };

  it('classifies hit, miss_replaced, miss_empty, and partial_split with zero PII fields', () => {
    const t = Date.parse('2026-12-27T12:22:47.123Z');
    assert.equal(floorTo15MinUtcIso(t), '2026-12-27T12:15:00.000Z');

    const hit = classifyTripOutcome(baseIntent, [206, 266], t);
    assert.equal(hit.outcome, 'hit');
    assert.equal(hit.actualItemId, 266);
    assert.equal(hit.predictedStockBucket, '101-500');
    assert.equal(hit.dataAgeBucket, '3-5m');
    assert.equal(hit.timeBucketIso, '2026-12-27T12:15:00.000Z');
    assert.ok(!('name' in hit) && !('tornId' in hit) && !('apiKey' in hit));

    const replaced = classifyTripOutcome(baseIntent, [206, 267], t);
    assert.equal(replaced.outcome, 'miss_replaced');
    assert.equal(replaced.actualItemId, 267);

    const split = classifyTripOutcome(baseIntent, [206, 266, 267], t);
    assert.equal(split.outcome, 'partial_split');
    assert.equal(split.actualItemId, 267);

    const empty = classifyTripOutcome(baseIntent, [206], t);
    assert.equal(empty.outcome, 'miss_empty');
    assert.equal(empty.actualItemId, null);
  });
});

describe('timeline indicators, confidence calibration & active carried bag', () => {
  it('shows unchecked cooldown/bar icons as info-only and calibrates confidence by stddev stability', () => {
    const start = Date.parse('2026-12-28T06:00:00.000Z');
    const end = start + 6 * 3600_000;
    const inds = computeTimelineIndicators(
      DEFAULT_PLANNER_SETTINGS,
      {
        medicalCooldownSec: 1800,
        drugCooldownSec: 3600,
        energyCurrent: 50,
        energyMax: 100,
        energyIncrement: 5,
        energyIntervalSec: 900,
        nerveCurrent: 45,
        nerveMax: 55,
        nerveIncrement: 1,
        nerveIntervalSec: 300,
      },
      start,
      end,
    );
    assert.ok(inds.some((i) => i.key === 'medical' && i.isEnforced === false));
    assert.ok(inds.some((i) => i.key === 'drug' && i.isEnforced === false));
    assert.ok(inds.some((i) => i.key === 'energyFull' && i.isEnforced === false));
    assert.ok(inds.some((i) => i.key === 'nerveFull' && i.isEnforced === false));

    // Quarter-hour snapping
    assert.equal(
      new Date(snapToQuarterHourUtc(Date.parse('2026-12-28T06:18:33.000Z'))).toISOString(),
      '2026-12-28T06:15:00.000Z',
    );
    // Stable item beats erratic item even with same cycle count
    const stable = computeAdjustedConfidence(20, 48, 11);
    const erratic = computeAdjustedConfidence(20, 179, 122);
    assert.ok(stable > erratic, `expected ${stable} > ${erratic}`);
  });

  it('values currently carried bag items on active BETA flight and feeds revenue into inbound budget', () => {
    const now = Date.parse('2026-12-28T06:00:00.000Z');
    const items = [
      makeItem({
        country_code: 'uni',
        country_name: 'United Kingdom',
        country_short_name: 'UK',
        country_tier: 2,
        item_id: 266,
        item_name: 'Nessie Plushie',
        category: 'plushie',
        stock: 500,
        cost: 100_000,
        market_price: 150_000,
      }),
    ];
    const catalog = [
      {
        country_code: 'uni' as const,
        country_name: 'United Kingdom',
        item_id: 206,
        item_name: 'Xanax',
        category: 'drug' as const,
        shop_name: 'Black Market',
        is_black_market: true,
        shop_buy_price: 920_000,
        static_sell_price: 920_000,
        live_cost: 920_000,
        live_stock: 10,
        market_price: 865_000,
        bazaar_average: 862_000,
        lowest_price: 860_000,
        city_buy_price: null,
        city_buy_shop_name: null,
        market_updated_at: null,
        bazaar_updated_at: null,
        catalog_updated_at: new Date(now).toISOString(),
      },
    ];
    const plan = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 10,
        travelMethod: 'business',
        autoShiftHours: 4,
        cashOnHand: 0, // Zero wallet cash — funded entirely by selling 2 carried Xanax!
        enabledCountries: ['uni'],
      },
      now,
      {
        foreignCatalog: catalog,
        carriedBagItems: [{ itemId: 206, itemName: 'Xanax', qty: 2 }],
        currentTravel: {
          status: 'flying_to',
          countryCode: 'uni',
          countryName: 'United Kingdom',
          timeLeftMinutes: 10,
          arrivesAtIso: new Date(now + 10 * 60_000).toISOString(),
        },
      },
    );
    const t1 = plan.trips[0];
    assert.equal(t1.isCurrentTrip, true);
    assert.equal(t1.currentCarryRevenue, 1_840_000);
    assert.equal(t1.currentCarryItems?.[0].sellableHere, true);
    assert.equal(t1.items[0]?.qty, 10); // funded completely by selling carried Xanax!
    assert.equal(t1.totalCashNeeded, 0);
  });
});

describe('pause for next trip restock', () => {
  const now = Date.parse('2026-12-29T10:00:00.000Z');
  const items: TravelMarketItem[] = [
    makeItem({
      country_code: 'swi',
      country_name: 'Switzerland',
      country_short_name: 'Switzerland',
      country_tier: 2,
      standard_min: 166,
      airstrip_min: 116,
      private_min: 83,
      business_min: 50,
      item_id: 273,
      item_name: 'Chamois Plushie',
      category: 'plushie',
      stock: 500,
      cost: 400,
      market_price: 20_400, // $20K unit profit -> $560K/trip
    }),
    makeItem({
      country_code: 'swi',
      country_name: 'Switzerland',
      country_short_name: 'Switzerland',
      country_tier: 2,
      standard_min: 166,
      airstrip_min: 116,
      private_min: 83,
      business_min: 50,
      item_id: 274,
      item_name: 'Panda Plushie',
      category: 'plushie',
      stock: 0, // Out of stock right now
      cost: 400,
      market_price: 100_400, // $100K unit profit -> $2.8M/trip once restocked!
      avg_drain_per_min: 2,
      avg_restock_qty: 200,
      avg_restock_interval_min: 180,
      predicted_next_restock_at: new Date(now + 65 * 60_000).toISOString(), // Restocks 15m after a 50m flight departing now
    }),
  ];

  it('pauses in Torn to catch a higher-profit restock only when allowPausesForRestock is enabled', () => {
    const withoutPause = generateTravelPlan(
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
        allowPausesForRestock: false,
      },
      now,
    );
    const withPause = generateTravelPlan(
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
      now,
    );

    // Without pause: leaves immediately for Chamois ($560K)
    assert.equal(withoutPause.trips[0]?.items[0]?.itemId, 273);
    assert.equal(withoutPause.trips[0]?.waitMinutes ?? 0, 0);

    // With pause: waits 17m in Torn (15m nominal + 2m -3% fast-flight buffer),
    // guaranteeing even a 48m fast flight lands at or after the 65m Panda restock ($2.8M > $560K).
    assert.equal(withPause.trips[0]?.items[0]?.itemId, 274);
    assert.equal(withPause.trips[0]?.waitMinutes, 17);
    assert.equal(withPause.trips[0]?.departAt, new Date(now + 17 * 60_000).toISOString());
    assert.ok(withPause.summary.totalProfit > withoutPause.summary.totalProfit);
    assert.match(withPause.trips[0]?.note ?? '', /Wait 17m for restock/);
  });

  it('does not pause when waiting cannot increase profit or respectAbroadStock is off', () => {
    const tightWindow = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        bagMode: 'single',
        travelMethod: 'business',
        autoShiftHours: 1, // 60m horizon -> waiting 15m + 50m flight = 65m (does not fit!)
        preferredEndLocation: 'abroad',
        enabledCountries: ['swi'],
        respectAbroadStock: true,
        minStockOnLanding: 0,
        allowPausesForRestock: true,
      },
      now,
    );
    assert.equal(tightWindow.trips[0]?.items[0]?.itemId, 273);
    assert.equal(tightWindow.trips[0]?.waitMinutes ?? 0, 0);

    const ignoreStock = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        bagMode: 'single',
        travelMethod: 'business',
        autoShiftHours: 2,
        preferredEndLocation: 'abroad',
        enabledCountries: ['swi'],
        respectAbroadStock: false,
        allowPausesForRestock: true,
      },
      now,
    );
    assert.equal(ignoreStock.trips[0]?.items[0]?.itemId, 274);
    assert.equal(ignoreStock.trips[0]?.waitMinutes ?? 0, 0);
  });

  it('fills long pauses before a razor-sharp restock wave with the best nearby round trip without moving the target departure', () => {
    // Mirrors Airstrip setup & screenshot's razor-sharp Xanax spike:
    // Japan Xanax restocks to 2,200 and drains at 100/min (hits <1,000 in just 12m!), locking Japan's departure.
    // Mexico RT=36m, Canada RT=56m, Japan RT=300m (transfer=2m).
    const fillerItems: TravelMarketItem[] = [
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
        market_price: 873_000, // ~$173K unit profit -> ~$5.02M for 29 items
        avg_drain_per_min: 100,
        avg_restock_qty: 2200,
        avg_restock_interval_min: 300,
        predicted_next_restock_at: new Date(now + (66 + 149) * 60_000).toISOString(),
      }),
      makeItem({
        country_code: 'mex',
        country_name: 'Mexico',
        country_short_name: 'Mexico',
        country_tier: 1,
        standard_min: 24,
        airstrip_min: 17,
        private_min: 12,
        business_min: 7,
        item_id: 258,
        item_name: 'Jaguar Plushie',
        category: 'plushie',
        stock: 2000,
        cost: 10_000,
        market_price: 15_000, // $145K for 29
      }),
      makeItem({
        country_code: 'can',
        country_name: 'Canada',
        country_short_name: 'Canada',
        country_tier: 1,
        standard_min: 39,
        airstrip_min: 27,
        private_min: 19,
        business_min: 12,
        item_id: 261,
        item_name: 'Wolverine Plushie',
        category: 'plushie',
        stock: 2000,
        cost: 30,
        market_price: 22_030, // $638K for 29 (beats Mexico inside 66m gap!)
      }),
    ];

    // Baseline with only Japan enabled: waits >60m before departing for Japan
    const japOnly = generateTravelPlan(
      fillerItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'airstrip',
        autoShiftHours: 8,
        preferredEndLocation: 'abroad',
        enabledCountries: ['jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      now,
    );
    const japOnlyTrip = japOnly.trips.find((t) => t.countryCode === 'jap')!;
    assert.ok(japOnlyTrip && (japOnlyTrip.waitMinutes ?? 0) >= 66);
    const expectedJapDepart = japOnlyTrip.departAt;
    const expectedJapLand = japOnlyTrip.landAbroadAt;

    // With Mexico & Canada enabled: Canada (56m, $638K) fills the >=66m pause, shrinking Japan's wait by 56m!
    const withFillers = generateTravelPlan(
      fillerItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'airstrip',
        autoShiftHours: 8,
        preferredEndLocation: 'abroad',
        enabledCountries: ['mex', 'can', 'jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      now,
    );
    const japAfter = withFillers.trips.find((t) => t.countryCode === 'jap')!;
    assert.ok(japAfter);
    assert.equal(japAfter.departAt, expectedJapDepart);
    assert.equal(japAfter.landAbroadAt, expectedJapLand);
    assert.equal(japAfter.waitMinutes, (japOnlyTrip.waitMinutes ?? 0) - 56);
    assert.equal(withFillers.trips[0]?.countryCode, 'can');
    assert.ok(withFillers.summary.totalProfit > japOnly.summary.totalProfit);
    // Trips stay sequentially numbered and non-overlapping
    for (let i = 0; i < withFillers.trips.length; i++) {
      assert.equal(withFillers.trips[i].tripNumber, i + 1);
      if (i > 0) {
        const prevEnd = Date.parse(withFillers.trips[i - 1].returnAt!) + 2 * 60_000;
        const curStart = Date.parse(withFillers.trips[i].departAt);
        assert.ok(curStart >= prevEnd, `trip ${i + 1} overlapped trip ${i}`);
      }
    }
  });

  it('chains multiple short trips inside a longer pause when 2x short beats 1x medium', () => {
    const chainItems: TravelMarketItem[] = [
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
        avg_restock_qty: 1600,
        avg_restock_interval_min: 300,
        predicted_next_restock_at: new Date(now + (80 + 149) * 60_000).toISOString(),
      }),
      makeItem({
        country_code: 'mex',
        country_name: 'Mexico',
        country_short_name: 'Mexico',
        country_tier: 1,
        standard_min: 24,
        airstrip_min: 17,
        private_min: 12,
        business_min: 7,
        item_id: 258,
        item_name: 'Jaguar Plushie',
        category: 'plushie',
        stock: 5000,
        cost: 10_000,
        market_price: 25_000, // $435K per trip -> 2x = $870K in 72m!
      }),
      makeItem({
        country_code: 'can',
        country_name: 'Canada',
        country_short_name: 'Canada',
        country_tier: 1,
        standard_min: 39,
        airstrip_min: 27,
        private_min: 19,
        business_min: 12,
        item_id: 261,
        item_name: 'Wolverine Plushie',
        category: 'plushie',
        stock: 5000,
        cost: 30,
        market_price: 20_030, // $580K once in 56m (< $870K); mex+can=92m misses 86m cutoff!
      }),
    ];

    const plan = generateTravelPlan(
      chainItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'airstrip',
        autoShiftHours: 8,
        preferredEndLocation: 'abroad',
        enabledCountries: ['mex', 'can', 'jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      now,
    );
    const japIdx = plan.trips.findIndex((t) => t.countryCode === 'jap');
    assert.ok(japIdx >= 2, `expected 2 Mexico fillers before Japan, got ${JSON.stringify(plan.trips.map((t) => t.countryCode))}`);
    const mexCountBeforeJap = plan.trips.slice(0, japIdx).filter((t) => t.countryCode === 'mex').length;
    assert.equal(mexCountBeforeJap, 2);
  });

  it('skips unprofitable fillers when BCT cost exceeds short-trip profit and protects later trip stock', () => {
    const bctItems: TravelMarketItem[] = [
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
        market_price: 1_200_000, // Huge margin clears BCT
        avg_drain_per_min: 100,
        avg_restock_qty: 2200,
        avg_restock_interval_min: 300,
        predicted_next_restock_at: new Date(now + (60 + 64) * 60_000).toISOString(),
      }),
      makeItem({
        country_code: 'mex',
        country_name: 'Mexico',
        country_short_name: 'Mexico',
        country_tier: 1,
        standard_min: 24,
        airstrip_min: 17,
        private_min: 12,
        business_min: 7,
        item_id: 258,
        item_name: 'Jaguar Plushie',
        category: 'plushie',
        stock: 2000,
        cost: 10_000,
        market_price: 15_000, // $145K < $6.18M BCT -> MUST NOT fly filler for a loss!
      }),
    ];

    const bctPlan = generateTravelPlan(
      bctItems,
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
      now,
    );
    assert.equal(bctPlan.trips.filter((t) => t.countryCode === 'mex').length, 0);
    assert.equal(bctPlan.trips[0]?.countryCode, 'jap');
    assert.ok((bctPlan.trips[0]?.waitMinutes ?? 0) >= 60);
  });

  it('fills a 38m Airstrip gap with Mexico (36m) leaving 2m wait while preserving target landing time', () => {
    const narrowGapItems: TravelMarketItem[] = [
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
        avg_restock_interval_min: 300,
        // Nominal 33m + 5m -3% fast-flight buffer = 38m wait before Japan!
        predicted_next_restock_at: new Date(now + (33 + 149) * 60_000).toISOString(),
      }),
      makeItem({
        country_code: 'mex',
        country_name: 'Mexico',
        country_short_name: 'Mexico',
        country_tier: 1,
        standard_min: 24,
        airstrip_min: 17,
        private_min: 12,
        business_min: 7,
        item_id: 258,
        item_name: 'Jaguar Plushie',
        category: 'plushie',
        stock: 2000,
        cost: 10_000,
        market_price: 15_000,
      }),
    ];

    const japOnly = generateTravelPlan(
      narrowGapItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'airstrip',
        autoShiftHours: 6,
        preferredEndLocation: 'abroad',
        enabledCountries: ['jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      now,
    );
    const japOnlyWait = japOnly.trips[0]?.waitMinutes ?? 0;
    assert.ok(japOnlyWait >= 36 && japOnlyWait <= 40, `expected ~38m wait, got ${japOnlyWait}`);

    const withMex = generateTravelPlan(
      narrowGapItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 29,
        bagMode: 'single',
        travelMethod: 'airstrip',
        autoShiftHours: 6,
        preferredEndLocation: 'abroad',
        enabledCountries: ['mex', 'jap'],
        respectAbroadStock: true,
        minStockOnLanding: 1000,
        allowPausesForRestock: true,
      },
      now,
    );
    assert.equal(withMex.trips[0]?.countryCode, 'mex');
    assert.equal(withMex.trips[1]?.countryCode, 'jap');
    assert.ok((withMex.trips[1]?.waitMinutes ?? 0) <= japOnlyWait - 36);
    assert.ok(withMex.summary.totalProfit > japOnly.summary.totalProfit);
    assert.ok(Date.parse(withMex.trips[1]!.departAt) >= Date.parse(withMex.trips[0]!.returnAt!) + 2 * 60_000);
  });

  it('eliminates long pauses (>= minRT) across an 11-country Airstrip schedule like the reported timeline', () => {
    // All 11 countries active so beam search is genuinely crowded and the post-pass must catch leftover gaps.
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
    const market: TravelMarketItem[] = [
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
          stock: 4000,
          cost: 1000,
          market_price: 1000 + c.profit,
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
        predicted_next_restock_at: new Date(now + (66 + 149) * 60_000).toISOString(),
      }),
    ];

    const plan = generateTravelPlan(
      market,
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
      now,
    );

    // No trip in the 12h Airstrip plan should sit idle >= 36m (Mexico round trip) while profitable short trips are in stock.
    for (const t of plan.trips) {
      assert.ok(
        (t.waitMinutes ?? 0) < 36,
        `trip #${t.tripNumber} (${t.countryCode}) left an unfilled ${t.waitMinutes}m pause`,
      );
    }
  });

  it('directly exercises post-pass gap filling and leavesLaterTripsValid when beam would skip fillers', () => {
    // 25+ countries/items isn't needed — a razor-sharp 2nd Japan wave after a 1st Mexico trip
    // plus tight Mexico stock on a later trip verifies stock reservation safety.
    const tightItems: TravelMarketItem[] = [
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
        avg_restock_interval_min: 300,
        predicted_next_restock_at: new Date(now + (66 + 149) * 60_000).toISOString(),
      }),
      makeItem({
        country_code: 'mex',
        country_name: 'Mexico',
        country_short_name: 'Mexico',
        country_tier: 1,
        standard_min: 24,
        airstrip_min: 17,
        private_min: 12,
        business_min: 7,
        item_id: 258,
        item_name: 'Jaguar Plushie',
        category: 'plushie',
        stock: 1050, // First trip takes 29 -> 1021 left; second trip would drop to 992 < 1000!
        cost: 10_000,
        market_price: 15_000,
      }),
    ];

    const plan = generateTravelPlan(
      tightItems,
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
      now,
    );
    // At most 2 Mexico trips can happen (1050 -> 1021 -> 992 blocked!), never dropping below 1000 on landing
    const mexTrips = plan.trips.filter((t) => t.countryCode === 'mex');
    assert.ok(mexTrips.length >= 1 && mexTrips.length <= 2, `unexpected mex count ${mexTrips.length}`);
    for (const t of mexTrips) {
      assert.ok((t.predictedStockOnLanding ?? 0) >= 1000);
    }
  });
});

describe('new player Level 15 defaults & level parsing', () => {
  it('defaults to Travel 2.0 Level 15 base capacity (10) and standard flights', () => {
    assert.equal(DEFAULT_PLANNER_SETTINGS.capacity, 10);
    assert.equal(DEFAULT_PLANNER_SETTINGS.travelMethod, 'standard');
  });

  it('parses player level from Torn profile payload', () => {
    const low = parseTornProfileStatus({ player_id: 123, name: 'Newbie', level: 12, status: { state: 'Okay' } });
    const high = parseTornProfileStatus({ player_id: 456, name: 'Flyer', level: 42, status: { state: 'Okay' } });
    assert.equal(low.level, 12);
    assert.equal(high.level, 42);
  });
});

describe('Max. cash per trip (infinite vs wallet cashOnHand)', () => {
  const now = Date.parse('2026-12-29T10:00:00.000Z');
  const items: TravelMarketItem[] = [
    makeItem({
      country_code: 'haw',
      country_name: 'Hawaii',
      country_short_name: 'Hawaii',
      country_tier: 2,
      standard_min: 127,
      airstrip_min: 89,
      private_min: 63,
      business_min: 38,
      item_id: 421,
      item_name: 'Large Suitcase',
      category: 'other',
      stock: 100,
      cost: 10_000_000,
      market_price: 10_500_000,
    }),
    makeItem({
      country_code: 'uni',
      country_name: 'United Kingdom',
      country_short_name: 'UK',
      country_tier: 2,
      standard_min: 151,
      airstrip_min: 106,
      private_min: 76,
      business_min: 45,
      item_id: 266,
      item_name: 'Nessie Plushie',
      category: 'plushie',
      stock: 500,
      cost: 200,
      market_price: 40_000,
    }),
  ];

  it('treats maxCashPerTrip=null (∞) as truly unlimited when in Torn even if wallet cashOnHand is 0 or tiny', () => {
    const withZeroWallet = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        travelMethod: 'business',
        autoShiftHours: 4,
        cashOnHand: 0,
        maxCashPerTrip: null,
        applyMarketTax: false,
        respectAbroadStock: true,
        minStockOnLanding: 0,
      },
      now,
    );
    assert.ok(withZeroWallet.trips.length > 0);
    assert.equal(withZeroWallet.trips[0].items[0]?.itemId, 421);
    assert.equal(withZeroWallet.trips[0].items[0]?.qty, 28);
    assert.ok(withZeroWallet.evaluatedItems.some((e) => e.item.item_id === 421 && e.maxAffordableQty === 28));

    const withSmallWallet = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        travelMethod: 'business',
        autoShiftHours: 4,
        cashOnHand: 5_000,
        maxCashPerTrip: null,
        applyMarketTax: false,
        respectAbroadStock: true,
        minStockOnLanding: 0,
      },
      now,
    );
    assert.equal(withSmallWallet.trips[0].items[0]?.itemId, 421);
    assert.equal(withSmallWallet.trips[0].items[0]?.qty, 28);
  });

  it('still caps an already active in-flight trip to live wallet cashOnHand while future Torn trips use ∞', () => {
    const plan = generateTravelPlan(
      items,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 28,
        travelMethod: 'business',
        autoShiftHours: 6,
        cashOnHand: 5_000,
        maxCashPerTrip: null,
        applyMarketTax: false,
        respectAbroadStock: true,
        minStockOnLanding: 0,
      },
      now,
      {
        currentTravel: {
          status: 'flying_to',
          countryCode: 'uni',
          countryName: 'United Kingdom',
          timeLeftMinutes: 10,
          arrivesAtIso: new Date(now + 10 * 60_000).toISOString(),
        },
      },
    );
    assert.equal(plan.trips[0].isCurrentTrip, true);
    assert.ok(plan.trips[0].totalCashNeeded <= 5_000);
    assert.equal(plan.trips[0].items[0]?.qty, 25); // floor(5000 / 200)
    // Subsequent trip from Torn uses ∞ -> full 28x Large Suitcase
    assert.equal(plan.trips[1]?.items[0]?.itemId, 421);
    assert.equal(plan.trips[1]?.items[0]?.qty, 28);
  });
});

describe('BETA cash split (buy in Torn vs carry on flight)', () => {
  const now = Date.parse('2026-12-29T10:00:00.000Z');
  const plushItems: TravelMarketItem[] = [
    makeItem({
      country_code: 'uni',
      country_name: 'United Kingdom',
      country_short_name: 'UK',
      country_tier: 2,
      standard_min: 151,
      airstrip_min: 106,
      private_min: 76,
      business_min: 45,
      item_id: 266,
      item_name: 'Nessie Plushie',
      category: 'plushie',
      stock: 500,
      cost: 20_000, // 10 × $20K = $200K inbound cost
      market_price: 60_000,
    }),
  ];

  const mkCatalog = (sellPrice: number) => [
    {
      country_code: 'uni' as const,
      country_name: 'United Kingdom',
      item_id: 206,
      item_name: 'Xanax',
      category: 'drug' as const,
      shop_name: 'Black Market',
      is_black_market: true,
      shop_buy_price: sellPrice,
      static_sell_price: sellPrice,
      live_cost: sellPrice,
      live_stock: 10,
      market_price: 10_000, // 10 × $10K = $100K buy-here cost
      bazaar_average: null,
      lowest_price: null,
      city_buy_price: null,
      city_buy_shop_name: null,
      market_updated_at: null,
      bazaar_updated_at: null,
      catalog_updated_at: new Date(now).toISOString(),
    },
  ];

  it('sets carryFlightCash to 0 when outbound sale proceeds cover the full return load', () => {
    const plan = generateTravelPlan(
      plushItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 10,
        travelMethod: 'business',
        autoShiftHours: 4,
        enabledCountries: ['uni'],
        outboundCityOnly: false,
      },
      now,
      {
        foreignCatalog: mkCatalog(25_000), // 10 × $25K = $250K rev >= $200K inbound!
        marketListingsByItem: { 206: [{ price: 10_000, amount: 10 }] },
      },
    );
    const t = plan.trips[0];
    assert.equal(t.buyHereCash, 100_000);
    assert.equal(t.carryFlightCash, 0);
    assert.equal(t.totalCashNeeded, 100_000);
  });

  it('splits partial shortfall into buyHereCash and carryFlightCash', () => {
    const plan = generateTravelPlan(
      plushItems,
      {
        ...DEFAULT_PLANNER_SETTINGS,
        capacity: 10,
        travelMethod: 'business',
        autoShiftHours: 4,
        enabledCountries: ['uni'],
        minStockOnLanding: 0,
        outboundCityOnly: false,
      },
      now,
      {
        foreignCatalog: mkCatalog(15_000), // 10 × $15K = $150K rev < $200K inbound -> fly $50K!
        marketListingsByItem: { 206: [{ price: 10_000, amount: 10 }] },
      },
    );
    const t = plan.trips[0];
    assert.equal(t.buyHereCash, 100_000);
    assert.equal(t.carryFlightCash, 50_000);
    assert.equal(t.totalCashNeeded, 150_000);
  });
});
