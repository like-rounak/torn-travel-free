import type {
  CountryCode,
  EvaluatedMarketItem,
  ItemCategory,
  OutboundBuySource,
  ResolvedPriceSource,
  StockDotColor,
  StockLiquidity,
} from '@torn-travel/core';

export const HONEST_DOT_HEX: Record<StockDotColor, string> = {
  green: '#4ade80',
  amber: '#fbbf24',
  red: '#f87171',
};

export const LIQUIDITY_BADGE: Record<StockLiquidity, { label: string; cls: string }> = {
  instant: { label: 'Instant', cls: 'border-[#1f3328] bg-[#101c16] text-[#86efac]' },
  fast: { label: 'Fast', cls: 'border-[#1e3148] bg-[#101824] text-[#93c5fd]' },
  moderate: { label: 'Moderate', cls: 'border-[#3d3320] bg-[#1a150b] text-[#fcd34d]' },
  illiquid: { label: 'Slow', cls: 'border-[#4a2020] bg-[#1a0f0f] text-[#fca5a5]' },
};

export const COUNTRY_RING_COLOR: Record<CountryCode, string> = {
  mex: 'border-[#008f5a]',
  cay: 'border-[#2563eb]',
  can: 'border-[#dc2626]',
  haw: 'border-[#ef4444]',
  uni: 'border-[#3b82f6]',
  arg: 'border-[#74acdf]',
  swi: 'border-[#da291c]',
  jap: 'border-[#e11d48]',
  chi: 'border-[#de2910]',
  uae: 'border-[#10b981]',
  sou: 'border-[#eab308]',
};

export const SRC_BADGE: Record<ResolvedPriceSource, { label: string; cls: string }> = {
  city_shop: { label: 'City', cls: 'text-[#4ade80]' },
  flightclub: { label: 'FC', cls: 'text-[#2dd4bf]' },
  trader_price: { label: 'TE', cls: 'text-[#f472b6]' },
  bazaar_average: { label: 'Bz', cls: 'text-[#38bdf8]' },
  market_price: { label: 'Mkt', cls: 'text-[#7c8596]' },
  lowest_price: { label: 'Low', cls: 'text-[#a78bfa]' },
  manual: { label: 'Man', cls: 'text-[#fbbf24]' },
};

export const SHORT_BUY_SRC: Record<Exclude<OutboundBuySource, 'best_bulk'>, { label: string; cls: string }> = {
  city_buy: { label: 'City', cls: 'text-[#4ade80]' },
  bazaar_average: { label: 'Bz', cls: 'text-[#38bdf8]' },
  market_price: { label: 'Mkt', cls: 'text-[#9aa3b2]' },
  lowest_price: { label: 'Low', cls: 'text-[#a78bfa]' },
};

export const CATEGORY_DOT: Record<ItemCategory, string> = {
  plushie: 'bg-[#c4b5fd]',
  flower: 'bg-[#6ee7b7]',
  drug: 'bg-[#7dd3fc]',
  contraband: 'bg-[#fcd34d]',
  other: 'bg-[#94a3b8]',
};

export const CATEGORY_TEXT: Record<ItemCategory, string> = {
  plushie: 'text-[#ddd6fe]',
  flower: 'text-[#d1fae5]',
  drug: 'text-[#e0f2fe]',
  contraband: 'text-[#fef3c7]',
  other: 'text-[#eceef2]',
};

export function cashGradeClass(cash: number, isCurrent: boolean): string {
  if (isCurrent && cash > 0) {
    return 'inline-block rounded bg-[#3b82f6]/12 px-2 py-0.5 text-[#93c5fd]';
  }
  if (cash >= 2_500_000) {
    return 'inline-block rounded bg-[#fbbf24]/12 px-2 py-0.5 text-[#fbbf24]';
  }
  if (cash >= 500_000) return 'text-[#eceef2]';
  if (cash > 0) return 'text-[#86efac]';
  return 'text-[#7c8596]';
}

export function stockColor(
  status: EvaluatedMarketItem['stockStatus'] | undefined,
  stock: number | null | undefined,
): string {
  if (stock === 0 || status === 'out_of_stock') return '#f87171';
  if ((stock !== null && stock !== undefined && stock <= 50) || status === 'low_stock') {
    return '#fbbf24';
  }
  return '#4ade80';
}
