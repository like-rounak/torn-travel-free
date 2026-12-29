'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Database,
  Lock,
  RefreshCw,
  Search,
  TrendingUp,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  COUNTRY_MAP,
  classifyItemCategory,
  tornItemImageUrl,
  type CountryCode,
  type ItemCategory,
} from '@torn-travel/core';
import { TORN_KEY_STORAGE_KEY } from '@/lib/torn-client';
import { formatDurationShort } from '@/lib/format';
import { CountryFlag } from './CountryFlag';

const WORKER_ADMIN_URL =
  (process.env.NEXT_PUBLIC_WORKER_TELEMETRY_URL
    ? new URL(process.env.NEXT_PUBLIC_WORKER_TELEMETRY_URL).origin
    : 'https://torn-poller-cloudflare.rounaksaha13.workers.dev') + '/admin/summary';

interface VelocityRow {
  country_code: CountryCode;
  item_id: number;
  item_name: string;
  category?: ItemCategory;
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
}

interface ShadowMetric {
  count: number;
  maeMin: number | null;
  hit5mPct: number | null;
  hit10mPct: number | null;
}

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
  shadowLeaderboard?: {
    semiMarkovV2: ShadowMetric;
    legacyIntervalV1: ShadowMetric;
    prombot: ShadowMetric;
  };
  velocity: VelocityRow[];
}

type SortCol =
  | 'item_name'
  | 'cycle_samples'
  | 'avg_restock_interval_min'
  | 'avg_stock_duration_min'
  | 'avg_restock_qty'
  | 'avg_drain_per_min'
  | 'confidence'
  | 'calibrated_confidence';

function fmtMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sortArrow(active: boolean, dir: 'asc' | 'desc') {
  if (!active) return <ArrowUpDown className="inline h-3 w-3 opacity-40" />;
  return dir === 'asc' ? (
    <ArrowUp className="inline h-3 w-3 text-[#eceef2]" />
  ) : (
    <ArrowDown className="inline h-3 w-3 text-[#eceef2]" />
  );
}

export function AdminDashboard() {
  const [data, setData] = useState<AdminPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyInput, setKeyInput] = useState('');

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<ItemCategory | 'all'>('all');
  const [sortCol, setSortCol] = useState<SortCol>('cycle_samples');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortCol(col);
      setSortDir(col === 'item_name' ? 'asc' : 'desc');
    }
  };

  const load = useCallback(async (overrideKey?: string) => {
    setLoading(true);
    setError(null);
    const key = (
      overrideKey ??
      (typeof window !== 'undefined' ? localStorage.getItem(TORN_KEY_STORAGE_KEY) : '') ??
      ''
    ).trim();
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

  const normalizedVelocity = useMemo(
    () =>
      (data?.velocity ?? []).map((v) => ({
        ...v,
        category: v.category ?? classifyItemCategory(v.item_id),
      })),
    [data?.velocity],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<ItemCategory | 'all', number> = {
      all: normalizedVelocity.length,
      plushie: 0,
      flower: 0,
      drug: 0,
      contraband: 0,
      other: 0,
    };
    for (const v of normalizedVelocity) counts[v.category] += 1;
    return counts;
  }, [normalizedVelocity]);

  const visibleVelocity = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = normalizedVelocity.filter((v) => {
      if (catFilter !== 'all' && v.category !== catFilter) return false;
      if (!q) return true;
      const countryName = COUNTRY_MAP.get(v.country_code)?.name.toLowerCase() ?? '';
      return (
        v.item_name.toLowerCase().includes(q) ||
        countryName.includes(q) ||
        v.country_code.includes(q) ||
        String(v.item_id).includes(q)
      );
    });
    filtered.sort((a, b) => {
      if (sortCol === 'item_name') {
        return sortDir === 'asc'
          ? a.item_name.localeCompare(b.item_name)
          : b.item_name.localeCompare(a.item_name);
      }
      const av = a[sortCol];
      const bv = b[sortCol];
      const aNum = av === null || av === undefined ? -1 : Number(av);
      const bNum = bv === null || bv === undefined ? -1 : Number(bv);
      const diff = aNum - bNum;
      return sortDir === 'asc' ? diff : -diff;
    });
    return filtered;
  }, [normalizedVelocity, query, catFilter, sortCol, sortDir]);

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
            <a
              href="/"
              title="Back to planner"
              className="py-1 text-[15px] font-semibold tracking-tight text-[#eceef2] transition hover:opacity-85"
            >
              torn<span className="text-[#4c5463]">.</span>travel
            </a>
            <span className="rounded bg-[#fbbf24]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#fbbf24]">
              ADMIN
            </span>
          </div>
          <div className="flex items-center gap-3 text-[12px]">
            {data && (
              <span className="hidden text-[#9aa3b2] sm:inline">
                {data.admin.name} <span className="font-mono-num text-[#677080]">#{data.admin.playerId}</span>
              </span>
            )}
            <a
              href="/"
              className="inline-flex items-center gap-1 rounded border border-[#20242c] bg-[#111317] px-2.5 py-1 text-[#9aa3b2] transition hover:border-[#3d4452] hover:text-[#eceef2]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Planner</span>
            </a>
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
                <a href="/" className="py-2 text-[12px] text-[#9aa3b2] hover:text-[#eceef2]">
                  Back to planner
                </a>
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

            {/* Shadow Backtest Model Accuracy Leaderboard (v2 vs v1 vs Prombot) */}
            {data.shadowLeaderboard && (
              <section className="rounded-lg border border-[#20242c] bg-[#111317] p-4">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-[14px] font-semibold">Self-graded restock accuracy (14d)</h2>
                  <span className="text-[11px] text-[#7c8596]">Graded automatically on every 0 → restock event</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {(
                    [
                      ['Semi-Markov v2 (OOS)', data.shadowLeaderboard.semiMarkovV2, 'text-[#4ade80]'],
                      ['Legacy Interval v1', data.shadowLeaderboard.legacyIntervalV1, 'text-[#9aa3b2]'],
                      ['Prombot ETA', data.shadowLeaderboard.prombot, 'text-[#93c5fd]'],
                    ] as const
                  ).map(([label, m, cls]) => (
                    <div key={label} className="rounded border border-[#20242c] bg-[#16191f] p-3">
                      <div className={`text-[12px] font-medium ${cls}`}>{label}</div>
                      <div className="font-mono-num mt-1 flex items-baseline gap-2">
                        <span className="text-lg font-semibold text-[#eceef2]">
                          {m.maeMin !== null ? `${m.maeMin.toFixed(1)}m MAE` : 'Collecting…'}
                        </span>
                        <span className="text-[11px] text-[#7c8596]">n={m.count}</span>
                      </div>
                      <div className="font-mono-num mt-1 text-[11px] text-[#7c8596]">
                        ±5m: {m.hit5mPct !== null ? `${m.hit5mPct}%` : '—'} · ±10m: {m.hit10mPct !== null ? `${m.hit10mPct}%` : '—'}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Prediction Confidence across ALL tracked items */}
            <section className="rounded-lg border border-[#20242c] bg-[#111317]">
              <div className="space-y-3 border-b border-[#20242c] px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold">
                      Prediction confidence ({visibleVelocity.length}/{normalizedVelocity.length} items)
                    </h2>
                    <p className="text-[11px] text-[#7c8596]">
                      Raw conf only counts samples (hits 100% fast — overly optimistic). Calibrated penalizes timing jitter (σ / interval).
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#7c8596]" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search item, country, or ID"
                      className="w-full rounded border border-[#20242c] bg-[#16191f] py-1.5 pr-3 pl-8 text-[12px] text-[#eceef2] placeholder:text-[#555d6e] focus:border-[#3d4452] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {(['all', ...CATEGORY_ORDER] as Array<'all' | ItemCategory>).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCatFilter(cat)}
                        className={`rounded border px-2 py-1 transition ${
                          catFilter === cat
                            ? 'border-[#eceef2] bg-[#eceef2] font-medium text-[#0b0c0e]'
                            : 'border-[#20242c] bg-[#16191f] text-[#9aa3b2] hover:text-[#eceef2]'
                        }`}
                      >
                        {cat === 'all' ? 'All' : CATEGORY_LABELS[cat]}{' '}
                        <span className="font-mono-num opacity-70">{categoryCounts[cat]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="max-h-[560px] overflow-auto">
                <table className="w-full min-w-[820px] text-left text-[12px]">
                  <thead className="sticky top-0 z-10 border-b border-[#1c2027] bg-[#16191f] text-[11px] text-[#7c8596]">
                    <tr>
                      <th className="px-4 py-2 font-normal">
                        <button type="button" onClick={() => toggleSort('item_name')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                          <span>Item</span>
                          {sortArrow(sortCol === 'item_name', sortDir)}
                        </button>
                      </th>
                      <th className="px-3 py-2 text-right font-normal">
                        <button type="button" onClick={() => toggleSort('cycle_samples')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                          <span>Cycles</span>
                          {sortArrow(sortCol === 'cycle_samples', sortDir)}
                        </button>
                      </th>
                      <th className="px-3 py-2 text-right font-normal">
                        <button type="button" onClick={() => toggleSort('avg_restock_interval_min')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                          <span>Interval ± σ</span>
                          {sortArrow(sortCol === 'avg_restock_interval_min', sortDir)}
                        </button>
                      </th>
                      <th className="px-3 py-2 text-right font-normal" title="Semi-Markov OOS cooldown quantiles (p20 / p50 / p80) and MAD">
                        OOS p50 (p20–p80)
                      </th>
                      <th className="px-3 py-2 text-right font-normal">
                        <button type="button" onClick={() => toggleSort('avg_stock_duration_min')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                          <span>Lasts</span>
                          {sortArrow(sortCol === 'avg_stock_duration_min', sortDir)}
                        </button>
                      </th>
                      <th className="px-3 py-2 text-right font-normal">
                        <button type="button" onClick={() => toggleSort('avg_restock_qty')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                          <span>p90 / Avg qty</span>
                          {sortArrow(sortCol === 'avg_restock_qty', sortDir)}
                        </button>
                      </th>
                      <th className="px-3 py-2 text-right font-normal">
                        <button type="button" onClick={() => toggleSort('avg_drain_per_min')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                          <span>Drain/m</span>
                          {sortArrow(sortCol === 'avg_drain_per_min', sortDir)}
                        </button>
                      </th>
                      <th className="px-3 py-2 text-right font-normal" title="Sample-count-only confidence stored in Postgres (hits 100% after ~10 samples regardless of jitter)">
                        <button type="button" onClick={() => toggleSort('confidence')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                          <span>Raw conf</span>
                          {sortArrow(sortCol === 'confidence', sortDir)}
                        </button>
                      </th>
                      <th className="px-4 py-2 text-right font-normal" title="Sample factor × interval stability (1 - 0.65 × σ/mean)">
                        <button type="button" onClick={() => toggleSort('calibrated_confidence')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                          <span>Calibrated</span>
                          {sortArrow(sortCol === 'calibrated_confidence', sortDir)}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1a1d24]">
                    {visibleVelocity.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-[#7c8596]">
                          No items match this filter.
                        </td>
                      </tr>
                    ) : (
                      visibleVelocity.map((v) => (
                        <tr key={`${v.country_code}-${v.item_id}`} className="hover:bg-[#16191f]/60">
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-2">
                              <CountryFlag code={v.country_code} size="sm" />
                              <img
                                src={tornItemImageUrl(v.item_id)}
                                alt=""
                                width={20}
                                height={20}
                                loading="lazy"
                                decoding="async"
                                className="h-5 w-5 shrink-0 object-contain"
                                onError={(ev) => {
                                  (ev.currentTarget as HTMLImageElement).style.display = 'none';
                                }}
                              />
                              <span className="truncate font-medium text-[#eceef2]">{v.item_name}</span>
                            </div>
                          </td>
                          <td className="font-mono-num px-3 py-2 text-right text-[#9aa3b2]">{v.cycle_samples}</td>
                          <td className="font-mono-num px-3 py-2 text-right text-[#eceef2]">
                            {v.avg_restock_interval_min ? formatDurationShort(v.avg_restock_interval_min) : '—'}
                            {v.restock_interval_stddev_min !== null ? ` ±${v.restock_interval_stddev_min}m` : ''}
                          </td>
                          <td className="font-mono-num px-3 py-2 text-right text-[#4ade80]">
                            {v.oos_cooldown_p50_min !== null && v.oos_cooldown_p50_min !== undefined ? (
                              <span title={`MAD ${v.oos_cooldown_mad_min ?? '?'}m · n=${v.oos_samples ?? 0}${v.prombot_blend_weight ? ` · PB blend ${Math.round(v.prombot_blend_weight * 100)}%` : ''}`}>
                                {v.oos_cooldown_p50_min}m{' '}
                                <span className="text-[#677080]">({v.oos_cooldown_p20_min}–{v.oos_cooldown_p80_min})</span>
                              </span>
                            ) : (
                              <span className="text-[#555d6e]">—</span>
                            )}
                          </td>
                          <td className="font-mono-num px-3 py-2 text-right text-[#9aa3b2]">
                            {v.avg_stock_duration_min ? formatDurationShort(v.avg_stock_duration_min) : '—'}
                          </td>
                          <td className="font-mono-num px-3 py-2 text-right text-[#9aa3b2]">
                            {v.peak_p90_qty ? v.peak_p90_qty.toLocaleString() : v.avg_restock_qty ? v.avg_restock_qty.toLocaleString() : '—'}
                            {v.restock_qty_censored && (
                              <span className="ml-1 text-[10px] text-[#fbbf24]" title="Fast sellout (<10m) — borrowed sibling country peak prior">
                                *
                              </span>
                            )}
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
                                    : v.calibrated_confidence > 0
                                      ? 'text-[#f87171]'
                                      : 'text-[#555d6e]'
                              }
                            >
                              {(v.calibrated_confidence * 100).toFixed(0)}%
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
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
