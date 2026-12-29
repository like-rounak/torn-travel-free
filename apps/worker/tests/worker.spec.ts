import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../src/index';

const BASE_ENV: Env = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_SECRET_KEY: `sb_${'unit_test_dummy'}`,
  ADMIN_SECRET: 'super-admin-secret',
  TORN_PUBLIC_API_KEY: 'public-torn-key-123',
  TORN_EXCHANGE_API_KEY: 'te-key-123',
  RESEND_API_KEY: 're_test_123',
  ALERT_EMAIL_TO: 'ops@example.com',
  ALLOWED_ORIGINS: 'https://custom.torn-travel.test',
};

const ORIGIN = 'http://localhost:3000';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Cloudflare Worker backend', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('serves /health and / with keyFormat and feature flags, and 404 for unknown paths', async () => {
    const res = await worker.fetch(new Request('https://w.test/health'), BASE_ENV);
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.status).toBe('ok');
    expect(data.keyFormat).toBe('sb_secret');
    expect(data.alertsEnabled).toBe(true);

    const legacy = await worker.fetch(
      new Request('https://w.test/'),
      { ...BASE_ENV, SUPABASE_SECRET_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: 'eyJlegacy' },
    );
    expect(((await legacy.json()) as Record<string, unknown>).keyFormat).toBe('legacy_jwt');

    const miss = await worker.fetch(new Request('https://w.test/unknown'), BASE_ENV);
    expect(miss.status).toBe(404);
  });

  it('validates CORS, methods, size, events, and trip outcomes on /telemetry', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => jsonResponse({ ok: true }));

    // Disallowed origin -> 403
    expect(
      (await worker.fetch(new Request('https://w.test/telemetry', { method: 'POST', headers: { Origin: 'https://evil.example' } }), BASE_ENV)).status,
    ).toBe(403);

    // Arbitrary third-party .vercel.app origin -> 403 (prevents cross-site abuse)
    expect(
      (await worker.fetch(new Request('https://w.test/telemetry', { method: 'OPTIONS', headers: { Origin: 'https://evil-attacker.vercel.app' } }), BASE_ENV)).status,
    ).toBe(403);

    // Project's own Vercel preview preflight -> 204
    const pre = await worker.fetch(
      new Request('https://w.test/telemetry', { method: 'OPTIONS', headers: { Origin: 'https://torn-travel-free-git-develop-piefoodapp.vercel.app' } }),
      BASE_ENV,
    );
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('https://torn-travel-free-git-develop-piefoodapp.vercel.app');

    // Wrong method -> 405
    expect(
      (await worker.fetch(new Request('https://w.test/telemetry', { method: 'GET', headers: { Origin: ORIGIN } }), BASE_ENV)).status,
    ).toBe(405);

    // Oversized -> 413
    expect(
      (
        await worker.fetch(
          new Request('https://w.test/telemetry', {
            method: 'POST',
            headers: { Origin: ORIGIN },
            body: 'x'.repeat(600),
          }),
          BASE_ENV,
        )
      ).status,
    ).toBe(413);

    // Invalid JSON -> 400
    expect(
      (
        await worker.fetch(
          new Request('https://w.test/telemetry', { method: 'POST', headers: { Origin: ORIGIN }, body: '{bad' }),
          BASE_ENV,
        )
      ).status,
    ).toBe(400);

    // Unknown event -> 400
    expect(
      (
        await worker.fetch(
          new Request('https://w.test/telemetry', {
            method: 'POST',
            headers: { Origin: ORIGIN },
            body: JSON.stringify({ kind: 'event', eventName: 'hack_attempt' }),
          }),
          BASE_ENV,
        )
      ).status,
    ).toBe(400);

    // Valid event -> 204 and sanitized variant
    const evRes = await worker.fetch(
      new Request('https://w.test/telemetry', {
        method: 'POST',
        headers: { Origin: 'https://custom.torn-travel.test' },
        body: JSON.stringify({ kind: 'event', eventName: 'beta_toggle', variant: 'on$!bad' }),
      }),
      BASE_ENV,
    );
    expect(evRes.status).toBe(204);
    const rpcCall = fetchSpy.mock.calls.find((c) => String(c[0]).includes('increment_analytics_event'));
    expect(rpcCall).toBeTruthy();
    expect(JSON.parse(String(rpcCall![1]?.body))).toEqual({ p_event_name: 'beta_toggle', p_variant: 'onbad' });

    // Valid trip_outcome -> 204 bucketed to 15m UTC
    const outRes = await worker.fetch(
      new Request('https://w.test/telemetry', {
        method: 'POST',
        headers: { Origin: ORIGIN },
        body: JSON.stringify({
          kind: 'trip_outcome',
          countryCode: 'swi',
          suggestedItemId: 273,
          actualItemId: 273,
          outcome: 'hit',
          predictedStockBucket: '101-500',
          dataAgeBucket: '0-2m',
          plannerMode: 'beta',
          travelMethod: 'business',
          timeBucketIso: '2026-12-29T10:14:00.000Z',
        }),
      }),
      BASE_ENV,
    );
    expect(outRes.status).toBe(204);
    const outcomeCall = fetchSpy.mock.calls.find((c) => String(c[0]).includes('record_trip_outcome'));
    expect(JSON.parse(String(outcomeCall![1]?.body)).p_time_bucket).toBe('2026-12-29T10:00:00.000Z');
  });

  it('enforces admin player_id === 3815420 on /admin/summary and computes calibrated confidence', async () => {
    // Missing key -> 401
    expect(
      (await worker.fetch(new Request('https://w.test/admin/summary', { headers: { Origin: ORIGIN } }), BASE_ENV)).status,
    ).toBe(401);

    // Non-admin Torn ID -> 403
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ player_id: 999, name: 'Stranger' }));
    expect(
      (
        await worker.fetch(
          new Request('https://w.test/admin/summary', { headers: { Origin: ORIGIN, 'X-Torn-Api-Key': 'validkey123' } }),
          BASE_ENV,
        )
      ).status,
    ).toBe(403);

    // Admin #3815420 -> 200 with calibrated confidence
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('api.torn.com')) return jsonResponse({ player_id: 3815420, name: 'Lithium69' });
      if (url.includes('rpc/get_db_health')) return jsonResponse({ db_bytes: 50_000_000 });
      if (url.includes('analytics_daily_events')) return jsonResponse([{ day: '2026-12-29', event_name: 'page_view', variant: '', hit_count: 10 }]);
      if (url.includes('v_prediction_accuracy')) return jsonResponse([]);
      if (url.includes('stock_restock_stats')) {
        return jsonResponse([
          {
            country_code: 'swi',
            item_id: 273,
            restock_samples: 10,
            cycle_samples: 10,
            avg_restock_qty: 200,
            avg_restock_interval_min: 60,
            restock_interval_stddev_min: 6,
            avg_stock_duration_min: 40,
            avg_drain_per_min: 5,
            confidence: 1,
            predicted_next_restock_at: null,
          },
        ]);
      }
      if (url.includes('/items?select=id,name')) return jsonResponse([{ id: 273, name: 'Chamois Plushie' }]);
      if (url.includes('prediction_shadow_scores')) {
        return jsonResponse([
          { v2_err_min: 1.5, v1_err_min: 11.2, prombot_err_min: 6.4 },
          { v2_err_min: 3.5, v1_err_min: 8.8, prombot_err_min: null },
        ]);
      }
      return jsonResponse({});
    });

    const okRes = await worker.fetch(
      new Request('https://w.test/admin/summary', { headers: { Origin: ORIGIN, 'X-Torn-Api-Key': 'adminkey123' } }),
      BASE_ENV,
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      velocity: Array<{ calibrated_confidence: number; item_name: string }>;
      shadowLeaderboard: {
        semiMarkovV2: { count: number; maeMin: number; hit5mPct: number; hit10mPct: number };
        legacyIntervalV1: { count: number; maeMin: number };
        prombot: { count: number; maeMin: number };
      };
    };
    expect(body.velocity[0].item_name).toBe('Chamois Plushie');
    expect(body.velocity[0].calibrated_confidence).toBe(0.94); // cv=0.1 -> 1 - 0.065 = 0.935 -> 0.94
    expect(body.shadowLeaderboard.semiMarkovV2).toEqual({
      count: 2,
      maeMin: 2.5,
      hit5mPct: 100,
      hit10mPct: 100,
    });
    expect(body.shadowLeaderboard.legacyIntervalV1.maeMin).toBe(10);
    expect(body.shadowLeaderboard.prombot.count).toBe(1);
  });

  it('guards /trigger and averages top 20 traders (never min+max/2)', async () => {
    expect((await worker.fetch(new Request('https://w.test/trigger?job=stocks'), { ...BASE_ENV, ADMIN_SECRET: undefined })).status).toBe(403);
    expect(
      (await worker.fetch(new Request('https://w.test/trigger?job=stocks', { headers: { Authorization: 'Bearer wrong' } }), BASE_ENV)).status,
    ).toBe(401);
    expect(
      (await worker.fetch(new Request('https://w.test/trigger?job=bogus', { headers: { Authorization: 'Bearer super-admin-secret' } }), BASE_ENV)).status,
    ).toBe(400);

    // Build 25 traders: top 20 all bid 1000, bottom 5 bid 10 -> top-20 avg MUST be 1000, not (10+1000)/2 = 505!
    const traders = [
      ...Array.from({ length: 20 }, () => ({ price: 1000 })),
      ...Array.from({ length: 5 }, () => ({ price: 10 })),
    ];
    let capturedTraderPayload: Array<{ item_id: number; trader_price: number }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('all_best')) {
        return jsonResponse({ data: { '206': { item: 'Xanax', traders } } });
      }
      if (url.includes('all_prices')) {
        return jsonResponse({ data: [{ item_id: 273, item_name: 'Chamois', te_price: 20000 }] });
      }
      if (url.includes('rpc/upsert_trader_prices')) {
        capturedTraderPayload = JSON.parse(String(init?.body)).p_items;
        return jsonResponse({ upserted: 2 });
      }
      if (url.includes('prombot') || url.includes('yata')) {
        return jsonResponse({ stocks: { swi: { update: 1700000000, stocks: [{ id: 273, name: 'Chamois', quantity: 50, cost: 400 }] } } });
      }
      if (url.includes('weav3r')) {
        return jsonResponse({ items: [{ item_id: 273, item_name: 'Chamois', market_price: 20000 }] });
      }
      if (url.includes('tornflight.club')) {
        return jsonResponse({ items: [{ item_id: 273, item_name: 'Chamois', fc_value: 19500 }] });
      }
      if (url.includes('torn/items')) {
        return jsonResponse({
          items: [
            {
              id: 273,
              name: 'Chamois Plushie',
              value: {
                shops: [
                  { country: 'Torn', shop: 'Bits n Bobs', buy_price: 400, sell_price: 300 },
                  { country: 'United Kingdom', shop: 'Black Market', sell_price: 15000 },
                ],
              },
            },
          ],
        });
      }
      return jsonResponse({ ok: true });
    });

    const auth = { Authorization: 'Bearer super-admin-secret' };
    expect((await worker.fetch(new Request('https://w.test/trigger?job=traders', { headers: auth }), BASE_ENV)).status).toBe(200);
    expect(capturedTraderPayload.find((x) => x.item_id === 206)?.trader_price).toBe(1000);
    expect((await worker.fetch(new Request('https://w.test/trigger?job=stocks', { headers: auth }), BASE_ENV)).status).toBe(200);
    expect((await worker.fetch(new Request('https://w.test/trigger?job=market', { headers: auth }), BASE_ENV)).status).toBe(200);
    expect((await worker.fetch(new Request('https://w.test/trigger?job=flightclub', { headers: auth }), BASE_ENV)).status).toBe(200);
    expect((await worker.fetch(new Request('https://w.test/trigger?job=cityshop', { headers: auth }), BASE_ENV)).status).toBe(200);
    expect((await worker.fetch(new Request('https://w.test/trigger?job=prune', { headers: auth }), BASE_ENV)).status).toBe(200);
  });

  it('dispatches scheduled cron jobs and fires Resend email alert when DB > 400 MB', async () => {
    const calledUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('get_db_health')) return jsonResponse({ db_bytes: 420 * 1024 * 1024 });
      if (url.includes('prombot')) return jsonResponse({ stocks: { swi: { update: 1700000000, stocks: [{ id: 273, name: 'Chamois', quantity: 5, cost: 400 }] } } });
      if (url.includes('weav3r')) return jsonResponse({ items: [{ item_id: 273, item_name: 'Chamois', market_price: 21000 }] });
      if (url.includes('tornflight.club')) return jsonResponse({ items: [{ item_id: 273, item_name: 'Chamois', fc_value: 19500 }] });
      if (url.includes('all_best')) return jsonResponse({ data: {} });
      if (url.includes('all_prices')) return jsonResponse({ data: [{ item_id: 273, item_name: 'Chamois', te_price: 20000 }] });
      if (url.includes('torn/items')) {
        return jsonResponse({ items: [{ id: 273, name: 'Chamois', value: { shops: [{ country: 'Torn', shop: 'Shop', sell_price: 300 }] } }] });
      }
      return jsonResponse({ ok: true });
    });

    // 03:27 UTC -> prune + stocks
    await worker.scheduled(
      { scheduledTime: Date.parse('2026-12-29T03:27:00Z'), cron: '* * * * *' } as ScheduledEvent,
      BASE_ENV,
      {} as ExecutionContext,
    );
    expect(calledUrls.some((u) => u.includes('prune_stock_history'))).toBe(true);

    // 00:15 UTC -> cityshop
    await worker.scheduled(
      { scheduledTime: Date.parse('2026-12-29T00:15:00Z'), cron: '* * * * *' } as ScheduledEvent,
      BASE_ENV,
      {} as ExecutionContext,
    );
    expect(calledUrls.some((u) => u.includes('upsert_city_shop_prices'))).toBe(true);

    // 00:42 UTC -> DB > 400 MB alert
    await worker.scheduled(
      { scheduledTime: Date.parse('2026-12-29T00:42:00Z'), cron: '* * * * *' } as ScheduledEvent,
      BASE_ENV,
      {} as ExecutionContext,
    );
    expect(calledUrls.some((u) => u.includes('api.resend.com/emails'))).toBe(true);

    // 00:30 UTC -> market + flightclub + traders
    await worker.scheduled(
      { scheduledTime: Date.parse('2026-12-29T00:30:00Z'), cron: '* * * * *' } as ScheduledEvent,
      BASE_ENV,
      {} as ExecutionContext,
    );
    expect(calledUrls.some((u) => u.includes('upsert_market_prices'))).toBe(true);
    expect(calledUrls.some((u) => u.includes('upsert_flightclub_prices'))).toBe(true);
    expect(calledUrls.some((u) => u.includes('upsert_trader_prices'))).toBe(true);

    // Repeating identical market payload must skip Supabase RPC write via fingerprint deduplication
    const callsBeforeDup = calledUrls.length;
    await worker.scheduled(
      { scheduledTime: Date.parse('2026-12-29T00:40:00Z'), cron: '* * * * *' } as ScheduledEvent,
      BASE_ENV,
      {} as ExecutionContext,
    );
    expect(calledUrls.slice(callsBeforeDup).some((u) => u.includes('upsert_market_prices'))).toBe(false);
    expect(calledUrls.slice(callsBeforeDup).some((u) => u.includes('ingest_stock_snapshot'))).toBe(false);
  });

  it('handles upstream failures, 3x stock-down email alerts, invalid trip outcomes, and missing env safely', async () => {
    // Missing env returns cleanly
    await expect(
      worker.scheduled(
        { scheduledTime: Date.parse('2026-12-29T01:01:00Z'), cron: '* * * * *' } as ScheduledEvent,
        { SUPABASE_URL: '' },
        {} as ExecutionContext,
      ),
    ).resolves.toBeUndefined();

    // Invalid trip_outcome -> 400
    expect(
      (
        await worker.fetch(
          new Request('https://w.test/telemetry', {
            method: 'POST',
            headers: { Origin: ORIGIN },
            body: JSON.stringify({ kind: 'trip_outcome', countryCode: 'zzz', suggestedItemId: -1 }),
          }),
          BASE_ENV,
        )
      ).status,
    ).toBe(400);

    // Unknown telemetry kind -> 400
    expect(
      (
        await worker.fetch(
          new Request('https://w.test/telemetry', {
            method: 'POST',
            headers: { Origin: ORIGIN },
            body: JSON.stringify({ kind: 'weird' }),
          }),
          BASE_ENV,
        )
      ).status,
    ).toBe(400);

    // Admin Torn API error -> 401 and HTTP 502
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ error: { error: 'Bad key' } }));
    expect(
      (
        await worker.fetch(
          new Request('https://w.test/admin/summary', { headers: { Origin: ORIGIN, 'X-Torn-Api-Key': 'badkey12345' } }),
          BASE_ENV,
        )
      ).status,
    ).toBe(401);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({}, 503));
    expect(
      (
        await worker.fetch(
          new Request('https://w.test/admin/summary', { headers: { Origin: ORIGIN, 'X-Torn-Api-Key': 'badkey12345' } }),
          BASE_ENV,
        )
      ).status,
    ).toBe(502);

    // 3 consecutive stock failures -> fires stocks_down Resend alert
    const alertUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      alertUrls.push(url);
      if (url.includes('api.resend.com')) return jsonResponse({ id: 'email_1' });
      if (url.includes('log_poller_error')) return jsonResponse({ ok: true });
      return jsonResponse({}, 500);
    });
    for (let i = 1; i <= 3; i++) {
      await worker.scheduled(
        { scheduledTime: Date.parse(`2026-12-29T01:0${i}:00Z`), cron: '* * * * *' } as ScheduledEvent,
        BASE_ENV,
        {} as ExecutionContext,
      );
    }
    expect(alertUrls.some((u) => u.includes('api.resend.com/emails'))).toBe(true);
    expect(alertUrls.some((u) => u.includes('log_poller_error'))).toBe(true);

    // Secrets in poller errors must be redacted before writing to public-read poller_runs
    let loggedErrBody = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('log_poller_error')) {
        loggedErrBody = String(init?.body ?? '');
        return jsonResponse({ ok: true });
      }
      throw new Error('upstream failed at https://api.torn.com/v2/torn/items?key=TOPSECRET999&x=1');
    });
    await worker.fetch(
      new Request('https://w.test/trigger?job=cityshop', { headers: { Authorization: 'Bearer super-admin-secret' } }),
      BASE_ENV,
    );
    expect(loggedErrBody).not.toContain('TOPSECRET999');
    expect(loggedErrBody).toContain('[redacted]');
  });
});
