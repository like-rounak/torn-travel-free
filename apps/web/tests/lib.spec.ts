import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLANNER_SETTINGS } from '@torn-travel/core';
import {
  formatCashInputValue,
  formatClock,
  formatCountdown,
  formatDurationShort,
  formatFlightHHMM,
  formatMoney,
  parseCashInput,
  resolveTimeOnlyWindow,
  toLocalDateTimeInput,
  toLocalTimeInput,
} from '@/lib/format';
import { decodeSettingsCode, encodeSettingsCode } from '@/lib/settings-codec';
import {
  TornApiError,
  fetchCityShopsLiveClient,
  fetchItemMarketListingsClient,
  fetchTornUserSnapshotClient,
  maskApiKey,
} from '@/lib/torn-client';
import { GET as getMarketRoute } from '@/app/api/market/route';
import { loadMarketFeed } from '@/lib/market-feed';

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('web lib format helpers', () => {
  it('formats money, durations, countdowns, clocks, and datetime inputs', () => {
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney(1_500_000_000)).toBe('$1.50B');
    expect(formatMoney(150_000_000)).toBe('$150.0M');
    expect(formatMoney(2_500_000)).toBe('$2.50M');
    expect(formatMoney(150_000)).toBe('$150K');
    expect(formatMoney(12_500)).toBe('$12.5K');
    expect(formatMoney(-400)).toBe('-$400');
    expect(formatMoney(1234, false)).toBe('$1,234');
    expect(formatFlightHHMM(125)).toBe('02:05');
    expect(formatDurationShort(45)).toBe('45m');
    expect(formatDurationShort(120)).toBe('2h');
    expect(formatDurationShort(125)).toBe('2h 5m');
    const now = Date.parse('2026-12-29T10:00:00Z');
    expect(formatCountdown(null, now)).toBe('—');
    expect(formatCountdown(new Date(now - 5000).toISOString(), now)).toBe('Now');
    expect(formatCountdown(new Date(now + 90_000).toISOString(), now)).toBe('1m 30s');
    expect(formatCountdown(new Date(now + 3700_000).toISOString(), now)).toBe('1h 01m');
    expect(formatClock('2026-12-29T14:30:00Z', 'tct', '24h')).toContain('14:30');
    expect(formatClock('invalid', 'tct', '24h')).toBe('—');
    expect(toLocalDateTimeInput('2026-12-29T10:00:00Z', now)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(toLocalDateTimeInput('invalid', now)).toBe('');
    expect(toLocalTimeInput('2026-12-29T10:00:00Z', now)).toMatch(/^\d{2}:\d{2}$/);
    expect(toLocalTimeInput('invalid', now)).toBe('');

    const sameDay = resolveTimeOnlyWindow('08:00', '16:30', now);
    expect(sameDay?.isOvernight).toBe(false);
    expect(Date.parse(sameDay!.endTimeIso) - Date.parse(sameDay!.startTimeIso)).toBe(8.5 * 3600_000);

    const overnight = resolveTimeOnlyWindow('22:00', '06:00', now);
    expect(overnight?.isOvernight).toBe(true);
    expect(Date.parse(overnight!.endTimeIso) - Date.parse(overnight!.startTimeIso)).toBe(8 * 3600_000);
    expect(resolveTimeOnlyWindow('25:00', '06:00', now)).toBeNull();

    // Shorthand cash parser & formatter
    expect(parseCashInput('10k')).toEqual({ ok: true, value: 10_000 });
    expect(parseCashInput('100K')).toEqual({ ok: true, value: 100_000 });
    expect(parseCashInput('1m')).toEqual({ ok: true, value: 1_000_000 });
    expect(parseCashInput('1.5m')).toEqual({ ok: true, value: 1_500_000 });
    expect(parseCashInput('2.25b')).toEqual({ ok: true, value: 2_250_000_000 });
    expect(parseCashInput('100000')).toEqual({ ok: true, value: 100_000 });
    expect(parseCashInput('$1,500,000')).toEqual({ ok: true, value: 1_500_000 });
    expect(parseCashInput('0')).toEqual({ ok: true, value: 0 });
    expect(parseCashInput('')).toEqual({ ok: true, value: null });
    expect(parseCashInput('∞')).toEqual({ ok: true, value: null });
    expect(parseCashInput('inf')).toEqual({ ok: true, value: null });
    expect(parseCashInput('-5m')).toEqual({ ok: false });
    expect(parseCashInput('abc')).toEqual({ ok: false });
    expect(parseCashInput('9999999999999')).toEqual({ ok: false });
    expect(formatCashInputValue(null)).toBe('');
    expect(formatCashInputValue(0)).toBe('0');
    expect(formatCashInputValue(10_000)).toBe('10k');
    expect(formatCashInputValue(1_500_000)).toBe('1.5m');
    expect(formatCashInputValue(2_000_000_000)).toBe('2b');
    expect(formatCashInputValue(123_456)).toBe('123456');
  });
});

describe('settings codec', () => {
  it('encodes only diffs, strips cashOnHand & unknown keys, and rejects invalid codes', () => {
    const code = encodeSettingsCode({
      ...DEFAULT_PLANNER_SETTINGS,
      capacity: 29,
      cashOnHand: 999_999,
      allowPausesForRestock: false,
    });
    expect(code.startsWith('tt3:')).toBe(true);
    const decoded = decodeSettingsCode(code);
    expect(decoded.capacity).toBe(29);
    expect(decoded.allowPausesForRestock).toBe(false);
    expect('cashOnHand' in decoded).toBe(false);
    expect('travelMethod' in decoded).toBe(false);
    const legacyDecoded = decodeSettingsCode(encodeSettingsCode({ ...DEFAULT_PLANNER_SETTINGS, capacity: 21 }, 'tt2'));
    expect(legacyDecoded.capacity).toBe(21);

    const stripped = decodeSettingsCode(JSON.stringify({ capacity: 18, cashOnHand: 123, evil: 'x' }));
    expect(stripped).toEqual({ capacity: 18 });
    const hardened = decodeSettingsCode(
      '{"capacity":999,"travelMethod":"teleport","__proto__":{"polluted":true},"enabledCountries":["swi","zzz"],"blacklistedOutboundItemIds":[206,-5,"bad"],"enabledCategories":{"plushie":false,"drug":"nope"},"returnBefore":{"drug":{"enabled":true,"leewayMinutes":999}},"priceOverrides":{"206":{"cost":100,"sellPrice":-5},"__proto__":{"cost":1}}}',
    );
    expect(hardened.capacity).toBe(100);
    expect(hardened.travelMethod).toBeUndefined();
    expect(hardened.enabledCountries).toEqual(['swi']);
    expect(hardened.blacklistedOutboundItemIds).toEqual([206]);
    expect(hardened.enabledCategories?.plushie).toBe(false);
    expect(hardened.enabledCategories?.drug).toBe(true);
    expect(hardened.returnBefore?.drug).toEqual({ enabled: true, leewayMinutes: 180 });
    expect(hardened.priceOverrides).toEqual({ 206: { cost: 100 } });
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    expect(() => decodeSettingsCode('x'.repeat(17_000))).toThrow(/too large/);
    expect(() => decodeSettingsCode('   ')).toThrow();
    expect(() => decodeSettingsCode('[]')).toThrow();
  });
});

describe('torn-client', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('classifies fatal vs rate-limited TornApiError codes and masks keys', () => {
    for (const c of [1, 2, 10, 13, 18]) {
      expect(new TornApiError('fatal', c).fatalKey).toBe(true);
    }
    for (const c of [5, 8, 9, 14]) {
      expect(new TornApiError('rl', c).rateLimited).toBe(true);
    }
    expect(maskApiKey('123456')).toBe('••••');
    expect(maskApiKey('abcdefghijklmnop')).toBe('••••mnop');
  });

  it('fetches limited user snapshot with v2 travelinventory, OC, and ranked wars', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('selections=info')) return jsonRes({ access_level: 3, access_type: 'Limited Access' });
      if (url.includes('/user/?selections=')) {
        return jsonRes({
          player_id: 3815420,
          name: 'Lithium69',
          level: 45,
          money_onhand: 2_000_000,
          status: { state: 'Abroad', description: 'In Switzerland' },
        });
      }
      if (url.includes('travelinventory')) {
        return jsonRes({
          travelinventory: {
            capacity: { base: 29, special: 5 },
            inventory: [
              { id: 273, item: { id: 273, name: 'Chamois Plushie' } },
              { id: 273, item: { id: 273, name: 'Chamois Plushie' } },
              { item: null },
            ],
          },
        });
      }
      if (url.includes('organizedcrime')) return jsonRes({ organizedCrime: { ready_at: nowSec + 3600 } });
      if (url.includes('rankedwars')) return jsonRes({ rankedwars: [{ start: nowSec + 7200 }] });
      return jsonRes({});
    });

    const snap = await fetchTornUserSnapshotClient('validkey123456');
    expect(snap.accessLevel).toBe('limited');
    expect(snap.status.bagCapacityBase).toBe(29);
    expect(snap.status.bagUsedSlots).toBe(2);
    expect(snap.status.bagFreeSlots).toBe(1);
    expect(snap.status.bagItems).toEqual([{ itemId: 273, itemName: 'Chamois Plushie', qty: 2 }]);
    expect(snap.status.timing?.ocReadyAtIso).toBeTruthy();
    expect(snap.status.timing?.rankedWarStartAtIso).toBeTruthy();
  });

  it('rejects short keys and throws TornApiError on fatal key errors', async () => {
    await expect(fetchTornUserSnapshotClient('abc')).rejects.toThrow(/valid Torn API key/);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonRes({ error: { code: 2, error: 'Incorrect key' } }));
    await expect(fetchTornUserSnapshotClient('badkey12345')).rejects.toMatchObject({ fatalKey: true, code: 2 });
  });
});

describe('market-feed & /api/market route', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('falls back to live Prombot/YATA/Weav3r when Supabase env is absent and dedupes concurrent calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('prombot')) {
        return jsonRes({ stocks: { swi: { update: 1700000000, stocks: [{ id: 273, name: 'Chamois', quantity: 80, cost: 400 }] } } });
      }
      if (url.includes('weav3r')) {
        return jsonRes({ items: [{ item_id: 273, item_name: 'Chamois', market_price: 20_000 }] });
      }
      return jsonRes({}, 500);
    });

    const [a, b] = await Promise.all([loadMarketFeed(), loadMarketFeed()]);
    expect(a.source).toBe('live-fallback');
    expect(a.items[0].item_id).toBe(273);
    expect(b.fetchedAtIso).toBe(a.fetchedAtIso);
    expect(fetchSpy.mock.calls.length).toBe(3); // deduped across concurrent requests!

    const res = await getMarketRoute(new Request('https://example.com/api/market'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=30');
    const etag = res.headers.get('ETag');
    expect(etag).toBeTruthy();
    const res304 = await getMarketRoute(new Request('https://example.com/api/market', { headers: { 'If-None-Match': etag! } }));
    expect(res304.status).toBe(304);
  });

  it('returns 500 from /api/market when market feed throws and covers telemetry helper state', async () => {
    const marketMod = await import('@/lib/market-feed');
    vi.spyOn(marketMod, 'loadMarketFeed').mockRejectedValueOnce(new Error('DB offline'));
    const errRes = await getMarketRoute(new Request('https://example.com/api/market'));
    expect(errRes.status).toBe(500);
    expect(errRes.headers.get('Cache-Control')).toBe('no-store');
    expect(await errRes.json()).toEqual({ error: 'Market feed temporarily unavailable.' });

    // Mock minimal localStorage + window for web telemetry helpers in node env
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('localStorage', fakeStorage);
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { sendBeacon: vi.fn().mockReturnValue(false) });

    const tel = await import('@/lib/telemetry');
    expect(tel.isTelemetryEnabled()).toBe(true);
    tel.savePendingTripIntent({
      countryCode: 'swi',
      suggestedItemId: 273,
      predictedStock: 100,
      dataAgeMin: 2,
      plannerMode: 'classic',
      travelMethod: 'business',
      preTripItemIds: [],
      startedAtMs: Date.now(),
    });
    expect(tel.loadPendingTripIntent()?.suggestedItemId).toBe(273);

    // Flush trip outcome on in_abroad -> returning
    tel.maybeFlushTripOutcome('in_abroad', {
      tornId: 1,
      name: 'X',
      state: 'Traveling',
      description: 'Returning to Torn from Switzerland',
      destination: 'Switzerland',
      destinationCode: 'swi',
      currentTravel: { status: 'returning', countryCode: 'swi', countryName: 'Switzerland', timeLeftMinutes: 20, arrivesAtIso: null },
      timeLeftSeconds: 1200,
      hasExactTimer: true,
      arrivesAtIso: null,
      departedAtIso: null,
      methodType: 'Business',
      isTraveling: true,
      isAbroad: false,
      hasPrivateIsland: false,
      bagItemIds: [273],
      checkedAtIso: new Date().toISOString(),
    });
    expect(fetchSpy).toHaveBeenCalled();
    expect(tel.loadPendingTripIntent()).toBeNull();

    // Flush works even after a page reload (prevStatus === null) while returning!
    fetchSpy.mockClear();
    tel.savePendingTripIntent({
      countryCode: 'swi',
      suggestedItemId: 273,
      predictedStock: 1200,
      dataAgeMin: 1,
      plannerMode: 'classic',
      travelMethod: 'business',
      preTripItemIds: [273],
      startedAtMs: Date.now() - 600_000,
    });
    tel.maybeFlushTripOutcome(null, {
      tornId: 1,
      name: 'X',
      state: 'Traveling',
      description: 'Returning to Torn from Switzerland',
      destination: 'Switzerland',
      destinationCode: 'swi',
      currentTravel: { status: 'returning', countryCode: 'swi', countryName: 'Switzerland', timeLeftMinutes: 20, arrivesAtIso: null },
      timeLeftSeconds: 1200,
      hasExactTimer: true,
      arrivesAtIso: null,
      departedAtIso: null,
      methodType: 'Business',
      isTraveling: true,
      isAbroad: false,
      hasPrivateIsland: false,
      bagItemIds: [273, 273, 273],
      checkedAtIso: new Date().toISOString(),
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(tel.loadPendingTripIntent()).toBeNull();

    // Landing back in_torn with empty travelinventory must NOT log a false miss_empty
    fetchSpy.mockClear();
    tel.savePendingTripIntent({
      countryCode: 'swi',
      suggestedItemId: 273,
      predictedStock: 1200,
      dataAgeMin: 1,
      plannerMode: 'classic',
      travelMethod: 'business',
      preTripItemIds: [],
      startedAtMs: Date.now() - 600_000,
    });
    tel.maybeFlushTripOutcome('returning', {
      tornId: 1,
      name: 'X',
      state: 'Okay',
      description: 'Okay',
      destination: null,
      destinationCode: null,
      currentTravel: { status: 'in_torn', countryCode: null, countryName: null, timeLeftMinutes: 0, arrivesAtIso: null },
      timeLeftSeconds: 0,
      hasExactTimer: true,
      arrivesAtIso: null,
      departedAtIso: null,
      methodType: null,
      isTraveling: false,
      isAbroad: false,
      hasPrivateIsland: false,
      bagItemIds: [],
      checkedAtIso: new Date().toISOString(),
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(tel.loadPendingTripIntent()).toBeNull();

    // Expired intent (>12h) returns null and clears storage
    fakeStorage.setItem(
      'torntravel.pendingTrip.v1',
      JSON.stringify({ countryCode: 'swi', suggestedItemId: 273, startedAtMs: Date.now() - 13 * 3600_000 }),
    );
    expect(tel.loadPendingTripIntent()).toBeNull();

    // Opt-out disables pending intents and clears saved intent
    tel.setTelemetryEnabled(false);
    expect(tel.isTelemetryEnabled()).toBe(false);
    tel.savePendingTripIntent({
      countryCode: 'swi',
      suggestedItemId: 273,
      predictedStock: 100,
      dataAgeMin: 2,
      plannerMode: 'classic',
      travelMethod: 'business',
      preTripItemIds: [],
      startedAtMs: Date.now(),
    });
    expect(tel.loadPendingTripIntent()).toBeNull();
    vi.unstubAllGlobals();
  });

  it('parses Torn v2 itemmarket listings (object & array shapes) sorted ascending and throws on API errors', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonRes({
          itemmarket: {
            listings: [
              { price: 2950, amount: 1 },
              { price: 0, amount: 5 },
              { price: 2500, amount: 1 },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonRes({
          itemmarket: [
            { cost: 3400, quantity: 2 },
            { cost: 3100, quantity: 1 },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonRes({ error: { code: 5, error: 'Too many requests' } }));

    const v2 = await fetchItemMarketListingsClient('validkey1234', 8);
    expect(v2).toEqual([
      { price: 2500, amount: 1 },
      { price: 2950, amount: 1 },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/market/8/itemmarket?limit=30&key=validkey1234'),
      expect.anything(),
    );

    const arr = await fetchItemMarketListingsClient('validkey1234', 8);
    expect(arr).toEqual([
      { price: 3100, amount: 1 },
      { price: 3400, amount: 2 },
    ]);

    await expect(fetchItemMarketListingsClient('validkey1234', 8)).rejects.toMatchObject({
      code: 5,
      rateLimited: true,
    });
    expect(await fetchItemMarketListingsClient('validkey1234', 0)).toEqual([]);
  });

  it('parses Torn v2 cityshops (array and keyed-map shapes), sums stock across shops, picks lowest price, and throws on API errors', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonRes({
          cityshops: [
            { name: 'Bits n Bobs', inventory: [{ id: 107, price: 360_000, in_stock: 4 }] },
            { name: 'Super Store', inventory: [{ item_id: 107, cost: 350_000, amount: 8 }, { id: 8, price: 2_500, quantity: 0 }] },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonRes({
          shops: {
            '1': { name: 'Jewelry', items: [{ id: 206, price: 750_000, stock: 5 }] },
          },
        }),
      )
      .mockResolvedValueOnce(jsonRes({ error: { code: 2, error: 'Incorrect key' } }));

    const res1 = await fetchCityShopsLiveClient('validkey1234');
    expect(res1[107]).toEqual({ price: 350_000, inStock: 12, shopName: 'Super Store' });
    expect(res1[8]).toEqual({ price: 2_500, inStock: 0, shopName: 'Super Store' });

    const res2 = await fetchCityShopsLiveClient('validkey1234');
    expect(res2[206]).toEqual({ price: 750_000, inStock: 5, shopName: 'Jewelry' });

    await expect(fetchCityShopsLiveClient('badkey1234')).rejects.toMatchObject({
      code: 2,
      fatalKey: true,
    });
  });
});
