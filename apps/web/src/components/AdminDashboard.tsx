'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Activity, Database, Lock, RefreshCw, TrendingUp } from 'lucide-react';
import { TORN_KEY_STORAGE_KEY } from '@/lib/torn-client';
import { formatDurationShort } from '@/lib/format';
import { CountryFlag } from './CountryFlag';
import type { CountryCode } from '@torn-travel/core';

const WORKER_ADMIN_URL =
  (process.env.NEXT_PUBLIC_WORKER_TELEMETRY_URL
    ? new URL(process.env.NEXT_PUBLIC_WORKER_TELEMETRY_URL).origin
    : 'https://torn-poller-cloudflare.rounaksaha13.workers.dev') + '/admin/summary';

interface AdminPayload {
  admin: { playerId: number; name: string };
  generatedAtIso: string;
  dbHealth: {
    db_bytes: number;
    free_tier_limit_bytes: number;
    oldest_event_at: string | null;
    newest_event_at: string | null;
    tables: Array<{ table_name: string; total_bytes: number; est_rows: number }>;
    exact_counts: Record<string, number>;
    recent_runs: Array<{
      id: number;
      job: string;
      status: string;
      fetched_count: number;
      changed_count: number;
      restock_count: number;
      duration_ms: number;
      error_message: string | null;
      ran_at: string;
    }>;
    cron_jobs: Array<{ jobname: string; schedule: string; active: boolean }>;
  };
  analytics: Array<{ day: string; event_name: string; variant: string; hit_count: number }>;
  accuracy: Array<{
    country_code: string;
    suggested_item_id: number;
    actual_item_id: number | null;
    outcome: string;
    planner_mode: string;
    sample_count: number;
  }>;
  velocity: Array<{
    country_code: CountryCode;
    item_id: number;
    item_name: string;
    restock_samples: number;
    cycle_samples: number;
    avg_restock_qty: number;
    avg_restock_interval_min: number | null;
    restock_interval_stddev_min: number | null;
    avg_stock_duration_min: number | null;
    avg_drain_per_min: number;
    confidence: number;
    calibrated_confidence: number;
    predicted_next_restock_at: string | null;
  }>;
}

function fmtMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AdminDashboard() {
  const [data, setData] = useState<AdminPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyInput, setKeyInput] = useState('');

  const load = useCallback(async (overrideKey?: string) => {
    setLoading(true);
    setError(null);
    const key = (overrideKey ?? (typeof window !== 'undefined' ? localStorage.getItem(TORN_KEY_STORAGE_KEY) : '') ?? '').trim();
    if (!key) {
      setError('Connect your Torn API key (Lithium69 #3815420) to verify admin access.');
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(WORKER_ADMIN_URL, {
        method: 'GET',
        headers: { 'X-Torn-Api-Key': key },
        cache: 'no-store',
      });
      const json = (await res.json()) as AdminPayload & { error?: string };
      if (!res.ok) {
        setData(null);
        setError(json.error || `Access denied (${res.status}).`);
        return;
      }
      setData(json);
    } catch {
      setError('Could not reach admin endpoint.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const totalClicks = (data?.analytics ?? []).reduce((s, r) => s + Number(r.hit_count || 0), 0);
  const outcomeCounts = (data?.accuracy ?? []).reduce(
    (acc, r) => {
      acc[r.outcome] = (acc[r.outcome] ?? 0) + Number(r.sample_count || 0);
      return acc;
    },
    {} as Record<string, number>,
  );
  const totalOutcomes = Object.values(outcomeCounts).reduce((s, v) => s + v, 0);
  const hitRate = totalOutcomes > 0 ? Math.round(((outcomeCounts.hit ?? 0) / totalOutcomes) * 100) : null;
  const dbPct = data
    ? Math.min(100, (data.dbHealth.db_bytes / Math.max(1, data.dbHealth.free_tier_limit_bytes)) * 100)
    : 0;

  return (
    <div className="min-h-screen bg-[#0b0c0e] text-[#eceef2]">
      <header className="sticky top-0 z-20 border-b border-[#20242c] bg-[#0b0c0e]/92 backdrop-blur">
        <div className="mx-auto flex h-[52px] max-w-[1440px] items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link href="/" className="text-[15px] font-semibold tracking-tight text-[#eceef2] hover:opacity-85">
              torn<span className="text-[#4c5463]">.</span>travel
            </Link>
            <span className="rounded bg-[#fbbf24]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#fbbf24]">
              ADMIN
            </span>
          </div>
          <div className="flex items-center gap-3 text-[12px]">
            {data && (
              <span className="text-[#9aa3b2]">
                {data.admin.name} <span className="font-mono-num text-[#677080]">#{data.admin.playerId}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1 rounded border border-[#20242c] bg-[#111317] px-2.5 py-1 text-[#9aa3b2] hover:border-[#3d4452] hover:text-[#eceef2]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Reload</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
        {!data && !loading && (
          <div className="mx-auto max-w-md rounded-lg border border-[#20242c] bg-[#111317] p-6">
            <div className="mb-3 flex items-center gap-2 text-[#fbbf24]">
              <Lock className="h-4 w-4" />
              <h1 className="text-[15px] font-semibold text-[#eceef2]">Admin verification required</h1>
            </div>
            <p className="text-[12px] text-[#9aa3b2]">
              {error || 'Server verifies your Torn player ID (3815420) directly with api.torn.com.'}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!keyInput.trim()) return;
                void load(keyInput.trim());
              }}
              className="mt-4 space-y-2.5"
            >
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Paste Lithium69 API key"
                autoComplete="off"
                className="w-full rounded border border-[#20242c] bg-[#16191f] px-3 py-2 text-[13px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
              />
              <div className="flex justify-between">
                <Link href="/" className="py-2 text-[12px] text-[#9aa3b2] hover:text-[#eceef2]">
                  Back to planner
                </Link>
                <button
                  type="submit"
                  className="rounded bg-[#eceef2] px-4 py-2 text-[12px] font-medium text-[#0b0c0e] hover:bg-white"
                >
                  Verify
                </button>
              </div>
            </form>
          </div>
        )}

        {loading && !data && (
          <div className="rounded-lg border border-[#20242c] bg-[#111317] px-6 py-12 text-center text-[13px] text-[#7c8596]">
            Verifying admin access with Torn API…
          </div>
        )}

        {data && (
          <>
            {/* Top KPI Strip */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-lg border border-[#20242c] bg-[#111317] p-4">
                <div className="flex items-center gap-1.5 text-[12px] text-[#7c8596]">
                  <Database className="h-3.5 w-3.5" /> DB usage (500 MB cap)
                </div>
                <div className="font-mono-num mt-1 text-xl font-semibold text-[#eceef2]">
                  {fmtMb(data.dbHealth.db_bytes)}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1a1d24]">
                  <div
                    className={dbPct > 80 ? 'h-full bg-[#f87171]' : dbPct > 60 ? 'h-full bg-[#fbbf24]' : 'h-full bg-[#4ade80]'}
                    style={{ width: `${Math.max(2, dbPct)}%` }}
                  />
                </div>
                <div className="font-mono-num mt-1 text-[11px] text-[#7c8596]">{dbPct.toFixed(1)}% used</div>
              </div>

              <div className="rounded-lg border border-[#20242c] bg-[#111317] p-4">
                <div className="text-[12px] text-[#7c8596]">Stock events logged</div>
                <div className="font-mono-num mt-1 text-xl font-semibold text-[#eceef2]">
                  {(data.dbHealth.exact_counts.stock_events ?? 0).toLocaleString()}
                </div>
                <div className="font-mono-num mt-1 text-[11px] text-[#7c8596]">
                  {data.dbHealth.oldest_event_at
                    ? `Since ${new Date(data.dbHealth.oldest_event_at).toLocaleDateString()}`
                    : '—'}
                </div>
              </div>

              <div className="rounded-lg border border-[#20242c] bg-[#111317] p-4">
                <div className="flex items-center gap-1.5 text-[12px] text-[#7c8596]">
                  <Activity className="h-3.5 w-3.5" /> Feature clicks (30d)
                </div>
                <div className="font-mono-num mt-1 text-xl font-semibold text-[#4ade80]">
                  {totalClicks.toLocaleString()}
                </div>
                <div className="font-mono-num mt-1 text-[11px] text-[#7c8596]">
                  {data.analytics.length} event-day buckets
                </div>
              </div>

              <div className="rounded-lg border border-[#20242c] bg-[#111317] p-4">
                <div className="flex items-center gap-1.5 text-[12px] text-[#7c8596]">
                  <TrendingUp className="h-3.5 w-3.5" /> Trip outcome hit rate
                </div>
                <div className="font-mono-num mt-1 text-xl font-semibold text-[#eceef2]">
                  {hitRate !== null ? `${hitRate}%` : 'No samples yet'}
                </div>
                <div className="font-mono-num mt-1 text-[11px] text-[#7c8596]">
                  {totalOutcomes} anonymous trips
                </div>
              </div>
            </div>

            {/* High-Velocity Prediction Confidence */}
            <section className="rounded-lg border border-[#20242c] bg-[#111317]">
              <div className="border-b border-[#20242c] px-4 py-3">
                <h2 className="text-[14px] font-semibold">High-velocity item prediction confidence</h2>
                <p className="text-[11px] text-[#7c8596]">
                  Calibrated confidence factors both cycle sample count and interval stability (CV = stddev / mean).
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-[12px]">
                  <thead className="border-b border-[#1c2027] text-[11px] text-[#7c8596]">
                    <tr>
                      <th className="px-4 py-2 font-normal">Item</th>
                      <th className="px-3 py-2 text-right font-normal">Cycles</th>
                      <th className="px-3 py-2 text-right font-normal">Interval ± σ</th>
                      <th className="px-3 py-2 text-right font-normal">Lasts</th>
                      <th className="px-3 py-2 text-right font-normal">Avg qty</th>
                      <th className="px-3 py-2 text-right font-normal">Drain/m</th>
                      <th className="px-3 py-2 text-right font-normal">Raw conf</th>
                      <th className="px-4 py-2 text-right font-normal">Calibrated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1a1d24]">
                    {data.velocity.map((v) => (
                      <tr key={`${v.country_code}-${v.item_id}`} className="hover:bg-[#16191f]/60">
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-2">
                            <CountryFlag code={v.country_code} size="sm" />
                            <span className="font-medium text-[#eceef2]">{v.item_name}</span>
                          </div>
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right text-[#9aa3b2]">{v.cycle_samples}</td>
                        <td className="font-mono-num px-3 py-2 text-right text-[#eceef2]">
                          {v.avg_restock_interval_min ? formatDurationShort(v.avg_restock_interval_min) : '—'}
                          {v.restock_interval_stddev_min !== null ? ` ±${v.restock_interval_stddev_min}m` : ''}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right text-[#9aa3b2]">
                          {v.avg_stock_duration_min ? formatDurationShort(v.avg_stock_duration_min) : '—'}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right text-[#9aa3b2]">
                          {v.avg_restock_qty?.toLocaleString() ?? '—'}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right text-[#9aa3b2]">
                          {Number(v.avg_drain_per_min || 0).toFixed(1)}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right text-[#677080]">
                          {(Number(v.confidence || 0) * 100).toFixed(0)}%
                        </td>
                        <td className="font-mono-num px-4 py-2 text-right">
                          <span
                            className={
                              v.calibrated_confidence >= 0.75
                                ? 'text-[#4ade80]'
                                : v.calibrated_confidence >= 0.45
                                  ? 'text-[#fbbf24]'
                                  : 'text-[#f87171]'
                            }
                          >
                            {(v.calibrated_confidence * 100).toFixed(0)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Analytics + Tables + Poller Runs */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="rounded-lg border border-[#20242c] bg-[#111317]">
                <div className="border-b border-[#20242c] px-4 py-3 text-[14px] font-semibold">
                  Anonymous click analytics (last 30d)
                </div>
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-[12px]">
                    <thead className="sticky top-0 bg-[#16191f] text-[11px] text-[#7c8596]">
                      <tr>
                        <th className="px-4 py-2 font-normal">Day</th>
                        <th className="px-2 py-2 font-normal">Event</th>
                        <th className="px-2 py-2 font-normal">Variant</th>
                        <th className="px-4 py-2 text-right font-normal">Hits</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1a1d24]">
                      {data.analytics.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-[#677080]">
                            No events recorded yet.
                          </td>
                        </tr>
                      ) : (
                        data.analytics.map((r, i) => (
                          <tr key={`${r.day}-${r.event_name}-${r.variant}-${i}`}>
                            <td className="font-mono-num px-4 py-1.5 text-[#7c8596]">{r.day}</td>
                            <td className="font-mono-num px-2 py-1.5 text-[#eceef2]">{r.event_name}</td>
                            <td className="font-mono-num px-2 py-1.5 text-[#9aa3b2]">{r.variant || '—'}</td>
                            <td className="font-mono-num px-4 py-1.5 text-right text-[#4ade80]">{r.hit_count}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-lg border border-[#20242c] bg-[#111317]">
                <div className="border-b border-[#20242c] px-4 py-3 text-[14px] font-semibold">
                  Database tables &amp; poller runs
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#1a1d24] text-[12px]">
                  <div className="p-3">
                    {data.dbHealth.tables.map((t) => (
                      <div key={t.table_name} className="flex justify-between py-1">
                        <span className="font-mono-num text-[#9aa3b2]">{t.table_name}</span>
                        <span className="font-mono-num text-[#eceef2]">{fmtMb(t.total_bytes)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="p-3">
                    {data.dbHealth.recent_runs.slice(0, 10).map((run) => (
                      <div key={run.id} className="flex items-center justify-between gap-2 py-1">
                        <div className="flex items-center gap-2">
                          <span className={`h-1.5 w-1.5 rounded-full ${run.status === 'ok' ? 'bg-[#4ade80]' : 'bg-[#f87171]'}`} />
                          <span className="font-mono-num text-[#eceef2]">{run.job}</span>
                          <span className="font-mono-num text-[11px] text-[#7c8596]">{run.duration_ms}ms</span>
                        </div>
                        <span className="font-mono-num text-[11px] text-[#677080]">
                          {new Date(run.ran_at).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
