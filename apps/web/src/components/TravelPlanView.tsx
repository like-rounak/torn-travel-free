'use client';

import { memo, useState } from 'react';
import {
  Activity,
  ArrowDownUp,
  Check,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  Flag,
  Flame,
  Gauge,
  Pause,
  Pill,
  Plane,
  ShieldAlert,
  Syringe,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  tornItemImageUrl,
  type EvaluatedMarketItem,
  type IndicatorKey,
  type OutboundBuySource,
  type PlannedTrip,
  type PlannerSettings,
  type StockForecastPoint,
  type TravelPlanResult,
} from '@torn-travel/core';

const INDICATOR_META: Record<IndicatorKey, { Icon: React.ComponentType<{ className?: string }>; activeCls: string; mutedCls: string; lineCls: string }> = {
  drug: { Icon: Pill, activeCls: 'text-[#4ade80]', mutedCls: 'text-[#4ade80]/55', lineCls: 'bg-[#4ade80]/40' },
  medical: { Icon: Syringe, activeCls: 'text-[#93c5fd]', mutedCls: 'text-[#93c5fd]/55', lineCls: 'bg-[#93c5fd]/40' },
  booster: { Icon: Flame, activeCls: 'text-[#f87171]', mutedCls: 'text-[#f87171]/55', lineCls: 'bg-[#f87171]/40' },
  oc: { Icon: Users, activeCls: 'text-[#e2e8f0]', mutedCls: 'text-[#94a3b8]/55', lineCls: 'bg-[#cbd5e1]/35' },
  rankedWar: { Icon: ShieldAlert, activeCls: 'text-[#f87171]', mutedCls: 'text-[#f87171]/55', lineCls: 'bg-[#f87171]/40' },
  energyFull: { Icon: Zap, activeCls: 'text-[#4ade80]', mutedCls: 'text-[#4ade80]/55', lineCls: 'bg-[#4ade80]/30' },
  nerveFull: { Icon: Activity, activeCls: 'text-[#fb923c]', mutedCls: 'text-[#fb923c]/55', lineCls: 'bg-[#fb923c]/30' },
};
import { formatClock, formatDurationShort, formatMoney } from '@/lib/format';
import { trackEvent } from '@/lib/telemetry';
import {
  CATEGORY_DOT,
  CATEGORY_TEXT,
  COUNTRY_RING_COLOR,
  HONEST_DOT_HEX,
  LIQUIDITY_BADGE,
  SHORT_BUY_SRC,
  SRC_BADGE,
  cashGradeClass,
  stockColor,
} from '@/lib/ui-tokens';
import type { StockLiquidity } from '@torn-travel/core';
import { CountryFlag } from './CountryFlag';

function tornBuyUrl(itemId: number, itemName: string, buySource: OutboundBuySource): string {
  if (buySource === 'city_buy') {
    return 'https://www.torn.com/shops.php';
  }
  return `https://www.torn.com/page.php?sid=ItemMarket#/market/view=search&itemID=${itemId}&itemName=${encodeURIComponent(itemName)}`;
}

const BUY_SOURCE_LABELS: Array<[OutboundBuySource, string]> = [
  ['best_bulk', 'Best bulk'],
  ['bazaar_average', 'Bazaar avg'],
  ['market_price', 'Market'],
  ['lowest_price', 'Lowest'],
  ['city_buy', 'City shop'],
];

interface TravelPlanViewProps {
  plan: TravelPlanResult;
  settings: PlannerSettings;
  hasActiveFlight: boolean;
  betaMode?: boolean;
  outboundBuySource?: OutboundBuySource;
  respectCityBuyCap?: boolean;
  liquidityFilter?: 'all' | StockLiquidity;
  onLiquidityFilterChange?: (next: 'all' | StockLiquidity) => void;
  onSelectTrip?: (trip: PlannedTrip) => void;
  onOutboundSourceChange?: (src: OutboundBuySource) => void;
  onOutboundLinkClick?: () => void;
  onToggleCityCap?: () => void;
  onToggleOption: (patch: Partial<Pick<PlannerSettings, 'showStockPrediction' | 'showAlternativeItem'>>) => void;
  onBlacklist: (itemId: number) => void;
  onBlacklistOutbound?: (itemId: number) => void;
}

function ItemIcon({ itemId, size = 18, className = '' }: { itemId: number; size?: number; className?: string }) {
  return (
    <img
      src={tornItemImageUrl(itemId)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      style={{ width: size, height: size, minWidth: size, maxWidth: 'none' }}
      className={`shrink-0 object-contain ${className}`}
      onError={(ev) => {
        (ev.currentTarget as HTMLImageElement).style.display = 'none';
      }}
    />
  );
}

/**
 * Renders a clipped sawtooth stock-decay & restock forecast curve
 * spanning `[segStartMin, segEndMin]` in window-offset minutes.
 */
function SegmentSawtoothSvg({
  series,
  segStartMin,
  segEndMin,
  landOffsetMin,
  landStock,
  status,
  dotColorOverride,
  height = 48,
}: {
  series: StockForecastPoint[];
  segStartMin: number;
  segEndMin: number;
  landOffsetMin: number;
  landStock: number | null | undefined;
  status: EvaluatedMarketItem['stockStatus'] | undefined;
  dotColorOverride?: string;
  height?: number;
}) {
  if (series.length < 2 || segEndMin <= segStartMin) return null;
  const maxStock = Math.max(10, ...series.map((p) => p.stock), landStock ?? 0);
  const span = Math.max(1, segEndMin - segStartMin);

  const xOf = (min: number) => Math.max(0, Math.min(100, ((min - segStartMin) / span) * 100));
  const yOf = (qty: number) => {
    const padTop = 6;
    const padBot = 3;
    const usable = height - padTop - padBot;
    return height - padBot - (Math.max(0, qty) / maxStock) * usable;
  };

  // Sample segment points cleanly including boundary interpolation
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < series.length; i++) {
    const p = series[i];
    if (p.offsetMin < segStartMin) {
      const next = series[i + 1];
      if (next && next.offsetMin >= segStartMin) {
        const frac = (segStartMin - p.offsetMin) / Math.max(0.001, next.offsetMin - p.offsetMin);
        const interp = p.stock + (next.stock - p.stock) * frac;
        pts.push({ x: 0, y: yOf(next.isRestock ? p.stock : interp) });
      }
      continue;
    }
    if (p.offsetMin > segEndMin) {
      const prev = series[i - 1];
      if (prev && prev.offsetMin <= segEndMin) {
        const frac = (segEndMin - prev.offsetMin) / Math.max(0.001, p.offsetMin - prev.offsetMin);
        const interp = prev.stock + (p.stock - prev.stock) * frac;
        pts.push({ x: 100, y: yOf(p.isRestock ? prev.stock : interp) });
      }
      break;
    }
    pts.push({ x: xOf(p.offsetMin), y: yOf(p.stock) });
  }

  if (pts.length < 2) return null;
  const poly = pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(1)}`).join(' ');
  const landX = xOf(landOffsetMin);
  const landY = yOf(landStock ?? 0);
  const dotColor = dotColorOverride ?? stockColor(status, landStock);

  return (
    <div className="relative w-full" style={{ height }}>
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="h-full w-full">
        <polyline points={poly} fill="none" stroke="#3b82f6" strokeWidth="1.3" vectorEffect="non-scaling-stroke" opacity="0.75" />
        <line x1={landX} y1={0} x2={landX} y2={height} stroke="#3b82f6" strokeWidth="1" vectorEffect="non-scaling-stroke" opacity="0.8" />
        <line x1={0} y1={height - 3} x2={100} y2={height - 3} stroke="#20242c" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <div
        style={{
          left: `${Math.max(2, Math.min(98, landX))}%`,
          top: `${Math.max(8, Math.min(92, (landY / height) * 100))}%`,
          backgroundColor: dotColor,
        }}
        className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#0c0e11]"
      />
    </div>
  );
}

const PredictionTimeline = memo(function PredictionTimeline({
  plan,
  settings,
  hasActiveFlight,
  onSelectTrip,
}: {
  plan: TravelPlanResult;
  settings: PlannerSettings;
  hasActiveFlight: boolean;
  onSelectTrip?: (trip: PlannedTrip) => void;
}) {
  const startMs = Date.parse(plan.windowStartIso);
  const totalMin = Math.max(1, plan.totalWindowMinutes);
  const activeTrips = plan.trips.filter((t) => t.countryCode && t.currentPhase !== 'returning');
  if (activeTrips.length === 0) return null;

  const offsetOf = (iso: string) => Math.max(0, Math.min(totalMin, (Date.parse(iso) - startMs) / 60_000));
  const pctOf = (min: number) => `${((min / totalMin) * 100).toFixed(2)}%`;

  // Assign each trip its horizontal slice for sawtooth rendering (midpoint-split or exact depart→return)
  const tripSlices = activeTrips.map((t: PlannedTrip) => {
    const dep = offsetOf(t.departAt);
    const land = offsetOf(t.landAbroadAt ?? t.departAt);
    const ret = offsetOf(t.returnAt ?? t.landAbroadAt ?? t.departAt);
    return { trip: t, dep, land, ret };
  });

  return (
    <div className="overflow-x-auto border-b border-[#20242c] bg-[#0c0e11] px-5 py-4">
      <div className="min-w-[860px]">
        {/* Top Axis with Flags + Deadline Markers */}
        <div className="relative mb-2 h-14">
          {/* Baseline endpoints */}
          <div className="font-mono-num absolute top-0 left-0 text-[11px] text-[#7c8596]" suppressHydrationWarning>
            {formatClock(plan.windowStartIso, settings.timeDisplay, settings.clockFormat)}
          </div>
          <div className="font-mono-num absolute top-0 right-0 flex items-center gap-1 text-[11px] text-[#7c8596]" suppressHydrationWarning>
            <Flag className="h-3 w-3" />
            {formatClock(plan.effectiveEndIso, settings.timeDisplay, settings.clockFormat)}
          </div>

          {/* Horizontal blue rail */}
          <div className="absolute right-0 bottom-4 left-0 h-[2px] bg-[#2a3954]" />
          {hasActiveFlight ? (
            <span
              title="Currently in flight"
              aria-label="In flight"
              className="absolute bottom-[6px] -left-2.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#3b82f6]/80 bg-[#162032] text-[#93c5fd]"
            >
              <Plane className="h-3 w-3" />
            </span>
          ) : (
            <div className="absolute bottom-[13px] left-0 h-2 w-2 rounded-full border border-[#4ade80] bg-[#0c0e11]" />
          )}
          <div className="absolute right-0 bottom-[13px] h-2 w-2 rounded-full border border-[#f87171] bg-[#0c0e11]" />

          {/* Player Cooldown / Bar / OC / War Indicators (always visible when available; dimmed if info-only) */}
          {(plan.indicators ?? plan.deadlines.map((d) => ({ ...d, isEnforced: true }))).map((ind) => {
            const meta = INDICATOR_META[ind.key];
            const Icon = meta.Icon;
            const timeText = formatClock(ind.effectiveAtIso, settings.timeDisplay, settings.clockFormat);
            return (
              <div
                key={`${ind.key}-${ind.offsetMin}`}
                style={{ left: pctOf(ind.offsetMin) }}
                title={`${ind.label} at ${timeText}${ind.isEnforced ? ' (enforced limit)' : ' (info only — not limiting trips)'}`}
                className="absolute top-0 bottom-0 -translate-x-1/2"
              >
                <div className="flex flex-col items-center">
                  <span
                    suppressHydrationWarning
                    className={`font-mono-num text-[10px] ${
                      ind.isEnforced ? meta.activeCls : 'text-[#677080]'
                    }`}
                  >
                    {timeText}
                  </span>
                  <Icon
                    className={`mt-0.5 h-3 w-3 ${
                      ind.isEnforced ? meta.activeCls : meta.mutedCls
                    }`}
                  />
                </div>
                <div
                  className={`mx-auto mt-0.5 h-6 w-px ${
                    ind.isEnforced ? meta.lineCls : 'border-l border-dashed border-[#4c5463]/60'
                  }`}
                />
              </div>
            );
          })}

          {/* Trip Nodes */}
          {tripSlices.map(({ trip, land, dep, ret }) => {
            const waitMin = trip.waitMinutes ?? 0;
            const pauseStart = Math.max(0, dep - waitMin);
            const pauseMid = pauseStart + (dep - pauseStart) / 2;
            const ringCls = trip.countryCode
              ? COUNTRY_RING_COLOR[trip.countryCode]
              : 'border-[#3b82f6]/80';

            return (
              <div key={trip.tripNumber}>
                {/* Pause / Wait indicator on the rail before departing for a restock */}
                {waitMin > 0 && (
                  <>
                    <div
                      style={{
                        left: pctOf(pauseStart),
                        width: pctOf(Math.max(1, dep - pauseStart)),
                      }}
                      className="absolute bottom-[16px] h-[2px] bg-[#fbbf24]/70"
                    />
                    <div
                      style={{ left: pctOf(pauseMid) }}
                      title={`Wait ${formatDurationShort(waitMin)} in Torn for restock`}
                      aria-label={`Wait ${formatDurationShort(waitMin)}`}
                      className="absolute bottom-[6px] flex -translate-x-1/2 flex-col items-center"
                    >
                      <span className="font-mono-num mb-0.5 text-[10px] font-medium whitespace-nowrap text-[#fbbf24]">
                        {formatDurationShort(waitMin)}
                      </span>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[#fbbf24]/80 bg-[#1b160c] text-[#fbbf24]">
                        <Pause className="h-2.5 w-2.5" />
                      </span>
                    </div>
                  </>
                )}
                {/* Depart/Return tick dots */}
                {dep > 0.5 && (
                  <div
                    style={{ left: pctOf(dep) }}
                    className="absolute bottom-[13px] h-2 w-2 -translate-x-1/2 rounded-full border border-[#7c8596] bg-[#0c0e11]"
                  />
                )}
                {!trip.isOneWayEnd && ret < totalMin - 0.5 && (
                  <div
                    style={{ left: pctOf(ret) }}
                    className="absolute bottom-[13px] h-2 w-2 -translate-x-1/2 rounded-full border border-[#7c8596] bg-[#0c0e11]"
                  />
                )}
                {/* Perfect circular country flag badge with country-matched border (click to inspect) */}
                <button
                  type="button"
                  onClick={() => onSelectTrip?.(trip)}
                  style={{ left: pctOf(land) }}
                  suppressHydrationWarning
                  aria-label={`Inspect trip ${trip.tripNumber} ${trip.countryName}`}
                  title={`#${trip.tripNumber} ${trip.countryName} · lands ${formatClock(trip.landAbroadAt ?? trip.departAt, settings.timeDisplay, settings.clockFormat)} — click for details`}
                  className={`absolute bottom-[3px] flex h-7 w-7 -translate-x-1/2 items-center justify-center overflow-hidden rounded-full border-2 bg-[#111317] transition hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] ${ringCls}`}
                >
                  <CountryFlag code={trip.countryCode} variant="circle" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Per-Trip Prediction Strip */}
        <div className="relative flex w-full">
          {tripSlices.map(({ trip, dep, land, ret }) => {
            const segStart = Math.max(0, dep);
            const segEnd = Math.max(segStart + 1, Math.min(totalMin, ret));
            const widthPct = ((segEnd - segStart) / totalMin) * 100;
            const leftPct = (segStart / totalMin) * 100;
            const primaryColor = trip.stockDotColor
              ? HONEST_DOT_HEX[trip.stockDotColor]
              : stockColor(trip.predictedStockStatus, trip.predictedStockOnLanding);
            const primaryId = trip.primaryItemId ?? trip.items[0]?.itemId;

            return (
              <div
                key={trip.tripNumber}
                style={{ position: 'absolute', left: `${leftPct}%`, width: `${Math.max(widthPct, 5)}%` }}
                className="border-l border-[#1a1d24] px-1"
              >
                <div className="flex flex-col items-center text-center">
                  <div className="font-mono-num text-[11px] text-[#9aa3b2]" suppressHydrationWarning>
                    {formatClock(trip.landAbroadAt ?? trip.departAt, settings.timeDisplay, settings.clockFormat)}
                  </div>
                  {primaryId && (
                    <ItemIcon itemId={primaryId} size={36} className="mt-1" />
                  )}
                  <div className="font-mono-num text-[11px] font-medium text-[#4ade80]">
                    +{formatMoney(trip.profit)}
                  </div>
                  <div className="font-mono-num flex items-center gap-1 text-[10px] text-[#7c8596]">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: trip.isLiveSnapshot ? '#38bdf8' : primaryColor }}
                    />
                    <span>
                      {trip.isLiveSnapshot
                        ? 'live'
                        : trip.dataAgeMinutes !== null && trip.dataAgeMinutes !== undefined
                          ? `${trip.dataAgeMinutes}m`
                          : 'live'}
                    </span>
                  </div>
                  <div className="font-mono-num text-[11px] font-medium leading-tight" style={{ color: primaryColor }}>
                    ~{trip.predictedStockOnLanding !== null && trip.predictedStockOnLanding !== undefined
                      ? trip.predictedStockOnLanding.toLocaleString('en-US')
                      : '?'}
                  </div>
                </div>

                {settings.showStockPrediction && trip.forecastSeries && (
                  <div className="mt-1">
                    <SegmentSawtoothSvg
                      series={trip.forecastSeries}
                      segStartMin={segStart}
                      segEndMin={segEnd}
                      landOffsetMin={land}
                      landStock={trip.predictedStockOnLanding}
                      status={trip.predictedStockStatus}
                      dotColorOverride={primaryColor}
                      height={48}
                    />
                  </div>
                )}

                {settings.showAlternativeItem && trip.alternativeItem && (
                  <div className="mt-2 border-t border-[#1c2027] pt-2 text-center">
                    <div className="mx-auto mb-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[#282d38] text-[#7c8596]">
                      <ArrowDownUp className="h-2.5 w-2.5" />
                    </div>
                    <ItemIcon itemId={trip.alternativeItem.itemId} size={28} className="mx-auto opacity-95" />
                    <div className="font-mono-num text-[10px] text-[#4ade80]/90">
                      +{formatMoney(trip.alternativeItem.profit)}
                    </div>
                    <div
                      className="font-mono-num text-[10px]"
                      style={{
                        color: stockColor(
                          trip.alternativeItem.stockStatus,
                          trip.alternativeItem.predictedStockOnLanding,
                        ),
                      }}
                    >
                      ~{trip.alternativeItem.predictedStockOnLanding?.toLocaleString('en-US') ?? '?'}
                    </div>
                    {settings.showStockPrediction && (
                      <div className="mt-1">
                        <SegmentSawtoothSvg
                          series={trip.alternativeItem.forecastSeries}
                          segStartMin={segStart}
                          segEndMin={segEnd}
                          landOffsetMin={land}
                          landStock={trip.alternativeItem.predictedStockOnLanding}
                          status={trip.alternativeItem.stockStatus}
                          height={30}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {/* Spacer matching absolute children height with extra bottom breathing room */}
          <div
            style={{
              height:
                (settings.showStockPrediction ? 158 : 104) +
                (settings.showAlternativeItem ? (settings.showStockPrediction ? 128 : 86) : 0),
            }}
          />
        </div>
      </div>
    </div>
  );
});

export const TravelPlanView = memo(function TravelPlanView({
  plan,
  settings,
  hasActiveFlight,
  betaMode = false,
  outboundBuySource = 'best_bulk',
  respectCityBuyCap = true,
  liquidityFilter = 'all',
  onLiquidityFilterChange,
  onSelectTrip,
  onOutboundSourceChange,
  onOutboundLinkClick,
  onToggleCityCap,
  onToggleOption,
  onBlacklist,
  onBlacklistOutbound,
}: TravelPlanViewProps) {
  const [copied, setCopied] = useState(false);
  const displayedTrips =
    liquidityFilter === 'all'
      ? plan.trips
      : plan.trips.filter((t) => !t.primaryLiquidity || t.primaryLiquidity === liquidityFilter);

  const copyPlan = async () => {
    const lines = [
      `torn.travel${betaMode ? ' [BETA 2-way]' : ''} — ${formatDurationShort(plan.totalWindowMinutes)} (${settings.bagMode === 'mixed' ? 'mixed current / single future' : 'single item'})`,
      `Net profit: ${formatMoney(plan.summary.totalProfit)} (${formatMoney(plan.summary.profitPerHour)}/hr)${betaMode ? ` [Out ${formatMoney(plan.summary.totalOutboundProfit ?? 0)} · Back ${formatMoney(plan.summary.totalInboundProfit ?? 0)}]` : ''} · Trips: ${plan.summary.totalTrips} · Total cash: ${formatMoney(plan.summary.totalCashTurnover)}`,
      '',
      ...plan.trips.map((t) => {
        const outText =
          betaMode && t.outboundItems && t.outboundItems.length > 0
            ? `OUT: ${t.outboundItems.map((i) => `${i.qty}× ${i.itemName}`).join(' + ')} → `
            : betaMode
              ? `OUT: ${t.noOutboundReason ?? 'Fly empty'} → `
              : '';
        const itemsText =
          t.items.length > 0
            ? t.items.map((i) => `${i.qty}× ${i.itemName}`).join(' + ')
            : t.currentPhase === 'returning'
              ? 'Returning to Torn'
              : 'Empty';
        const tag = t.isCurrentTrip ? '[NOW] ' : t.isRehab ? '[REHAB] ' : '';
        const waitText = t.waitMinutes && t.waitMinutes > 0 ? `[WAIT ${formatDurationShort(t.waitMinutes)}] ` : '';
        const cashText = betaMode
          ? `fly ${formatMoney(t.carryFlightCash ?? t.totalCashNeeded)}${(t.buyHereCash ?? 0) > 0 ? ` · here ${formatMoney(t.buyHereCash!)}` : ''}`
          : `carry ${formatMoney(t.totalCashNeeded)}`;
        return `${t.tripNumber}. ${tag}${waitText}${t.countryName} — ${outText}${itemsText} | ${formatClock(t.departAt, settings.timeDisplay, settings.clockFormat)} → ${formatClock(t.returnAt ?? t.landAbroadAt, settings.timeDisplay, settings.clockFormat)} | ${cashText} | ${formatMoney(t.profit)}`;
      }),
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    trackEvent('plan_copy', betaMode ? 'beta' : settings.bagMode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const downloadCsv = () => {
    const header = [
      'Trip',
      'Phase',
      'Country',
      ...(betaMode ? ['OutboundItems', 'OutboundProfit'] : []),
      'Items',
      'TotalQty',
      'WaitMinutes',
      'Depart',
      'LandAbroad',
      'Return',
      'PredStockOnLanding',
      'BctCost',
      ...(betaMode ? ['BuyHereCash', 'CarryFlightCash'] : []),
      'CashNeeded',
      'NetProfit',
      'ROI%',
    ];
    const csvCell = (val: string | number): string => {
      const s = String(val);
      const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const rows = plan.trips.map((t) => [
      t.tripNumber,
      t.currentPhase ?? (t.isRehab ? 'rehab' : t.isOneWayEnd ? 'final_one_way' : 'round_trip'),
      csvCell(t.countryName),
      ...(betaMode
        ? [
            csvCell((t.outboundItems ?? []).map((i) => `${i.qty}x ${i.itemName}`).join(' + ')),
            t.outboundProfit ?? 0,
          ]
        : []),
      csvCell(t.items.map((i) => `${i.qty}x ${i.itemName}`).join(' + ')),
      t.totalQty,
      t.waitMinutes ?? 0,
      t.departAt,
      t.landAbroadAt ?? '',
      t.returnAt ?? '',
      t.predictedStockOnLanding ?? '',
      t.bctCost,
      ...(betaMode ? [t.buyHereCash ?? 0, t.carryFlightCash ?? t.totalCashNeeded] : []),
      t.totalCashNeeded,
      t.profit,
      t.roiPercent.toFixed(1),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `torn-travel-plan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    trackEvent('plan_csv', betaMode ? 'beta' : settings.bagMode);
  };

  return (
    <section className="rounded-lg border border-[#20242c] bg-[#111317]">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#20242c] px-5 py-3.5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[16px] font-semibold tracking-tight text-[#eceef2]">
              Optimal Travel Plan
            </h1>
            {betaMode && (
              <span className="rounded bg-[#fbbf24]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#fbbf24]">
                BETA · 2-way
              </span>
            )}
          </div>
          <span className="font-mono-num text-[12px] text-[#7c8596]" suppressHydrationWarning>
            {formatClock(plan.windowStartIso, settings.timeDisplay, settings.clockFormat)} –{' '}
            {formatClock(plan.effectiveEndIso, settings.timeDisplay, settings.clockFormat)} ·{' '}
            {formatDurationShort(plan.totalWindowMinutes)} {settings.timeDisplay === 'tct' ? 'TCT' : 'local'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[12px] sm:gap-4">
          {betaMode && onOutboundSourceChange && (
            <>
              {(settings.outboundCityOnly ?? true) ? (
                <span className="rounded border border-[#1f3328] bg-[#101c16] px-2 py-0.5 text-[11px] font-medium text-[#86efac]">
                  City shops only
                </span>
              ) : (
                <label className="flex items-center gap-1.5 text-[#7c8596]">
                  <span>Buy</span>
                  <select
                    value={outboundBuySource}
                    onChange={(e) => onOutboundSourceChange(e.target.value as OutboundBuySource)}
                    className="rounded border border-[#282d38] bg-[#16191f] px-2 py-1 text-[12px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
                  >
                    {BUY_SOURCE_LABELS.map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex cursor-pointer items-center gap-1.5 text-[#9aa3b2] hover:text-[#eceef2]">
                <input
                  type="checkbox"
                  checked={respectCityBuyCap}
                  onChange={onToggleCityCap}
                  className="h-3.5 w-3.5 accent-[#3b82f6]"
                />
                <span>City 100/d</span>
              </label>
            </>
          )}
          <label className="flex cursor-pointer items-center gap-2 text-[#9aa3b2] hover:text-[#eceef2]">
            <span>Predictions</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.showStockPrediction}
              onClick={() => onToggleOption({ showStockPrediction: !settings.showStockPrediction })}
              className={`relative h-4 w-7 rounded-full transition ${
                settings.showStockPrediction ? 'bg-[#3b82f6]' : 'bg-[#282d38]'
              }`}
            >
              <span
                className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition ${
                  settings.showStockPrediction ? 'left-3.5' : 'left-0.5'
                }`}
              />
            </button>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[#9aa3b2] hover:text-[#eceef2]">
            <span>Alt item</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.showAlternativeItem}
              onClick={() => onToggleOption({ showAlternativeItem: !settings.showAlternativeItem })}
              className={`relative h-4 w-7 rounded-full transition ${
                settings.showAlternativeItem ? 'bg-[#3b82f6]' : 'bg-[#282d38]'
              }`}
            >
              <span
                className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition ${
                  settings.showAlternativeItem ? 'left-3.5' : 'left-0.5'
                }`}
              />
            </button>
          </label>
          <button
            onClick={copyPlan}
            disabled={plan.trips.length === 0}
            className="flex items-center gap-1 text-[#9aa3b2] transition hover:text-[#eceef2] disabled:opacity-35"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#4ade80]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            onClick={downloadCsv}
            disabled={plan.trips.length === 0}
            className="flex items-center gap-1 text-[#9aa3b2] transition hover:text-[#eceef2] disabled:opacity-35"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Clean 3-Card Hairline KPI Strip */}
      <div className="grid grid-cols-3 divide-x divide-[#20242c] border-b border-[#20242c]">
        <div className="px-3 py-3 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#7c8596] sm:text-[12px]">
            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-[#4ade80]" />
            <span>Net profit</span>
          </div>
          <div className="font-mono-num mt-0.5 text-[16px] font-semibold text-[#4ade80] sm:text-xl">
            {formatMoney(plan.summary.totalProfit)}
          </div>
          {betaMode && (plan.summary.totalOutboundProfit ?? 0) > 0 && (
            <div className="font-mono-num mt-0.5 text-[10px] text-[#7c8596] sm:text-[11px]">
              Out +{formatMoney(plan.summary.totalOutboundProfit)} · Back +{formatMoney(plan.summary.totalInboundProfit ?? 0)}
            </div>
          )}
        </div>
        <div className="px-3 py-3 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#7c8596] sm:text-[12px]">
            <Gauge className="h-3.5 w-3.5 shrink-0 text-[#93c5fd]" />
            <span>Rate / hr</span>
          </div>
          <div className="font-mono-num mt-0.5 text-[16px] font-semibold text-[#eceef2] sm:text-xl">
            {formatMoney(plan.summary.profitPerHour)}
          </div>
        </div>
        <div className="px-3 py-3 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[#7c8596] sm:text-[12px]">
            <Wallet className="h-3.5 w-3.5 shrink-0 text-[#fbbf24]" />
            <span>Total cash</span>
          </div>
          <div className="font-mono-num mt-0.5 text-[16px] font-semibold text-[#eceef2] sm:text-xl">
            {formatMoney(plan.summary.totalCashTurnover)}
          </div>
        </div>
      </div>

      {/* Inspired Stock Prediction Timeline */}
      {plan.eventNotice && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#2a2315] bg-[#16120b] px-5 py-2 text-[12px] text-[#fcd34d]">
          <span className="rounded bg-[#fbbf24]/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#fbbf24]">
            {plan.eventNotice.name}
          </span>
          <span>{plan.eventNotice.note}</span>
        </div>
      )}

      {onLiquidityFilterChange && plan.trips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#1c2027] bg-[#0e1014] px-5 py-2 text-[11px]">
          <span className="mr-1 text-[#677080]">Liquidity:</span>
          {(['all', 'instant', 'fast', 'moderate'] as const).map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => onLiquidityFilterChange(lv)}
              className={`rounded-full border px-2 py-0.5 capitalize transition ${
                liquidityFilter === lv
                  ? 'border-[#3b82f6]/60 bg-[#3b82f6]/15 text-[#93c5fd]'
                  : 'border-[#232730] bg-[#14171d] text-[#7c8596] hover:text-[#eceef2]'
              }`}
            >
              {lv}
            </button>
          ))}
        </div>
      )}

      {plan.trips.length > 0 && (settings.showStockPrediction || settings.showAlternativeItem) && (
        <PredictionTimeline plan={plan} settings={settings} hasActiveFlight={hasActiveFlight} onSelectTrip={onSelectTrip} />
      )}

      {/* Trip Ledger (mobile cards + desktop table) */}
      {displayedTrips.length === 0 ? (
        <div className="px-5 py-12 text-center text-[13px] text-[#7c8596]">
          No profitable trips fit this window, energy/nerve cap, cash limit, or filter set. Try lowering Min. stock on landing, widening E/N waste, raising Fly with cash, or toggling abroad stock.
        </div>
      ) : (
        <>
          <div className="divide-y divide-[#1a1d24] md:hidden">
            {displayedTrips.map((trip) => (
              <div
                key={trip.tripNumber}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('a,button')) return;
                  onSelectTrip?.(trip);
                }}
                className={`cursor-pointer px-4 py-3.5 transition hover:bg-[#16191f]/50 ${trip.isCurrentTrip ? 'bg-[#3b82f6]/[0.05]' : ''}`}
              >
                <div className="mb-1.5 flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-num text-[12px] text-[#677080]">{trip.tripNumber}</span>
                    <CountryFlag code={trip.countryCode} size="md" />
                    <span className="font-medium text-[#eceef2]">{trip.countryName}</span>
                    {trip.isCurrentTrip && (
                      <span className="inline-flex items-center gap-1 rounded bg-[#3b82f6]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#93c5fd]">
                        {trip.currentPhase !== 'in_abroad' && <Plane className="h-2.5 w-2.5" />}
                        <span>
                          {trip.currentPhase === 'in_abroad'
                            ? 'Abroad'
                            : trip.currentPhase === 'returning'
                              ? 'Returning'
                              : 'In flight'}
                        </span>
                      </span>
                    )}
                    {trip.isRehab && (
                      <span className="rounded bg-[#f87171]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#fca5a5]">
                        Rehab
                      </span>
                    )}
                    {(trip.waitMinutes ?? 0) > 0 && (
                      <span className="font-mono-num inline-flex items-center gap-1 rounded bg-[#fbbf24]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#fbbf24]">
                        <Pause className="h-2.5 w-2.5" />
                        Wait {formatDurationShort(trip.waitMinutes!)}
                      </span>
                    )}
                  </div>
                  <div className="font-mono-num shrink-0 text-right">
                    <div className={trip.profit > 0 ? 'text-[14px] font-semibold text-[#4ade80]' : 'text-[13px] text-[#7c8596]'}>
                      {trip.profit > 0 ? `+${formatMoney(trip.profit)}` : '—'}
                    </div>
                    {trip.profit > 0 && (
                      <div className="text-[11px] text-[#7c8596]">{formatMoney(trip.profitPerHour)}/hr</div>
                    )}
                  </div>
                </div>
                <div className="mb-1.5 flex items-center justify-between pl-4 text-[11px] text-[#7c8596]">
                  <span className="font-mono-num" suppressHydrationWarning>
                    {formatClock(trip.departAt, settings.timeDisplay, settings.clockFormat)} →{' '}
                    {formatClock(trip.returnAt ?? trip.landAbroadAt, settings.timeDisplay, settings.clockFormat)} ·{' '}
                    {formatDurationShort(trip.durationMinutes)}
                  </span>
                  {betaMode ? (
                    trip.currentPhase === 'returning' ? (
                      <span className="font-mono-num text-[#7c8596]">—</span>
                    ) : (
                      <span className="font-mono-num flex items-center gap-1.5">
                        <span
                          className={
                            (trip.carryFlightCash ?? trip.totalCashNeeded) === 0
                              ? 'font-medium text-[#4ade80]'
                              : cashGradeClass(trip.carryFlightCash ?? trip.totalCashNeeded, trip.isCurrentTrip)
                          }
                        >
                          Fly {formatMoney(trip.carryFlightCash ?? trip.totalCashNeeded)}
                        </span>
                        {(trip.buyHereCash ?? 0) > 0 && (
                          <span className="text-[#9aa3b2]">· Here {formatMoney(trip.buyHereCash!)}</span>
                        )}
                      </span>
                    )
                  ) : (
                    <span className={`font-mono-num ${cashGradeClass(trip.totalCashNeeded, trip.isCurrentTrip)}`}>
                      {trip.totalCashNeeded > 0 ? formatMoney(trip.totalCashNeeded) : '—'}
                    </span>
                  )}
                </div>
                {betaMode && (
                  <div className="mb-1 flex flex-col gap-0.5 pl-4 text-[12px]">
                    {trip.currentCarryItems && trip.currentCarryItems.length > 0 ? (
                      <>
                        {trip.currentCarryItems.map((ci) => (
                          <div key={`carry-${ci.itemId}`} className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[#3b82f6]/15 px-1 py-0.5 text-[9px] font-medium text-[#93c5fd]">
                              Carrying
                            </span>
                            <ItemIcon itemId={ci.itemId} size={24} />
                            <span className="font-mono-num text-[#9aa3b2]">{ci.qty}×</span>
                            <span className="text-[#eceef2]">{ci.itemName}</span>
                            <span className="font-mono-num text-[10px] text-[#4ade80]">
                              {ci.sellableHere ? formatMoney(ci.revenue) : 'not sold here'}
                            </span>
                          </div>
                        ))}
                        {(trip.currentCarryRevenue ?? 0) > 0 && (
                          <div className="font-mono-num text-[11px] text-[#4ade80]">
                            If sold: +{formatMoney(trip.currentCarryRevenue)} cash
                          </div>
                        )}
                      </>
                    ) : !trip.outboundItems || trip.outboundItems.length === 0 ? (
                      <div className="text-[11px] text-[#677080]">
                        Out: {trip.noOutboundReason ?? (trip.isCurrentTrip ? 'Already traveling' : 'Fly empty')}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {trip.outboundItems.map((oi) => (
                          <div key={`out-${oi.itemId}`} className="flex flex-col">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-medium uppercase text-[#fbbf24]">Out</span>
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_DOT[oi.category]}`} />
                              <ItemIcon itemId={oi.itemId} size={24} />
                              <span className="font-mono-num text-[#9aa3b2]">{oi.qty}×</span>
                              <a
                                href={tornBuyUrl(oi.itemId, oi.itemName, oi.buySource)}
                                target="_blank"
                                rel="noreferrer noopener"
                                onClick={() => onOutboundLinkClick?.()}
                                className="inline-flex items-center gap-1 text-[#eceef2] underline-offset-2 transition hover:text-[#93c5fd] hover:underline"
                              >
                                <span>{oi.itemName}</span>
                                <ExternalLink className="h-2.5 w-2.5 shrink-0 text-[#677080]" />
                              </a>
                              <span className={`text-[10px] font-medium ${SHORT_BUY_SRC[oi.buySource].cls}`}>
                                {SHORT_BUY_SRC[oi.buySource].label}
                              </span>
                              {oi.priceIsLive && (
                                <span className="rounded bg-[#1a1d24] px-1 py-0.5 text-[9px] text-[#7c8596]">
                                  live BM
                                </span>
                              )}
                              {oi.cityStockVerified && oi.cityInStock !== undefined && (
                                <span className="rounded bg-[#101c16] px-1 py-0.5 text-[9px] font-medium text-[#86efac]">
                                  {oi.cityInStock} in shop
                                </span>
                              )}
                              {oi.listingVerified !== undefined && (
                                <span
                                  title={
                                    oi.listingVerified
                                      ? `Live Item Market listings${oi.unitPrices?.length ? `: ${oi.unitPrices.map((p) => formatMoney(p)).join(' · ')}` : ''}`
                                      : 'Market listing depth unverified — capped to 1× safely (connect API key while in Torn for exact multi-unit prices)'
                                  }
                                  className={`rounded px-1 py-0.5 text-[9px] font-medium ${
                                    oi.listingVerified
                                      ? 'bg-[#38bdf8]/15 text-[#38bdf8]'
                                      : 'bg-[#fbbf24]/15 text-[#fbbf24]'
                                  }`}
                                >
                                  {oi.listingVerified ? 'live mkt' : oi.isUniqueEquip ? '1× uniq' : '1× est'}
                                </span>
                              )}
                              {onBlacklistOutbound && (
                                <button
                                  type="button"
                                  onClick={() => onBlacklistOutbound(oi.itemId)}
                                  aria-label={`Blacklist outbound ${oi.itemName}`}
                                  title={`Blacklist outbound ${oi.itemName}`}
                                  className="p-0.5 text-[#677080] hover:text-[#f87171]"
                                >
                                  <EyeOff className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            <div className="font-mono-num pl-7 text-[10px] text-[#7c8596]">
                              {formatMoney(oi.buyPrice)}
                              <span className="mx-1 text-[#4c5463]">→</span>
                              {formatMoney(oi.sellPrice)}{' '}
                              <span className={oi.profit >= 0 ? 'text-[#4ade80]' : 'text-[#f87171]'}>
                                ({oi.profit >= 0 ? '+' : ''}
                                {formatMoney(oi.profit)})
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {trip.items.length > 0 && (
                  <div className="flex flex-col gap-0.5 pl-4 text-[12px]">
                    {trip.items.map((bi) => (
                      <div key={bi.itemId} className="flex items-center gap-1.5">
                        {betaMode && <span className="text-[10px] font-medium uppercase text-[#4ade80]">In</span>}
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_DOT[bi.category]}`} />
                        <ItemIcon itemId={bi.itemId} size={24} />
                        <span className="font-mono-num text-[#9aa3b2]">{bi.qty}×</span>
                        <span className={CATEGORY_TEXT[bi.category]}>{bi.itemName}</span>
                        {bi.usedBonusSlot && <span className="font-mono-num text-[10px] text-[#7c8596]">+5</span>}
                        {bi.resolvedSellSource && (
                          <span className={`text-[10px] font-medium ${SRC_BADGE[bi.resolvedSellSource].cls}`}>
                            {SRC_BADGE[bi.resolvedSellSource].label}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {trip.tripNumber === 1 && !trip.isCurrentTrip && (
                  <div className="mt-1.5 pl-4">
                    <a
                      href="https://www.torn.com/page.php?sid=travel"
                      target="_blank"
                      rel="noreferrer noopener"
                      onClick={() => trackEvent('travel_link_click', 'mobile')}
                      className="inline-flex items-center gap-1 text-[11px] text-[#93c5fd] hover:underline"
                    >
                      <span>Open Torn travel</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className={`w-full ${betaMode ? 'min-w-[860px]' : 'min-w-[700px]'} text-left text-[13px]`}>
              <thead className="border-b border-[#1c2027] text-[12px] text-[#7c8596]">
                <tr>
                  <th className="w-12 px-5 py-2.5 font-normal whitespace-nowrap">#</th>
                  <th className="px-3 py-2.5 font-normal whitespace-nowrap">Destination</th>
                  <th className="px-3 py-2.5 font-normal whitespace-nowrap">Schedule</th>
                  {betaMode && (
                    <th className="px-3 py-2.5 font-normal whitespace-nowrap">Pack outbound (sell)</th>
                  )}
                  <th className="px-3 py-2.5 font-normal whitespace-nowrap">
                    {betaMode ? 'Bring back (predicted)' : 'Load'}
                  </th>
                  <th className="px-3 py-2.5 text-right font-normal whitespace-nowrap">Carry cash</th>
                  <th className="px-5 py-2.5 text-right font-normal whitespace-nowrap">Profit</th>
                </tr>
              </thead>
            <tbody className="divide-y divide-[#1a1d24]">
              {displayedTrips.map((trip) => (
                <tr
                  key={trip.tripNumber}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('a,button')) return;
                    onSelectTrip?.(trip);
                  }}
                  className={`group cursor-pointer transition hover:bg-[#16191f]/70 ${
                    trip.isCurrentTrip ? 'bg-[#3b82f6]/[0.05]' : ''
                  }`}
                >
                  <td className="font-mono-num px-5 py-3 align-top text-[#7c8596]">
                    {trip.tripNumber}
                  </td>
                  <td className="px-3 py-3 align-top whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <CountryFlag code={trip.countryCode} size="md" />
                      <span className="font-medium text-[#eceef2]">{trip.countryName}</span>
                      {trip.isCurrentTrip && (
                        <span className="inline-flex items-center gap-1 rounded bg-[#3b82f6]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#93c5fd]">
                          {trip.currentPhase !== 'in_abroad' && <Plane className="h-3 w-3" />}
                          <span>
                            {trip.currentPhase === 'in_abroad'
                              ? 'Abroad'
                              : trip.currentPhase === 'returning'
                                ? 'Returning'
                                : 'In flight'}
                          </span>
                        </span>
                      )}
                      {trip.isRehab && (
                        <span className="rounded bg-[#f87171]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#fca5a5]">
                          Rehab
                        </span>
                      )}
                      {(trip.waitMinutes ?? 0) > 0 && (
                        <span className="font-mono-num inline-flex items-center gap-1 rounded bg-[#fbbf24]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#fbbf24]">
                          <Pause className="h-3 w-3" />
                          Wait {formatDurationShort(trip.waitMinutes!)}
                        </span>
                      )}
                      {trip.isOneWayEnd && (
                        <span className="rounded bg-[#232730] px-1.5 py-0.5 text-[11px] text-[#9aa3b2]">
                          1-way
                        </span>
                      )}
                      {trip.primaryLiquidity && (
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${LIQUIDITY_BADGE[trip.primaryLiquidity].cls}`}>
                          {LIQUIDITY_BADGE[trip.primaryLiquidity].label}
                        </span>
                      )}
                      {(trip.mugRiskLevel === 'high' || trip.mugRiskLevel === 'elevated') && (
                        <span
                          title={trip.mugRiskNote ?? 'Mug risk — carry less or buy within 15s'}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            trip.mugRiskLevel === 'high'
                              ? 'bg-[#f87171]/15 text-[#fca5a5]'
                              : 'bg-[#fbbf24]/15 text-[#fcd34d]'
                          }`}
                        >
                          {trip.mugRiskLevel === 'high' ? 'Mug risk' : '>$1M'}
                        </span>
                      )}
                      {trip.tripNumber === 1 && !trip.isCurrentTrip && (
                        <a
                          href="https://www.torn.com/page.php?sid=travel"
                          target="_blank"
                          rel="noreferrer noopener"
                          onClick={() => trackEvent('travel_link_click', 'classic')}
                          title="Open Torn travel agency"
                          className="inline-flex items-center gap-0.5 text-[11px] text-[#93c5fd] hover:underline"
                        >
                          <span>Go</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    {trip.note && (
                      <div className="mt-0.5 pl-7 text-[11px] text-[#7c8596]">{trip.note}</div>
                    )}
                  </td>
                  <td className="font-mono-num px-3 py-3 align-top whitespace-nowrap text-[#9aa3b2]">
                    <div suppressHydrationWarning>
                      {formatClock(trip.departAt, settings.timeDisplay, settings.clockFormat)}
                      <span className="mx-1 text-[#4c5463]">→</span>
                      <span className="text-[#eceef2]" suppressHydrationWarning>
                        {formatClock(
                          trip.returnAt ?? trip.landAbroadAt,
                          settings.timeDisplay,
                          settings.clockFormat,
                        )}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#7c8596]" suppressHydrationWarning>
                      {formatDurationShort(trip.durationMinutes)}
                      {trip.landAbroadAt && !trip.isOneWayEnd && trip.currentPhase !== 'in_abroad'
                        ? ` · land ${formatClock(trip.landAbroadAt, settings.timeDisplay, settings.clockFormat)}`
                        : ''}
                    </div>
                  </td>
                  {betaMode && (
                    <td className="px-3 py-3 align-top">
                      {trip.currentCarryItems && trip.currentCarryItems.length > 0 ? (
                        <div className="flex flex-col gap-0.5">
                          {trip.currentCarryItems.map((ci) => (
                            <div
                              key={ci.itemId}
                              title={`${ci.shopName}${ci.sellableHere ? ` · ${formatMoney(ci.sellPrice)}/unit (${ci.priceIsLive ? 'live Black Market' : '75% shop'})` : ''}`}
                              className="inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <span className="rounded bg-[#3b82f6]/15 px-1 py-0.5 text-[9px] font-medium text-[#93c5fd]">
                                Carrying
                              </span>
                              <ItemIcon itemId={ci.itemId} size={24} />
                              <span className="font-mono-num text-[#9aa3b2]">{ci.qty}×</span>
                              <span className="text-[#eceef2]">{ci.itemName}</span>
                              <span className={`font-mono-num text-[11px] ${ci.sellableHere ? 'text-[#4ade80]' : 'text-[#677080]'}`}>
                                {ci.sellableHere ? formatMoney(ci.revenue) : 'not sold here'}
                              </span>
                            </div>
                          ))}
                          {(trip.currentCarryRevenue ?? 0) > 0 && (
                            <div className="font-mono-num text-[11px] text-[#4ade80]">
                              If sold: +{formatMoney(trip.currentCarryRevenue)} cash
                            </div>
                          )}
                        </div>
                      ) : !trip.outboundItems || trip.outboundItems.length === 0 ? (
                        <span className="text-[12px] text-[#555d6e]">
                          {trip.noOutboundReason ?? (trip.isCurrentTrip ? 'Already traveling' : 'Fly empty')}
                        </span>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {trip.outboundItems.map((oi) => (
                            <div key={oi.itemId} className="flex flex-col whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_DOT[oi.category]}`} />
                                <ItemIcon itemId={oi.itemId} size={24} />
                                <span className="font-mono-num text-[#9aa3b2]">{oi.qty}×</span>
                                <a
                                  href={tornBuyUrl(oi.itemId, oi.itemName, oi.buySource)}
                                  target="_blank"
                                  rel="noreferrer noopener"
                                  onClick={() => onOutboundLinkClick?.()}
                                  className="inline-flex items-center gap-1 text-[#eceef2] underline-offset-2 transition hover:text-[#93c5fd] hover:underline"
                                >
                                  <span>{oi.itemName}</span>
                                  <ExternalLink className="h-2.5 w-2.5 shrink-0 text-[#677080]" />
                                </a>
                                <span className={`text-[10px] font-medium ${SHORT_BUY_SRC[oi.buySource].cls}`}>
                                  {SHORT_BUY_SRC[oi.buySource].label}
                                </span>
                                {oi.priceIsLive && (
                                  <span className="rounded bg-[#1a1d24] px-1 py-0.5 text-[9px] text-[#7c8596]">
                                    live BM
                                  </span>
                                )}
                                {oi.cityStockVerified && oi.cityInStock !== undefined && (
                                  <span className="rounded bg-[#101c16] px-1 py-0.5 text-[9px] font-medium text-[#86efac]">
                                    {oi.cityInStock} in shop
                                  </span>
                                )}
                                {oi.listingVerified !== undefined && (
                                  <span
                                    title={
                                      oi.listingVerified
                                        ? `Live Item Market listings${oi.unitPrices?.length ? `: ${oi.unitPrices.map((p) => formatMoney(p)).join(' · ')}` : ''}`
                                        : 'Market listing depth unverified — capped to 1× safely (connect API key while in Torn for exact multi-unit prices)'
                                    }
                                    className={`rounded px-1 py-0.5 text-[9px] font-medium ${
                                      oi.listingVerified
                                        ? 'bg-[#38bdf8]/15 text-[#38bdf8]'
                                        : 'bg-[#fbbf24]/15 text-[#fbbf24]'
                                    }`}
                                  >
                                    {oi.listingVerified ? 'live mkt' : oi.isUniqueEquip ? '1× uniq' : '1× est'}
                                  </span>
                                )}
                                {onBlacklistOutbound && (
                                  <button
                                    type="button"
                                    onClick={() => onBlacklistOutbound(oi.itemId)}
                                    aria-label={`Blacklist outbound ${oi.itemName}`}
                                    title={`Blacklist outbound ${oi.itemName}`}
                                    className="opacity-0 transition group-hover:opacity-100 text-[#677080] hover:text-[#f87171]"
                                  >
                                    <EyeOff className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                              <div className="font-mono-num pl-3 text-[11px] text-[#7c8596]">
                                {formatMoney(oi.buyPrice)}
                                <span className="mx-1 text-[#4c5463]">→</span>
                                {formatMoney(oi.sellPrice)}{' '}
                                <span className={oi.profit >= 0 ? 'text-[#4ade80]' : 'text-[#f87171]'}>
                                  ({oi.profit >= 0 ? '+' : ''}
                                  {formatMoney(oi.profit)})
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-3 align-top">
                    {trip.items.length === 0 ? (
                      <span className="text-[#7c8596]">—</span>
                    ) : (
                      <div className="flex flex-col gap-0.5">
                        {trip.items.map((bi) => (
                          <div
                            key={bi.itemId}
                            title={`Buy ${formatMoney(bi.buyCost)} → Sell ${formatMoney(bi.sellPrice)} · Profit ${formatMoney(bi.profit)}${bi.stockNote ? ` · ${bi.stockNote}` : ''}`}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_DOT[bi.category]}`} />
                            <ItemIcon itemId={bi.itemId} size={24} />
                            <span className="font-mono-num text-[#9aa3b2]">{bi.qty}×</span>
                            <span className={CATEGORY_TEXT[bi.category]}>{bi.itemName}</span>
                            {bi.usedBonusSlot && (
                              <span className="font-mono-num text-[11px] text-[#7c8596]">+5</span>
                            )}
                            {bi.resolvedSellSource && (
                              <span className={`text-[10px] font-medium ${SRC_BADGE[bi.resolvedSellSource].cls}`}>
                                {SRC_BADGE[bi.resolvedSellSource].label}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onBlacklist(bi.itemId)}
                              title={`Blacklist ${bi.itemName}`}
                              className="opacity-0 transition group-hover:opacity-100 text-[#677080] hover:text-[#f87171]"
                            >
                              <EyeOff className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right align-top whitespace-nowrap">
                    {betaMode ? (
                      trip.currentPhase === 'returning' ? (
                        <span className="text-[#7c8596]">—</span>
                      ) : (
                        <>
                          <div
                            title={
                              (trip.carryFlightCash ?? trip.totalCashNeeded) === 0
                                ? `Carry $0 on flight — outbound/bag sale (${formatMoney(trip.currentCarryRevenue ?? trip.outboundRevenue ?? 0)}) covers return load (${formatMoney(trip.inboundCost ?? 0)})`
                                : `Carry on flight: ${formatMoney(trip.carryFlightCash ?? trip.totalCashNeeded)} (return load ${formatMoney(trip.inboundCost ?? 0)} − sale proceeds ${formatMoney(trip.currentCarryRevenue ?? trip.outboundRevenue ?? 0)})`
                            }
                            className={
                              (trip.carryFlightCash ?? trip.totalCashNeeded) === 0
                                ? 'font-medium text-[#4ade80]'
                                : cashGradeClass(trip.carryFlightCash ?? trip.totalCashNeeded, trip.isCurrentTrip)
                            }
                          >
                            Fly {formatMoney(trip.carryFlightCash ?? trip.totalCashNeeded)}
                          </div>
                          {(trip.buyHereCash ?? 0) > 0 && (
                            <div
                              title={`Spend in Torn before departing (outbound buys${trip.bctCost > 0 ? ` + BCT ${formatMoney(trip.bctCost)}` : ''})`}
                              className="mt-0.5 text-[11px] text-[#9aa3b2]"
                            >
                              Here {formatMoney(trip.buyHereCash!)}
                            </div>
                          )}
                          {trip.isCurrentTrip && (trip.currentCarryRevenue ?? 0) > 0 && (
                            <div className="mt-0.5 text-[11px] text-[#4ade80]/80">
                              Bag +{formatMoney(trip.currentCarryRevenue!)}
                            </div>
                          )}
                          {trip.bctCost > 0 && (trip.buyHereCash ?? 0) <= trip.bctCost && (
                            <div className="mt-0.5 text-[11px] text-[#7c8596]">incl. BCT {formatMoney(trip.bctCost)}</div>
                          )}
                        </>
                      )
                    ) : (
                      <>
                        <div className={cashGradeClass(trip.totalCashNeeded, trip.isCurrentTrip)}>
                          {trip.totalCashNeeded > 0 ? formatMoney(trip.totalCashNeeded) : '—'}
                        </div>
                        {trip.bctCost > 0 && (
                          <div className="mt-0.5 text-[11px] text-[#7c8596]">incl. BCT {formatMoney(trip.bctCost)}</div>
                        )}
                      </>
                    )}
                  </td>
                  <td className="font-mono-num px-5 py-3 text-right align-top whitespace-nowrap">
                    <div className={trip.profit > 0 ? 'font-medium text-[#4ade80]' : 'text-[#7c8596]'}>
                      {trip.profit > 0 ? `+${formatMoney(trip.profit)}` : '—'}
                    </div>
                    {trip.profit > 0 && (
                      <div className="text-[11px] text-[#7c8596]">
                        {formatMoney(trip.profitPerHour)}/hr
                        {betaMode && (trip.outboundProfit ?? 0) > 0
                          ? ` · out +${formatMoney(trip.outboundProfit)}`
                          : ''}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </section>
  );
});
