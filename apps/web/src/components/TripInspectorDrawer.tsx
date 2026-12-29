'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  Copy,
  ExternalLink,
  EyeOff,
  ShieldCheck,
  X,
} from 'lucide-react';
import { tornItemImageUrl, type PlannedTrip, type PlannerSettings, type TornEventNotice } from '@torn-travel/core';
import { formatClock, formatDurationShort, formatMoney } from '@/lib/format';
import { HONEST_DOT_HEX, LIQUIDITY_BADGE } from '@/lib/ui-tokens';
import { CountryFlag } from './CountryFlag';

interface TripInspectorDrawerProps {
  trip: PlannedTrip;
  settings: PlannerSettings;
  eventNotice?: TornEventNotice | null;
  betaMode: boolean;
  onBlacklist: (itemId: number) => void;
  onBlacklistOutbound?: (itemId: number) => void;
  onClose: () => void;
}

export function TripInspectorDrawer({
  trip,
  settings,
  eventNotice,
  betaMode,
  onBlacklist,
  onBlacklistOutbound,
  onClose,
}: TripInspectorDrawerProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const series = trip.forecastSeries ?? [];
  const maxStock = Math.max(10, ...series.map((p) => p.stock), trip.predictedStockOnLanding ?? 0, trip.peakP90Qty ?? 0);
  const segStart = series[0]?.offsetMin ?? 0;
  const segEnd = series[series.length - 1]?.offsetMin ?? 60;
  const span = Math.max(1, segEnd - segStart);
  const polyPts =
    series.length >= 2
      ? series
          .map((p) => {
            const x = ((p.offsetMin - segStart) / span) * 100;
            const y = 92 - (Math.max(0, p.stock) / maxStock) * 80;
            return `${x.toFixed(2)},${y.toFixed(2)}`;
          })
          .join(' ')
      : '';

  const copyShoppingList = async () => {
    const lines = [
      `Trip #${trip.tripNumber}: ${trip.countryName}`,
      `Schedule: ${formatClock(trip.departAt, settings.timeDisplay, settings.clockFormat)} → ${formatClock(trip.returnAt ?? trip.landAbroadAt, settings.timeDisplay, settings.clockFormat)}`,
      ...(betaMode && trip.outboundItems?.length
        ? ['Outbound (sell):', ...trip.outboundItems.map((o) => `- ${o.qty}x ${o.itemName} (buy <= ${formatMoney(o.buyPrice)} -> sell ${formatMoney(o.sellPrice)})`)]
        : []),
      ...(trip.items.length
        ? ['Buy abroad:', ...trip.items.map((b) => `- ${b.qty}x ${b.itemName} (${formatMoney(b.buyCost)} each)`)]
        : []),
      `Carry cash: ${formatMoney(trip.carryFlightCash ?? trip.totalCashNeeded)} · Est. profit: ${formatMoney(trip.profit)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const dotHex = trip.stockDotColor ? HONEST_DOT_HEX[trip.stockDotColor] : '#4ade80';
  const liqMeta = trip.primaryLiquidity ? LIQUIDITY_BADGE[trip.primaryLiquidity] : null;
  const hasConformal =
    trip.conformalLowMin !== null &&
    trip.conformalLowMin !== undefined &&
    trip.conformalHighMin !== null &&
    trip.conformalHighMin !== undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Trip #${trip.tripNumber} ${trip.countryName} details`}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[440px] flex-col border-l border-[#20242c] bg-[#0b0c0e] text-[#eceef2] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#20242c] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 overflow-hidden rounded-full border border-[#2d323d] bg-[#111317]">
              <CountryFlag code={trip.countryCode} variant="circle" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold leading-tight">
                #{trip.tripNumber} {trip.countryName}
              </h2>
              <p className="font-mono-num text-[11px] text-[#7c8596]" suppressHydrationWarning>
                {formatClock(trip.departAt, settings.timeDisplay, settings.clockFormat)} →{' '}
                {formatClock(trip.returnAt ?? trip.landAbroadAt, settings.timeDisplay, settings.clockFormat)} ·{' '}
                {formatDurationShort(trip.durationMinutes)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trip inspector"
            className="rounded border border-[#20242c] bg-[#111317] p-1.5 text-[#9aa3b2] transition hover:border-[#3d4452] hover:text-[#eceef2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-3 divide-x divide-[#20242c] rounded-lg border border-[#20242c] bg-[#111317]">
            <div className="px-3 py-2.5">
              <div className="text-[11px] text-[#7c8596]">Net profit</div>
              <div className="font-mono-num text-[15px] font-semibold text-[#4ade80]">
                +{formatMoney(trip.profit)}
              </div>
            </div>
            <div className="px-3 py-2.5">
              <div className="text-[11px] text-[#7c8596]">Fly cash</div>
              <div className="font-mono-num text-[15px] font-semibold">
                {formatMoney(trip.carryFlightCash ?? trip.totalCashNeeded)}
              </div>
            </div>
            <div className="px-3 py-2.5">
              <div className="text-[11px] text-[#7c8596]">On landing</div>
              <div className="font-mono-num flex items-center gap-1.5 text-[15px] font-semibold">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: dotHex }} />
                <span>~{trip.predictedStockOnLanding?.toLocaleString('en-US') ?? '?'}</span>
              </div>
            </div>
          </div>

          {/* Honest Badges & Mug Risk */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {liqMeta && (
              <span className={`rounded-full border px-2 py-0.5 font-medium ${liqMeta.cls}`}>
                Liquidity: {liqMeta.label}
              </span>
            )}
            {trip.mugRiskLevel === 'safe' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#1f3328] bg-[#101c16] px-2 py-0.5 font-medium text-[#86efac]">
                <ShieldCheck className="h-3 w-3" />
                Mug-safe ($0)
              </span>
            )}
            {trip.predictionModel && (
              <span className="rounded-full border border-[#282d38] bg-[#16191f] px-2 py-0.5 font-mono-num text-[#9aa3b2]">
                {trip.predictionModel.replace(/_/g, ' ')}
              </span>
            )}
            {trip.hazardProb !== null && trip.hazardProb !== undefined && (
              <span className="rounded-full border border-[#282d38] bg-[#16191f] px-2 py-0.5 font-mono-num text-[#93c5fd]">
                15m hazard {Math.round(trip.hazardProb * 100)}%
              </span>
            )}
          </div>

          {trip.mugRiskNote && (trip.mugRiskLevel === 'high' || trip.mugRiskLevel === 'elevated') && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[12px] ${
                trip.mugRiskLevel === 'high'
                  ? 'border-[#4a2020] bg-[#1a0f0f] text-[#fca5a5]'
                  : 'border-[#4a3a18] bg-[#1b160c] text-[#fcd34d]'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{trip.mugRiskNote}</span>
            </div>
          )}

          {eventNotice && (
            <div className="rounded-lg border border-[#3d3320] bg-[#17140d] px-3 py-2 text-[12px] text-[#fcd34d]">
              <strong>{eventNotice.name}:</strong> {eventNotice.note}
            </div>
          )}

          {/* Enlarged Forecast + Conformal Band */}
          {polyPts && (
            <div className="rounded-lg border border-[#20242c] bg-[#111317] p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] text-[#7c8596]">
                <span>Restock &amp; drain forecast</span>
                {hasConformal && (
                  <span className="font-mono-num text-[#9aa3b2]">
                    Band: {trip.conformalLowMin}–{trip.conformalHighMin}m (p10–p90)
                  </span>
                )}
              </div>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-28 w-full">
                <line x1="0" y1="92" x2="100" y2="92" stroke="#20242c" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                <polyline
                  points={polyPts}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="1.8"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {trip.oosCooldownP50Min !== null && trip.oosCooldownP50Min !== undefined && (
                <div className="font-mono-num mt-2 flex justify-between text-[11px] text-[#7c8596]">
                  <span>OOS p20: {Math.round(trip.oosCooldownP20Min ?? 0)}m</span>
                  <span className="text-[#eceef2]">p50: {Math.round(trip.oosCooldownP50Min)}m</span>
                  <span>p80: {Math.round(trip.oosCooldownP80Min ?? 0)}m</span>
                </div>
              )}
            </div>
          )}

          {/* Inbound Shopping List */}
          {trip.items.length > 0 && (
            <div className="rounded-lg border border-[#20242c] bg-[#111317] p-3">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[#7c8596]">
                Buy abroad
              </div>
              <div className="space-y-2">
                {trip.items.map((bi) => (
                  <div key={bi.itemId} className="flex items-center justify-between gap-2 text-[13px]">
                    <div className="flex min-w-0 items-center gap-2">
                      <img
                        src={tornItemImageUrl(bi.itemId)}
                        alt=""
                        width={24}
                        height={24}
                        className="h-6 w-6 shrink-0 object-contain"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          <span className="font-mono-num mr-1 text-[#9aa3b2]">{bi.qty}×</span>
                          {bi.itemName}
                        </div>
                        <div className="font-mono-num text-[11px] text-[#7c8596]">
                          {formatMoney(bi.buyCost)} → {formatMoney(bi.sellPrice)}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono-num text-[12px] text-[#4ade80]">+{formatMoney(bi.profit)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          onBlacklist(bi.itemId);
                          onClose();
                        }}
                        title={`Blacklist ${bi.itemName}`}
                        className="rounded p-1 text-[#677080] hover:bg-[#1a1d24] hover:text-[#f87171]"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Outbound Items (BETA) */}
          {betaMode && trip.outboundItems && trip.outboundItems.length > 0 && (
            <div className="rounded-lg border border-[#20242c] bg-[#111317] p-3">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[#fbbf24]">
                Pack outbound (sell abroad)
              </div>
              <div className="space-y-2.5">
                {trip.outboundItems.map((oi) => (
                  <div key={oi.itemId} className="space-y-1 text-[13px]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <img
                          src={tornItemImageUrl(oi.itemId)}
                          alt=""
                          width={24}
                          height={24}
                          className="h-6 w-6 shrink-0 object-contain"
                        />
                        <span className="truncate font-medium">
                          <span className="font-mono-num mr-1 text-[#9aa3b2]">{oi.qty}×</span>
                          {oi.itemName}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono-num text-[12px] text-[#4ade80]">+{formatMoney(oi.profit)}</span>
                        {onBlacklistOutbound && (
                          <button
                            type="button"
                            onClick={() => {
                              onBlacklistOutbound(oi.itemId);
                              onClose();
                            }}
                            title={`Blacklist outbound ${oi.itemName}`}
                            className="rounded p-1 text-[#677080] hover:bg-[#1a1d24] hover:text-[#f87171]"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {oi.unitPrices && oi.unitPrices.length > 0 && (
                      <div className="font-mono-num pl-8 text-[11px] text-[#38bdf8]">
                        Live listings: {oi.unitPrices.map((p) => formatMoney(p)).join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Runner-up Alternative Item */}
          {trip.alternativeItem && (
            <div className="rounded-lg border border-[#20242c] bg-[#111317] p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#7c8596]">
                <ArrowDownUp className="h-3 w-3" />
                <span>Backup item if primary sells out</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <div className="flex items-center gap-2">
                  <img
                    src={tornItemImageUrl(trip.alternativeItem.itemId)}
                    alt=""
                    width={24}
                    height={24}
                    className="h-6 w-6 object-contain"
                  />
                  <span>
                    <span className="font-mono-num mr-1 text-[#9aa3b2]">{trip.alternativeItem.qty}×</span>
                    {trip.alternativeItem.itemName}
                  </span>
                </div>
                <span className="font-mono-num text-[12px] text-[#4ade80]">
                  +{formatMoney(trip.alternativeItem.profit)}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-[#7c8596]">
                <span className="font-mono-num">
                  Est. stock ~{trip.alternativeItem.predictedStockOnLanding?.toLocaleString('en-US') ?? '?'}
                </span>
                {trip.primaryItemId && (
                  <button
                    type="button"
                    onClick={() => {
                      onBlacklist(trip.primaryItemId!);
                      onClose();
                    }}
                    className="text-[#93c5fd] hover:underline"
                  >
                    Hide primary &amp; switch
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-[#20242c] px-5 py-3">
          <button
            type="button"
            onClick={copyShoppingList}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#282d38] bg-[#16191f] px-3 py-2 text-[12px] font-medium text-[#eceef2] transition hover:border-[#4c5463]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#4ade80]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'List copied' : 'Copy shopping list'}</span>
          </button>
          <a
            href="https://www.torn.com/page.php?sid=travel"
            target="_blank"
            rel="noreferrer noopener"
            className="flex items-center justify-center gap-1.5 rounded-md bg-[#eceef2] px-3 py-2 text-[12px] font-semibold text-[#0b0c0e] transition hover:bg-white"
          >
            <span>Open Torn</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </aside>
    </div>
  );
}
