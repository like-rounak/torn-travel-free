'use client';

import { memo } from 'react';
import { ArrowRight, ExternalLink } from 'lucide-react';
import type {
  OutboundBuySource,
  TwoWayPlanResult,
  TwoWayTripOption,
} from '@torn-travel/core';
import { formatDurationShort, formatMoney } from '@/lib/format';
import { trackEvent } from '@/lib/telemetry';
import { CATEGORY_DOT, SHORT_BUY_SRC, cashGradeClass } from '@/lib/ui-tokens';
import { CountryFlag } from './CountryFlag';

interface BetaTwoWayViewProps {
  plan: TwoWayPlanResult;
  outboundBuySource: OutboundBuySource;
  respectCityBuyCap: boolean;
  sortBy: 'profitPerHour' | 'totalProfit';
  onOutboundSourceChange: (src: OutboundBuySource) => void;
  onToggleCityCap: () => void;
  onSortChange: (sort: 'profitPerHour' | 'totalProfit') => void;
}

const BUY_SOURCE_LABELS: Array<[OutboundBuySource, string]> = [
  ['best_bulk', 'Best bulk'],
  ['bazaar_average', 'Bazaar avg'],
  ['market_price', 'Market'],
  ['lowest_price', 'Lowest'],
  ['city_buy', 'City shop'],
];

function BestRouteCard({ best }: { best: TwoWayTripOption }) {
  return (
    <div className="border-b border-[#20242c] bg-[#0e1014] px-4 py-4 sm:px-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-[#fbbf24]/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#fbbf24]">
            BEST LIVE ROUTE
          </span>
          <CountryFlag code={best.countryCode} size="md" />
          <span className="text-[15px] font-semibold text-[#eceef2]">{best.countryName}</span>
          {best.isActiveTrip && (
            <span className="rounded bg-[#3b82f6]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#93c5fd]">
              {best.activePhase === 'in_abroad' ? 'Abroad' : 'In flight'}
            </span>
          )}
          <span className="font-mono-num text-[12px] text-[#7c8596]">
            {formatDurationShort(best.roundTripMinutes)} RT
          </span>
        </div>
        {!best.isActiveTrip && (
          <a
            href="https://www.torn.com/page.php?sid=travel"
            target="_blank"
            rel="noreferrer"
            onClick={() => trackEvent('travel_link_click', 'beta')}
            className="inline-flex items-center gap-1 text-[12px] text-[#93c5fd] hover:underline"
          >
            <span>Open Torn travel</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr]">
        <div className="rounded border border-[#20242c] bg-[#111317] p-3.5">
          <div className="mb-2 flex items-center justify-between text-[12px]">
            <span className="font-medium text-[#eceef2]">1. Pack outbound &amp; sell abroad</span>
            <span className={`font-mono-num font-medium ${best.outboundProfit > 0 ? 'text-[#4ade80]' : 'text-[#7c8596]'}`}>
              {best.outboundProfit > 0 ? `+${formatMoney(best.outboundProfit)}` : '$0'}
            </span>
          </div>
          {best.outboundItems.length === 0 ? (
            <p className="text-[12px] text-[#677080]">
              {best.noOutboundReason ?? 'Fly empty — no profitable outbound sales.'}
            </p>
          ) : (
            <div className="space-y-1.5 text-[13px]">
              {best.outboundItems.map((oi) => (
                <div key={oi.itemId} className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_DOT[oi.category]}`} />
                    <span className="font-mono-num text-[#9aa3b2]">{oi.qty}×</span>
                    <span className="truncate text-[#eceef2]">{oi.itemName}</span>
                    <span className={`text-[10px] font-medium ${SHORT_BUY_SRC[oi.buySource].cls}`}>
                      {SHORT_BUY_SRC[oi.buySource].label}
                    </span>
                    <span className="rounded bg-[#1a1d24] px-1.5 py-0.5 text-[10px] text-[#7c8596]">
                      {oi.priceIsLive ? 'live BM' : '75% shop'}
                    </span>
                  </div>
                  <div className="font-mono-num shrink-0 text-[12px] text-[#9aa3b2]">
                    {formatMoney(oi.buyPrice)} → <span className="text-[#eceef2]">{formatMoney(oi.sellPrice)}</span>
                  </div>
                </div>
              ))}
              <div className="font-mono-num border-t border-[#1c2027] pt-1.5 text-[11px] text-[#7c8596]">
                Spend {formatMoney(best.outboundCost)} in Torn · collect {formatMoney(best.outboundRevenue)} abroad
              </div>
            </div>
          )}
        </div>

        <div className="hidden items-center justify-center md:flex">
          <ArrowRight className="h-4 w-4 text-[#4c5463]" />
        </div>

        <div className="rounded border border-[#20242c] bg-[#111317] p-3.5">
          <div className="mb-2 flex items-center justify-between text-[12px]">
            <span className="font-medium text-[#eceef2]">2. Buy abroad (live stock) &amp; return</span>
            <span className={`font-mono-num font-medium ${best.inboundProfit > 0 ? 'text-[#4ade80]' : 'text-[#7c8596]'}`}>
              {best.inboundProfit > 0 ? `+${formatMoney(best.inboundProfit)}` : '$0'}
            </span>
          </div>
          {best.inboundItems.length === 0 ? (
            <p className="text-[12px] text-[#677080]">No profitable live in-stock items right now.</p>
          ) : (
            <div className="space-y-1.5 text-[13px]">
              {best.inboundItems.map((bi) => (
                <div key={bi.itemId} className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_DOT[bi.category]}`} />
                    <span className="font-mono-num text-[#9aa3b2]">{bi.qty}×</span>
                    <span className="truncate text-[#eceef2]">{bi.itemName}</span>
                    {bi.usedBonusSlot && (
                      <span className="font-mono-num text-[11px] text-[#7c8596]">+5</span>
                    )}
                  </div>
                  <div className="font-mono-num shrink-0 text-[12px] text-[#9aa3b2]">
                    {formatMoney(bi.buyCost)} → <span className="text-[#eceef2]">{formatMoney(bi.sellPrice)}</span>
                  </div>
                </div>
              ))}
              <div className="font-mono-num border-t border-[#1c2027] pt-1.5 text-[11px] text-[#7c8596]">
                Spend {formatMoney(best.inboundCost)} abroad
                {best.bctCost > 0 ? ` · BCT ${formatMoney(best.bctCost)}` : ''}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export const BetaTwoWayView = memo(function BetaTwoWayView({
  plan,
  outboundBuySource,
  respectCityBuyCap,
  sortBy,
  onOutboundSourceChange,
  onToggleCityCap,
  onSortChange,
}: BetaTwoWayViewProps) {
  const best = plan.best;

  return (
    <section className="rounded-lg border border-[#20242c] bg-[#111317]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#20242c] px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h1 className="text-[16px] font-semibold tracking-tight text-[#eceef2]">
            Two-Way Live Routes
          </h1>
          <span className="rounded bg-[#fbbf24]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#fbbf24]">
            BETA
          </span>
          <span className="text-[12px] text-[#7c8596]">
            Live data only · zero predictions · 0 outbound on loss
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[12px]">
          <label className="flex items-center gap-2 text-[#7c8596]">
            <span>Buy in Torn</span>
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
          <label className="flex cursor-pointer items-center gap-1.5 text-[#9aa3b2] hover:text-[#eceef2]">
            <input
              type="checkbox"
              checked={respectCityBuyCap}
              onChange={onToggleCityCap}
              className="h-3.5 w-3.5 accent-[#3b82f6]"
            />
            <span>City 100/d cap</span>
          </label>
          <div className="flex rounded border border-[#20242c] bg-[#16191f] p-0.5">
            {(
              [
                ['profitPerHour', 'Rate/hr'],
                ['totalProfit', 'Total'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => onSortChange(k)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                  sortBy === k ? 'bg-[#eceef2] text-[#0b0c0e]' : 'text-[#9aa3b2] hover:text-[#eceef2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3-KPI Strip */}
      <div className="grid grid-cols-3 divide-x divide-[#20242c] border-b border-[#20242c]">
        <div className="px-3 py-3 sm:px-5 sm:py-3.5">
          <div className="text-[11px] text-[#7c8596] sm:text-[12px]">Best profit</div>
          <div className="font-mono-num mt-0.5 text-[16px] font-semibold text-[#4ade80] sm:text-xl">
            {best ? formatMoney(best.totalProfit) : '$0'}
          </div>
        </div>
        <div className="px-3 py-3 sm:px-5 sm:py-3.5">
          <div className="text-[11px] text-[#7c8596] sm:text-[12px]">Rate / hr</div>
          <div className="font-mono-num mt-0.5 text-[16px] font-semibold text-[#eceef2] sm:text-xl">
            {best ? formatMoney(best.profitPerHour) : '$0'}
          </div>
        </div>
        <div className="px-3 py-3 sm:px-5 sm:py-3.5">
          <div className="text-[11px] text-[#7c8596] sm:text-[12px]">Cash out</div>
          <div className="font-mono-num mt-0.5 text-[16px] font-semibold text-[#eceef2] sm:text-xl">
            {best ? formatMoney(best.netCashRequired) : '$0'}
          </div>
        </div>
      </div>

      {best && <BestRouteCard best={best} />}

      {plan.options.length === 0 ? (
        <div className="px-5 py-12 text-center text-[13px] text-[#7c8596]">
          No destinations match your filters or E/N waste cap.
        </div>
      ) : (
        <>
          {/* Mobile Card List (no horizontal scrolling on phones) */}
          <div className="divide-y divide-[#1a1d24] md:hidden">
            {plan.options.map((opt, idx) => (
              <div
                key={opt.countryCode}
                className={`px-4 py-3.5 ${opt.isActiveTrip ? 'bg-[#3b82f6]/[0.05]' : ''}`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-[12px] text-[#677080]">{idx + 1}</span>
                    <CountryFlag code={opt.countryCode} size="md" />
                    <span className="font-medium text-[#eceef2]">{opt.countryName}</span>
                    <span className="font-mono-num text-[11px] text-[#7c8596]">
                      {formatDurationShort(opt.roundTripMinutes)}
                    </span>
                  </div>
                  <div className="font-mono-num text-right">
                    <div className={opt.totalProfit > 0 ? 'text-[14px] font-semibold text-[#4ade80]' : 'text-[13px] text-[#7c8596]'}>
                      {opt.totalProfit > 0 ? `+${formatMoney(opt.totalProfit)}` : formatMoney(opt.totalProfit)}
                    </div>
                    <div className="text-[11px] text-[#7c8596]">{formatMoney(opt.profitPerHour)}/hr</div>
                  </div>
                </div>
                <div className="space-y-1.5 pl-4 text-[12px]">
                  <div className="flex items-start justify-between gap-2">
                    <span className="shrink-0 text-[#677080]">Out</span>
                    <div className="text-right">
                      {opt.outboundItems.length === 0 ? (
                        <span className="text-[#555d6e]">
                          {opt.isActiveTrip ? opt.noOutboundReason : 'Fly empty'}
                        </span>
                      ) : (
                        opt.outboundItems.map((oi) => (
                          <div key={oi.itemId} className="inline-flex items-center gap-1 text-[#eceef2]">
                            <span className={`h-1.5 w-1.5 rounded-full ${CATEGORY_DOT[oi.category]}`} />
                            <span className="font-mono-num text-[#9aa3b2]">{oi.qty}×</span>
                            <span>{oi.itemName}</span>
                            <span className={`text-[10px] ${SHORT_BUY_SRC[oi.buySource].cls}`}>
                              {SHORT_BUY_SRC[oi.buySource].label}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="shrink-0 text-[#677080]">Back</span>
                    <div className="text-right">
                      {opt.inboundItems.length === 0 ? (
                        <span className="text-[#555d6e]">No live stock</span>
                      ) : (
                        opt.inboundItems.map((bi) => (
                          <div key={bi.itemId} className="inline-flex items-center gap-1 text-[#eceef2]">
                            <span className={`h-1.5 w-1.5 rounded-full ${CATEGORY_DOT[bi.category]}`} />
                            <span className="font-mono-num text-[#9aa3b2]">{bi.qty}×</span>
                            <span>{bi.itemName}</span>
                            {bi.usedBonusSlot && <span className="font-mono-num text-[10px] text-[#7c8596]">+5</span>}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-0.5 text-[11px]">
                    <span className="text-[#677080]">
                      Out profit:{' '}
                      <span className={`font-mono-num ${opt.outboundProfit > 0 ? 'text-[#4ade80]' : 'text-[#555d6e]'}`}>
                        {opt.outboundProfit > 0 ? `+${formatMoney(opt.outboundProfit)}` : '—'}
                      </span>
                    </span>
                    <span className={`font-mono-num ${cashGradeClass(opt.netCashRequired, opt.isActiveTrip)}`}>
                      {opt.netCashRequired > 0 ? formatMoney(opt.netCashRequired) : '—'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[820px] text-left text-[13px]">
              <thead className="border-b border-[#1c2027] text-[12px] text-[#7c8596]">
                <tr>
                  <th className="w-10 px-5 py-2.5 font-normal whitespace-nowrap">#</th>
                  <th className="px-3 py-2.5 font-normal whitespace-nowrap">Destination</th>
                  <th className="px-3 py-2.5 font-normal whitespace-nowrap">Flight</th>
                  <th className="px-3 py-2.5 font-normal whitespace-nowrap">Pack outbound (sell abroad)</th>
                  <th className="px-3 py-2.5 font-normal whitespace-nowrap">Bring back (live stock)</th>
                  <th className="px-3 py-2.5 text-right font-normal whitespace-nowrap">Cash out</th>
                  <th className="px-3 py-2.5 text-right font-normal whitespace-nowrap">Outbound</th>
                  <th className="px-5 py-2.5 text-right font-normal whitespace-nowrap">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a1d24]">
                {plan.options.map((opt, idx) => (
                  <tr
                    key={opt.countryCode}
                    className={`transition hover:bg-[#16191f]/70 ${opt.isActiveTrip ? 'bg-[#3b82f6]/[0.05]' : ''}`}
                  >
                    <td className="font-mono-num px-5 py-3 align-top text-[#7c8596]">{idx + 1}</td>
                    <td className="px-3 py-3 align-top whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <CountryFlag code={opt.countryCode} size="md" />
                        <span className="font-medium text-[#eceef2]">{opt.countryName}</span>
                        {opt.isActiveTrip && (
                          <span className="rounded bg-[#3b82f6]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#93c5fd]">
                            {opt.activePhase === 'in_abroad' ? 'Abroad' : 'In flight'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="font-mono-num px-3 py-3 align-top whitespace-nowrap text-[#9aa3b2]">
                      {formatDurationShort(opt.roundTripMinutes)}
                    </td>
                    <td className="px-3 py-3 align-top">
                      {opt.outboundItems.length === 0 ? (
                        <span className="text-[12px] text-[#555d6e]">
                          {opt.isActiveTrip ? opt.noOutboundReason : 'Fly empty'}
                        </span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          {opt.outboundItems.map((oi) => (
                            <div
                              key={oi.itemId}
                              title={`${oi.shopName} · Buy ${formatMoney(oi.buyPrice)} (${oi.buySource}) → Sell ${formatMoney(oi.sellPrice)} (${oi.priceIsLive ? 'live Black Market' : '75% shop'})`}
                              className="inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_DOT[oi.category]}`} />
                              <span className="font-mono-num text-[#9aa3b2]">{oi.qty}×</span>
                              <span className="text-[#eceef2]">{oi.itemName}</span>
                              <span className={`text-[10px] font-medium ${SHORT_BUY_SRC[oi.buySource].cls}`}>
                                {SHORT_BUY_SRC[oi.buySource].label}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top">
                      {opt.inboundItems.length === 0 ? (
                        <span className="text-[12px] text-[#555d6e]">No live stock</span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          {opt.inboundItems.map((bi) => (
                            <div key={bi.itemId} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_DOT[bi.category]}`} />
                              <span className="font-mono-num text-[#9aa3b2]">{bi.qty}×</span>
                              <span className="text-[#eceef2]">{bi.itemName}</span>
                              {bi.usedBonusSlot && (
                                <span className="font-mono-num text-[11px] text-[#7c8596]">+5</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right align-top whitespace-nowrap">
                      <span className={cashGradeClass(opt.netCashRequired, opt.isActiveTrip)}>
                        {opt.netCashRequired > 0 ? formatMoney(opt.netCashRequired) : '—'}
                      </span>
                    </td>
                    <td
                      className={`font-mono-num px-3 py-3 text-right align-top whitespace-nowrap ${
                        opt.outboundProfit > 0 ? 'text-[#4ade80]' : 'text-[#555d6e]'
                      }`}
                    >
                      {opt.outboundProfit > 0 ? `+${formatMoney(opt.outboundProfit)}` : '—'}
                    </td>
                    <td className="font-mono-num px-5 py-3 text-right align-top whitespace-nowrap">
                      <div className={opt.totalProfit > 0 ? 'font-medium text-[#4ade80]' : 'text-[#7c8596]'}>
                        {opt.totalProfit > 0 ? `+${formatMoney(opt.totalProfit)}` : formatMoney(opt.totalProfit)}
                      </div>
                      <div className="text-[11px] text-[#7c8596]">
                        {formatMoney(opt.profitPerHour)}/hr
                      </div>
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
