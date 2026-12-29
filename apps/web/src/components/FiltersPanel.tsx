'use client';

import { memo, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  COUNTRIES,
  tornItemImageUrl,
  type CountryCode,
  type ForeignSellCatalogItem,
  type ItemCategory,
  type PlannerSettings,
  type TravelMarketItem,
} from '@torn-travel/core';
import { CountryFlag } from './CountryFlag';

interface FiltersPanelProps {
  items: TravelMarketItem[];
  foreignCatalog?: ForeignSellCatalogItem[];
  settings: PlannerSettings;
  onChange: (patch: Partial<PlannerSettings>) => void;
}

export const FiltersPanel = memo(function FiltersPanel({
  items,
  foreignCatalog = [],
  settings,
  onChange,
}: FiltersPanelProps) {
  const [expandedCat, setExpandedCat] = useState<ItemCategory | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const itemsByCategory = useMemo(() => {
    const grouped: Record<ItemCategory, Array<{ id: number; name: string }>> = {
      plushie: [],
      flower: [],
      drug: [],
      contraband: [],
      other: [],
    };
    const seen = new Set<number>();
    for (const item of items) {
      if (seen.has(item.item_id)) continue;
      seen.add(item.item_id);
      grouped[item.category].push({ id: item.item_id, name: item.item_name });
    }
    for (const cat of CATEGORY_ORDER) grouped[cat].sort((a, b) => a.name.localeCompare(b.name));
    return grouped;
  }, [items]);

  const itemNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of items) map.set(item.item_id, item.item_name);
    for (const fc of foreignCatalog) {
      if (!map.has(fc.item_id)) map.set(fc.item_id, fc.item_name);
    }
    return map;
  }, [items, foreignCatalog]);

  const outboundBlacklist = settings.blacklistedOutboundItemIds ?? [];
  const totalBlacklisted = settings.blacklistedItemIds.length + outboundBlacklist.length;

  const disabledSet = useMemo(() => new Set(settings.disabledItemIds), [settings.disabledItemIds]);
  const enabledCountriesSet = useMemo(
    () => new Set<CountryCode>(settings.enabledCountries),
    [settings.enabledCountries],
  );

  const toggleCategory = (cat: ItemCategory) => {
    onChange({
      enabledCategories: {
        ...settings.enabledCategories,
        [cat]: !settings.enabledCategories[cat],
      },
    });
  };

  const toggleSingleItem = (itemId: number) => {
    const next = new Set(settings.disabledItemIds);
    if (next.has(itemId)) next.delete(itemId);
    else next.add(itemId);
    onChange({ disabledItemIds: [...next] });
  };

  const toggleTier = (tier: 1 | 2 | 3) => {
    const codes = COUNTRIES.filter((c) => c.tier === tier).map((c) => c.code);
    const allOn = codes.every((c) => enabledCountriesSet.has(c));
    const next = new Set(enabledCountriesSet);
    for (const c of codes) {
      if (allOn) next.delete(c);
      else next.add(c);
    }
    onChange({ enabledCountries: [...next] });
  };

  const toggleCountry = (code: CountryCode) => {
    const next = new Set(enabledCountriesSet);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    onChange({ enabledCountries: [...next] });
  };

  return (
    <section className="rounded-lg border border-[#20242c] bg-[#111317] p-4 text-[13px]">
      <button
        type="button"
        onClick={() => setMobileOpen((v) => !v)}
        aria-expanded={mobileOpen}
        className="flex w-full items-center justify-between text-left lg:pointer-events-none lg:mb-4"
      >
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold text-[#eceef2]">Filters</h2>
          <span className="font-mono-num text-[11px] text-[#7c8596] lg:hidden">
            {settings.enabledCountries.length}/{COUNTRIES.length} countries
            {totalBlacklisted > 0 ? ` · ${totalBlacklisted} excl` : ''}
          </span>
        </div>
        <span className="text-[#7c8596] lg:hidden">
          {mobileOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      <div className={`${mobileOpen ? 'mt-4 block' : 'hidden'} lg:mt-0 lg:block`}>
        <div>
          <div className="mb-2.5 text-[12px] text-[#7c8596]">Destinations</div>
          <div className="space-y-2.5">
            {([1, 2, 3] as const).map((tier) => {
              const group = COUNTRIES.filter((c) => c.tier === tier);
              const onCount = group.filter((c) => enabledCountriesSet.has(c.code)).length;
              const allOn = onCount === group.length;
              const someOn = onCount > 0 && !allOn;
              const label = tier === 1 ? 'Short' : tier === 2 ? 'Mid' : 'Long';
              return (
                <div key={tier} className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => toggleTier(tier)}
                    aria-pressed={allOn}
                    title={`Toggle all ${label} destinations (${onCount}/${group.length} selected)`}
                    className={`mt-0.5 flex w-[62px] shrink-0 items-center justify-between gap-1 rounded border px-2 py-1.5 text-[11px] font-medium transition ${
                      allOn
                        ? 'border-[#3b82f6]/50 bg-[#3b82f6]/12 text-[#93c5fd] hover:border-[#3b82f6]'
                        : someOn
                          ? 'border-[#2d323d] bg-[#16191f] text-[#eceef2] hover:border-[#3d4452]'
                          : 'border-[#20242c] bg-[#0e1014] text-[#677080] hover:border-[#3d4452] hover:text-[#9aa3b2]'
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        allOn ? 'bg-[#3b82f6]' : someOn ? 'bg-[#fbbf24]' : 'bg-[#384050]'
                      }`}
                    />
                  </button>
                  <div className="flex flex-wrap gap-1.5">
                    {group.map((c) => {
                      const active = enabledCountriesSet.has(c.code);
                      return (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => toggleCountry(c.code)}
                          title={`${c.name} · ${c.flightMinutes[settings.travelMethod]}m one-way`}
                          className={`flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-[12px] transition ${
                            active
                              ? 'border-[#2d323d] bg-[#16191f] text-[#eceef2] hover:border-[#3d4452]'
                              : 'border-[#1a1d24] bg-transparent text-[#4c5463] opacity-45 hover:opacity-80'
                          }`}
                        >
                          <CountryFlag code={c.code} size="sm" />
                          <span>{c.shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 border-t border-[#1c2027] pt-4">
          <div className="mb-2.5 text-[12px] text-[#7c8596]">Item categories</div>
          <div className="divide-y divide-[#1a1d24] rounded border border-[#20242c]">
            {CATEGORY_ORDER.map((cat) => {
              const list = itemsByCategory[cat];
              const activeCount = settings.enabledCategories[cat]
                ? list.filter((i) => !disabledSet.has(i.id)).length
                : 0;
              const isExpanded = expandedCat === cat;
              return (
                <div key={cat}>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <label className="flex cursor-pointer items-center gap-2.5 text-[#eceef2]">
                      <input
                        type="checkbox"
                        checked={settings.enabledCategories[cat]}
                        onChange={() => toggleCategory(cat)}
                        className="h-4 w-4 accent-[#3b82f6]"
                      />
                      <span>{CATEGORY_LABELS[cat]}</span>
                      {cat === 'contraband' && (
                        <span className="text-[11px] text-[#677080]">(rare stock)</span>
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={() => setExpandedCat(isExpanded ? null : cat)}
                      aria-expanded={isExpanded}
                      className="font-mono-num flex items-center gap-1.5 text-[12px] text-[#7c8596] hover:text-[#eceef2]"
                    >
                      <span>
                        {activeCount}/{list.length}
                      </span>
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>

                  {isExpanded && list.length > 0 && (
                    <div className="max-h-52 overflow-y-auto border-t border-[#1c2027] bg-[#0e1014] px-3 py-2.5">
                      <div className="mb-2 flex justify-end gap-3 text-[11px] text-[#7c8596]">
                        <button
                          type="button"
                          onClick={() => {
                            const catIds = new Set(list.map((i) => i.id));
                            onChange({ disabledItemIds: settings.disabledItemIds.filter((id) => !catIds.has(id)) });
                          }}
                          className="hover:text-[#eceef2]"
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = new Set(settings.disabledItemIds);
                            for (const i of list) next.add(i.id);
                            onChange({ disabledItemIds: [...next] });
                          }}
                          className="hover:text-[#eceef2]"
                        >
                          Deselect all
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {list.map((entry) => (
                          <label
                            key={entry.id}
                            className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[12px] text-[#9aa3b2] hover:text-[#eceef2]"
                          >
                            <input
                              type="checkbox"
                              checked={!disabledSet.has(entry.id)}
                              onChange={() => toggleSingleItem(entry.id)}
                              className="shrink-0 accent-[#3b82f6]"
                            />
                            <img
                              src={tornItemImageUrl(entry.id)}
                              alt=""
                              width={18}
                              height={18}
                              loading="lazy"
                              decoding="async"
                              className="h-[18px] w-[18px] shrink-0 object-contain"
                              onError={(ev) => {
                                (ev.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                            <span className="truncate">{entry.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 border-t border-[#1c2027] pt-4">
          <div className="mb-2 flex items-center justify-between text-[12px] text-[#7c8596]">
            <span>Blacklisted</span>
            <span className="font-mono-num">{totalBlacklisted}</span>
          </div>
          {totalBlacklisted === 0 ? (
            <p className="text-[12px] text-[#555d6e]">Use the eye icon on any inbound or outbound item to exclude it.</p>
          ) : (
            <div className="space-y-2.5">
              {settings.blacklistedItemIds.length > 0 && (
                <div>
                  <div className="mb-1 text-[11px] text-[#677080]">Inbound</div>
                  <div className="flex flex-wrap gap-1.5">
                    {settings.blacklistedItemIds.map((id) => (
                      <button
                        key={`in-${id}`}
                        type="button"
                        onClick={() =>
                          onChange({
                            blacklistedItemIds: settings.blacklistedItemIds.filter((x) => x !== id),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-[#282d38] bg-[#16191f] px-2 py-1 text-[12px] text-[#9aa3b2] hover:text-[#eceef2]"
                      >
                        <img
                          src={tornItemImageUrl(id)}
                          alt=""
                          width={16}
                          height={16}
                          loading="lazy"
                          decoding="async"
                          className="h-4 w-4 shrink-0 object-contain"
                          onError={(ev) => {
                            (ev.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                        <span>{itemNameMap.get(id) ?? `#${id}`}</span>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {outboundBlacklist.length > 0 && (
                <div>
                  <div className="mb-1 text-[11px] text-[#fbbf24]/80">Outbound</div>
                  <div className="flex flex-wrap gap-1.5">
                    {outboundBlacklist.map((id) => (
                      <button
                        key={`out-${id}`}
                        type="button"
                        onClick={() =>
                          onChange({
                            blacklistedOutboundItemIds: outboundBlacklist.filter((x) => x !== id),
                          })
                        }
                        aria-label={`Remove outbound blacklist ${itemNameMap.get(id) ?? `#${id}`}`}
                        className="inline-flex items-center gap-1 rounded border border-[#4a3a18] bg-[#1b160c] px-2 py-1 text-[12px] text-[#fcd34d] hover:text-[#fef3c7]"
                      >
                        <img
                          src={tornItemImageUrl(id)}
                          alt=""
                          width={16}
                          height={16}
                          loading="lazy"
                          decoding="async"
                          className="h-4 w-4 shrink-0 object-contain"
                          onError={(ev) => {
                            (ev.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                        <span>{itemNameMap.get(id) ?? `#${id}`}</span>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
