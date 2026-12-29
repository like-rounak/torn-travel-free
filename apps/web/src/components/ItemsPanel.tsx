'use client';

import dynamic from 'next/dynamic';
import { memo, useMemo, useState } from 'react';
import { EyeOff, Search } from 'lucide-react';
import {
  tornItemImageUrl,
  type EvaluatedMarketItem,
  type PriceOverride,
  type PriceSource,
  type TravelMarketItem,
} from '@torn-travel/core';
import { formatFlightHHMM, formatMoney } from '@/lib/format';
import { trackEvent } from '@/lib/telemetry';
import { SRC_BADGE } from '@/lib/ui-tokens';
import { CountryFlag } from './CountryFlag';

const EditPricesModal = dynamic(
  () => import('./EditPricesModal').then((m) => m.EditPricesModal),
  { ssr: false },
);

interface ItemsPanelProps {
  items: TravelMarketItem[];
  evaluated: EvaluatedMarketItem[];
  priceSource: PriceSource;
  applyMarketTax: boolean;
  priceOverrides: Record<number, PriceOverride>;
  onPriceSourceChange: (src: PriceSource) => void;
  onSaveOverrides: (next: Record<number, PriceOverride>) => void;
  onBlacklist: (itemId: number) => void;
}

export const ItemsPanel = memo(function ItemsPanel({
  items,
  evaluated,
  priceSource,
  applyMarketTax,
  priceOverrides,
  onPriceSourceChange,
  onSaveOverrides,
  onBlacklist,
}: ItemsPanelProps) {
  const [query, setQuery] = useState('');
  const [showEditPrices, setShowEditPrices] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return evaluated.filter((e) => {
      if (!e.isEnabled) return false;
      if (!q) return true;
      return (
        e.item.item_name.toLowerCase().includes(q) ||
        e.item.country_name.toLowerCase().includes(q)
      );
    });
  }, [evaluated, query]);

  const visible = showAll ? filtered : filtered.slice(0, 40);

  return (
    <section className="flex flex-col rounded-lg border border-[#20242c] bg-[#111317] p-4 text-[13px]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-[#eceef2]">Ranked items</h2>
        <button
          type="button"
          onClick={() => {
            trackEvent('edit_prices_open');
            setShowEditPrices(true);
          }}
          className="rounded px-2 py-1 text-[12px] text-[#9aa3b2] transition hover:bg-[#16191f] hover:text-[#eceef2]"
        >
          Edit prices
        </button>
      </div>

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#677080]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search item or country"
          aria-label="Search ranked items"
          className="w-full rounded border border-[#20242c] bg-[#16191f] py-2 pr-3 pl-8 text-[13px] text-[#eceef2] placeholder:text-[#4c5463] focus:border-[#3d4452] focus:outline-none"
        />
      </div>

      <div className="max-h-[560px] divide-y divide-[#1a1d24] overflow-y-auto pr-1">
        {visible.length === 0 ? (
          <div className="py-10 text-center text-[#677080]">No matching items.</div>
        ) : (
          visible.map((e) => {
            const dimmed = !e.fitsInWindow || e.unitProfit <= 0 || e.maxAffordableQty <= 0;
            const stockTone =
              e.item.stock === 0
                ? 'text-[#f87171]'
                : e.item.stock <= 50
                  ? 'text-[#fbbf24]'
                  : 'text-[#9aa3b2]';

            return (
              <div
                key={e.key}
                className={`group flex items-center justify-between gap-2.5 py-2.5 ${
                  dimmed ? 'opacity-40' : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#20242c] bg-[#16191f]">
                    <img
                      src={tornItemImageUrl(e.item.item_id)}
                      alt=""
                      width={28}
                      height={28}
                      className="h-7 w-7 object-contain"
                      loading="lazy"
                      decoding="async"
                      onError={(ev) => {
                        (ev.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium text-[#eceef2]">
                        {e.item.item_name}
                      </span>
                      <button
                        type="button"
                        onClick={() => onBlacklist(e.item.item_id)}
                        title="Exclude item"
                        aria-label={`Exclude ${e.item.item_name}`}
                        className="text-[#677080] opacity-70 transition hover:text-[#f87171] sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="font-mono-num flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#7c8596]">
                      <span>
                        {formatMoney(e.buyCost)} → {formatMoney(e.effectiveSellPrice)}
                      </span>
                      <span>
                        {e.roiPercent >= 0 ? '+' : ''}
                        {e.roiPercent.toFixed(0)}%
                      </span>
                      <span className={stockTone}>
                        {e.item.stock.toLocaleString('en-US')} left
                      </span>
                      {e.resolvedSellSource && (
                        <span className={`font-sans text-[10px] font-medium ${SRC_BADGE[e.resolvedSellSource].cls}`}>
                          {SRC_BADGE[e.resolvedSellSource].label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div
                    className={`font-mono-num text-[13px] font-medium ${
                      e.profitPerHour > 0 ? 'text-[#4ade80]' : 'text-[#677080]'
                    }`}
                  >
                    {formatMoney(e.profitPerHour)}/h
                  </div>
                  <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[11px] text-[#7c8596]">
                    <span className="font-mono-num">{formatFlightHHMM(e.oneWayMinutes)}</span>
                    <CountryFlag code={e.item.country_code} size="sm" />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {filtered.length > visible.length && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-3 border-t border-[#1c2027] pt-2.5 text-[12px] text-[#7c8596] hover:text-[#eceef2]"
        >
          Show all {filtered.length}
        </button>
      )}

      {showEditPrices && (
        <EditPricesModal
          items={items}
          priceSource={priceSource}
          applyMarketTax={applyMarketTax}
          overrides={priceOverrides}
          onPriceSourceChange={onPriceSourceChange}
          onSaveOverrides={onSaveOverrides}
          onClose={() => setShowEditPrices(false)}
        />
      )}
    </section>
  );
});
