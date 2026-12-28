'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronUp, RotateCcw, Search, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  resolveEffectiveSellPrice,
  tornItemImageUrl,
  type ItemCategory,
  type PriceOverride,
  type PriceSource,
  type ResolvedPriceSource,
  type TravelMarketItem,
} from '@torn-travel/core';
import { formatMoney } from '@/lib/format';

interface EditPricesModalProps {
  items: TravelMarketItem[];
  priceSource: PriceSource;
  applyMarketTax: boolean;
  overrides: Record<number, PriceOverride>;
  onPriceSourceChange: (src: PriceSource) => void;
  onSaveOverrides: (next: Record<number, PriceOverride>) => void;
  onClose: () => void;
}

const SOURCE_LABELS: Record<PriceSource, string> = {
  auto: 'Auto (best assured)',
  city_shop: 'City shop',
  flightclub: 'Flight Club',
  trader_price: 'Traders (avg)',
  bazaar_average: 'Bazaar avg',
  market_price: 'Market',
  lowest_price: 'Lowest',
};

const RESOLVED_SHORT: Record<ResolvedPriceSource, string> = {
  city_shop: 'City',
  flightclub: 'FC',
  trader_price: 'TE',
  bazaar_average: 'Bazaar',
  market_price: 'Market',
  lowest_price: 'Lowest',
  manual: 'Manual',
};

const RESOLVED_COLORS: Record<ResolvedPriceSource, string> = {
  city_shop: 'bg-[#4ade80]',
  flightclub: 'bg-[#2dd4bf]',
  trader_price: 'bg-[#f472b6]',
  bazaar_average: 'bg-[#38bdf8]',
  market_price: 'bg-[#3b82f6]',
  lowest_price: 'bg-[#a78bfa]',
  manual: 'bg-[#fbbf24]',
};

const ALL_SOURCES: PriceSource[] = [
  'auto',
  'city_shop',
  'flightclub',
  'trader_price',
  'bazaar_average',
  'market_price',
  'lowest_price',
];

function renderSortIcon(active: boolean, dir: 'asc' | 'desc') {
  if (!active) return <ArrowUpDown className="inline h-3 w-3 opacity-40" />;
  return dir === 'asc' ? <ArrowUp className="inline h-3 w-3 text-[#eceef2]" /> : <ArrowDown className="inline h-3 w-3 text-[#eceef2]" />;
}

export function EditPricesModal({
  items,
  priceSource,
  applyMarketTax,
  overrides,
  onPriceSourceChange,
  onSaveOverrides,
  onClose,
}: EditPricesModalProps) {
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<ItemCategory | 'all' | 'custom'>('all');
  const [showAbout, setShowAbout] = useState(false);
  const [sortCol, setSortCol] = useState<'name' | 'buy' | 'sell' | 'profit'>('profit');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [draft, setDraft] = useState<Record<number, PriceOverride>>({ ...overrides });

  const toggleSort = (col: 'name' | 'buy' | 'sell' | 'profit') => {
    if (sortCol === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortCol(col);
      setSortDir(col === 'name' ? 'asc' : 'desc');
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const uniqueItems = useMemo(() => {
    const map = new Map<number, TravelMarketItem>();
    for (const item of items) {
      const existing = map.get(item.item_id);
      if (!existing || item.cost < existing.cost) map.set(item.item_id, item);
    }
    return [...map.values()].sort((a, b) => a.item_name.localeCompare(b.item_name));
  }, [items]);

  const counts = useMemo(() => {
    const map: Record<ResolvedPriceSource, number> = {
      city_shop: 0,
      flightclub: 0,
      trader_price: 0,
      bazaar_average: 0,
      market_price: 0,
      lowest_price: 0,
      manual: 0,
    };
    for (const item of uniqueItems) {
      const ov = draft[item.item_id];
      if (ov?.sellPrice !== undefined) {
        map.manual += 1;
      } else {
        const res = resolveEffectiveSellPrice(item, ov?.sellSource ?? priceSource, applyMarketTax);
        map[res.resolvedSource] += 1;
      }
    }
    return { total: uniqueItems.length, map };
  }, [uniqueItems, draft, priceSource, applyMarketTax]);

  const traderDataAvailable = useMemo(
    () => uniqueItems.some((i) => typeof i.trader_price === 'number' && i.trader_price > 0),
    [uniqueItems],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = uniqueItems.filter((item) => {
      if (catFilter === 'custom') {
        const ov = draft[item.item_id];
        if (!ov || (ov.cost === undefined && ov.sellPrice === undefined && ov.sellSource === undefined)) {
          return false;
        }
      } else if (catFilter !== 'all' && item.category !== catFilter) {
        return false;
      }
      if (!q) return true;
      return item.item_name.toLowerCase().includes(q) || String(item.item_id).includes(q);
    });
    const metrics = (it: TravelMarketItem) => {
      const ov = draft[it.item_id];
      const buy = ov?.cost ?? it.cost;
      const sell =
        ov?.sellPrice !== undefined
          ? ov.sellPrice
          : resolveEffectiveSellPrice(it, ov?.sellSource ?? priceSource, applyMarketTax).effectivePrice;
      return { buy, sell, profit: sell - buy };
    };
    list.sort((a, b) => {
      if (sortCol === 'name') {
        return sortDir === 'asc'
          ? a.item_name.localeCompare(b.item_name)
          : b.item_name.localeCompare(a.item_name);
      }
      const ma = metrics(a);
      const mb = metrics(b);
      const diff = ma[sortCol] - mb[sortCol];
      return sortDir === 'asc' ? diff : -diff;
    });
    return list;
  }, [uniqueItems, query, catFilter, draft, priceSource, applyMarketTax, sortCol, sortDir]);

  const updateOverride = (itemId: number, patch: Partial<PriceOverride>) => {
    setDraft((prev) => {
      const next = { ...prev };
      const merged: PriceOverride = { ...(next[itemId] ?? {}), ...patch };
      if (merged.cost === undefined) delete merged.cost;
      if (merged.sellPrice === undefined) delete merged.sellPrice;
      if (merged.sellSource === undefined) delete merged.sellSource;
      if (Object.keys(merged).length === 0) delete next[itemId];
      else next[itemId] = merged;
      return next;
    });
  };

  const applyBulkSource = (target: PriceSource | 'default') => {
    setDraft((prev) => {
      const next = { ...prev };
      for (const item of filtered) {
        const existing = { ...(next[item.item_id] ?? {}) };
        if (target === 'default') delete existing.sellSource;
        else {
          existing.sellSource = target;
          delete existing.sellPrice;
        }
        if (existing.cost === undefined && existing.sellPrice === undefined && existing.sellSource === undefined) {
          delete next[item.item_id];
        } else {
          next[item.item_id] = existing;
        }
      }
      return next;
    });
  };

  const overrideCount = Object.keys(draft).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col rounded-lg border border-[#282d38] bg-[#111317] p-5 text-[13px]">
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-[16px] font-semibold text-[#eceef2]">Prices &amp; overrides</h3>
            <p className="mt-0.5 text-[12px] text-[#7c8596]">
              <strong className="font-medium text-[#9aa3b2]">Auto</strong> prioritizes assured 0%-tax{' '}
              <span className="text-[#4ade80]">City shop</span> and{' '}
              <span className="text-[#2dd4bf]">Flight Club</span> payouts whenever they match or beat alternatives.
              {applyMarketTax ? ' The −5% tax applies to Market only.' : ''}
            </p>
          </div>
          <button onClick={onClose} className="rounded p-1 text-[#7c8596] hover:text-[#eceef2]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Collapsible About Price Sources */}
        <div className="mb-3 rounded border border-[#20242c] bg-[#0e1014]">
          <button
            type="button"
            onClick={() => setShowAbout((v) => !v)}
            className="flex w-full items-center justify-between px-3.5 py-2 text-[12px] font-medium text-[#9aa3b2] hover:text-[#eceef2]"
          >
            <span>About price sources &amp; refresh intervals</span>
            {showAbout ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showAbout && (
            <div className="grid grid-cols-1 gap-2 border-t border-[#1c2027] px-3.5 py-2.5 text-[12px] text-[#7c8596] sm:grid-cols-2 lg:grid-cols-3">
              <div><span className="font-medium text-[#4ade80]">City shop</span> — Torn API v2 sell-back prices (cached daily, 0% tax).</div>
              <div><span className="font-medium text-[#2dd4bf]">Flight Club</span> — tornflight.club live payout (cached 30m, 0% tax).</div>
              <div>
                <span className="font-medium text-[#f472b6]">Traders (avg)</span> — Torn Exchange top active traders (cached 30m, 0% tax
                {!traderDataAvailable ? ' · add Worker key' : ''}).
              </div>
              <div><span className="font-medium text-[#38bdf8]">Bazaar avg</span> — weav3r.dev average bazaar price (cached 10m, 0% tax).</div>
              <div><span className="font-medium text-[#3b82f6]">Market</span> — weav3r.dev Torn market value (cached 10m, −5% tax).</div>
              <div><span className="font-medium text-[#fbbf24]">Manual</span> — custom net sell override (skips −5% tax).</div>
            </div>
          )}
        </div>

        {/* Summary Distribution Bar + Global Default */}
        <div className="mb-3 rounded border border-[#20242c] bg-[#0e1014] px-3.5 py-2.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#9aa3b2]">
              {(['city_shop', 'flightclub', 'trader_price', 'bazaar_average', 'market_price', 'lowest_price', 'manual'] as ResolvedPriceSource[]).map(
                (src) =>
                  counts.map[src] > 0 && (
                    <span key={src} className="font-mono-num">
                      <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${RESOLVED_COLORS[src]}`} />
                      {RESOLVED_SHORT[src]} {counts.map[src]}
                    </span>
                  ),
              )}
            </div>
            <label className="flex items-center gap-2 text-[12px]">
              <span className="text-[#7c8596]">Global default</span>
              <select
                value={priceSource}
                onChange={(e) => onPriceSourceChange(e.target.value as PriceSource)}
                className="rounded border border-[#282d38] bg-[#16191f] px-2.5 py-1 text-[12px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
              >
                {ALL_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {SOURCE_LABELS[src]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#1a1d24]">
            {(['city_shop', 'flightclub', 'trader_price', 'bazaar_average', 'market_price', 'lowest_price', 'manual'] as ResolvedPriceSource[]).map(
              (src) =>
                counts.map[src] > 0 && (
                  <div
                    key={src}
                    className={RESOLVED_COLORS[src]}
                    style={{ width: `${(counts.map[src] / Math.max(1, counts.total)) * 100}%` }}
                  />
                ),
            )}
          </div>
        </div>

        {/* Search + Bulk Action */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#7c8596]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item name or ID"
              className="w-full rounded border border-[#20242c] bg-[#16191f] py-1.5 pr-3 pl-8 text-[13px] text-[#eceef2] placeholder:text-[#555d6e] focus:border-[#3d4452] focus:outline-none"
            />
          </div>
          <select
            aria-label="Bulk set source for visible items"
            defaultValue=""
            onChange={(e) => {
              const v = e.target.value;
              if (v) applyBulkSource(v as PriceSource | 'default');
              e.target.value = '';
            }}
            className="rounded border border-[#20242c] bg-[#16191f] px-2.5 py-1.5 text-[12px] text-[#9aa3b2] focus:border-[#3d4452] focus:outline-none"
          >
            <option value="">Set visible ({filtered.length})…</option>
            <option value="default">Use global default</option>
            {ALL_SOURCES.map((src) => (
              <option key={src} value={src}>
                All → {SOURCE_LABELS[src]}
              </option>
            ))}
          </select>
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5 text-[12px]">
          {(
            [
              ['all', `All (${uniqueItems.length})`],
              ...CATEGORY_ORDER.map((c) => [c, CATEGORY_LABELS[c]]),
              ['custom', `Modified (${overrideCount})`],
            ] as Array<[ItemCategory | 'all' | 'custom', string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setCatFilter(val)}
              className={`rounded border px-2.5 py-1 transition ${
                catFilter === val
                  ? 'border-[#eceef2] bg-[#eceef2] font-medium text-[#0b0c0e]'
                  : 'border-[#20242c] bg-[#16191f] text-[#9aa3b2] hover:text-[#eceef2]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Table */}
        <div className="flex-1 overflow-y-auto rounded border border-[#20242c]">
          <table className="w-full min-w-[700px] text-left text-[12px]">
            <thead className="sticky top-0 z-10 bg-[#16191f] text-[11px] text-[#7c8596]">
              <tr>
                <th className="px-3 py-2 font-normal">
                  <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                    <span>Item</span>
                    {renderSortIcon(sortCol === 'name', sortDir)}
                  </button>
                </th>
                <th className="px-2 py-2 font-normal">Source</th>
                <th className="px-2 py-2 font-normal">Active</th>
                <th className="px-2 py-2 text-right font-normal">
                  <button type="button" onClick={() => toggleSort('buy')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                    <span>Buy</span>
                    {renderSortIcon(sortCol === 'buy', sortDir)}
                  </button>
                </th>
                <th className="px-2 py-2 text-right font-normal">
                  <button type="button" onClick={() => toggleSort('sell')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                    <span>Sell</span>
                    {renderSortIcon(sortCol === 'sell', sortDir)}
                  </button>
                </th>
                <th className="px-2 py-2 text-right font-normal">
                  <button type="button" onClick={() => toggleSort('profit')} className="inline-flex items-center gap-1 hover:text-[#eceef2]">
                    <span>Profit / unit</span>
                    {renderSortIcon(sortCol === 'profit', sortDir)}
                  </button>
                </th>
                <th className="w-8 px-2 py-2 font-normal" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1a1d24]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-[#7c8596]">
                    No items match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const ov = draft[item.item_id];
                  const hasOverride = Boolean(ov);
                  const hasManualSell = ov?.sellPrice !== undefined;
                  const resolved = hasManualSell
                    ? {
                        rawPrice: ov!.sellPrice!,
                        effectivePrice: ov!.sellPrice!,
                        resolvedSource: 'manual' as ResolvedPriceSource,
                      }
                    : resolveEffectiveSellPrice(item, ov?.sellSource ?? priceSource, applyMarketTax);
                  const effectiveBuy = ov?.cost ?? item.cost;
                  const unitProfit = resolved.effectivePrice - effectiveBuy;

                  return (
                    <tr
                      key={item.item_id}
                      className={`hover:bg-[#16191f]/65 ${hasOverride ? 'bg-[#fbbf24]/[0.03]' : ''}`}
                    >
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <img
                            src={tornItemImageUrl(item.item_id)}
                            alt=""
                            className="h-5 w-5 shrink-0 object-contain"
                            loading="lazy"
                            onError={(ev) => {
                              (ev.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                          <span className="truncate font-medium text-[#eceef2]">{item.item_name}</span>
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={hasManualSell ? 'manual' : ov?.sellSource ?? 'default'}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v === 'default') updateOverride(item.item_id, { sellSource: undefined, sellPrice: undefined });
                            else if (v === 'manual') updateOverride(item.item_id, { sellPrice: resolved.rawPrice || 0 });
                            else updateOverride(item.item_id, { sellSource: v as PriceSource, sellPrice: undefined });
                          }}
                          className="rounded border border-[#20242c] bg-[#16191f] px-1.5 py-1 text-[11px] text-[#eceef2] focus:border-[#3d4452] focus:outline-none"
                        >
                          <option value="default">Default</option>
                          {ALL_SOURCES.map((src) => (
                            <option key={src} value={src}>
                              {SOURCE_LABELS[src]}
                            </option>
                          ))}
                          <option value="manual">Manual</option>
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <span
                          title={resolved.resolvedSource === 'city_shop' ? item.city_shop_name ?? 'City Shop' : undefined}
                          className="inline-flex items-center gap-1.5 rounded bg-[#16191f] px-1.5 py-0.5 text-[11px] text-[#9aa3b2]"
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${RESOLVED_COLORS[resolved.resolvedSource]}`} />
                          {RESOLVED_SHORT[resolved.resolvedSource]}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          placeholder={String(item.cost)}
                          value={ov?.cost ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!raw.trim()) updateOverride(item.item_id, { cost: undefined });
                            else {
                              const n = Math.round(Number(raw));
                              if (Number.isFinite(n) && n >= 0) updateOverride(item.item_id, { cost: n });
                            }
                          }}
                          className="font-mono-num w-24 rounded border border-[#20242c] bg-[#16191f] px-2 py-1 text-right text-[#eceef2] placeholder:text-[#555d6e] focus:border-[#3d4452] focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          placeholder={resolved.rawPrice ? String(resolved.rawPrice) : '—'}
                          value={ov?.sellPrice ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!raw.trim()) updateOverride(item.item_id, { sellPrice: undefined });
                            else {
                              const n = Math.round(Number(raw));
                              if (Number.isFinite(n) && n >= 0) updateOverride(item.item_id, { sellPrice: n });
                            }
                          }}
                          className={`font-mono-num w-24 rounded border px-2 py-1 text-right focus:outline-none ${
                            hasManualSell
                              ? 'border-[#fbbf24]/50 bg-[#1a1710] text-[#fbbf24]'
                              : 'border-[#20242c] bg-[#16191f] text-[#eceef2] placeholder:text-[#555d6e] focus:border-[#3d4452]'
                          }`}
                        />
                        {item.bazaar_average && item.bazaar_average > 0 && (
                          <div className="font-mono-num mt-0.5 text-[10px] text-[#38bdf8]/85" title="Bazaar average">
                            ({formatMoney(item.bazaar_average)})
                          </div>
                        )}
                      </td>
                      <td
                        className={`font-mono-num px-2 py-2 text-right ${
                          unitProfit > 0 ? 'text-[#4ade80]' : unitProfit < 0 ? 'text-[#f87171]' : 'text-[#677080]'
                        }`}
                      >
                        {unitProfit > 0 ? `+${formatMoney(unitProfit)}` : formatMoney(unitProfit)}
                        {applyMarketTax && resolved.resolvedSource === 'market_price' && (
                          <span className="ml-0.5 text-[#fbbf24]" title="5% Market tax applied">
                            *
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-center">
                        {hasOverride && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => {
                                const next = { ...prev };
                                delete next[item.item_id];
                                return next;
                              })
                            }
                            title="Reset item"
                            className="text-[#7c8596] hover:text-[#eceef2]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[12px]">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setDraft({})}
              disabled={overrideCount === 0}
              className="flex items-center gap-1.5 text-[#9aa3b2] hover:text-[#eceef2] disabled:opacity-35"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset all ({overrideCount})
            </button>
            <span className="text-[11px] text-[#677080]">Saved locally in this browser.</span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-[#9aa3b2] hover:text-[#eceef2]">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveOverrides(draft);
                onClose();
              }}
              className="rounded bg-[#eceef2] px-4 py-1.5 font-medium text-[#0b0c0e] hover:bg-white"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
