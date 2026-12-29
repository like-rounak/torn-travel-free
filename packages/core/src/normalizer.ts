import { COUNTRY_MAP, classifyItemCategory } from './constants.js';
import type {
  CountryCode,
  NormalizedMarketPriceRow,
  NormalizedStockRow,
} from './types.js';

interface RawStockEntry {
  id?: number | string;
  name?: string;
  quantity?: number | string;
  cost?: number | string;
  price?: number | string;
  nextRestock?: string | null;
}

interface RawCountryStocks {
  update?: number;
  stocks?: RawStockEntry[];
}

export interface RawTravelResponse {
  stocks?: Record<string, RawCountryStocks>;
  timestamp?: number;
}

interface RawWeav3rItem {
  item_id?: number;
  item_name?: string;
  market_price?: number | null;
  bazaar_average?: number | null;
  lowest_price?: number | null;
  total_bazaars?: number | null;
}

export interface RawWeav3rResponse {
  items?: RawWeav3rItem[];
  generated_at?: number;
}

function toIsoFromUnix(seconds?: number): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
}

function toValidIso(value?: string | null): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

export function normalizeTravelSource(
  source: 'prombot' | 'yata',
  raw: RawTravelResponse | null | undefined,
): NormalizedStockRow[] {
  if (!raw || !raw.stocks || typeof raw.stocks !== 'object') return [];
  const rows: NormalizedStockRow[] = [];

  for (const [codeRaw, countryObj] of Object.entries(raw.stocks)) {
    const code = codeRaw.toLowerCase() as CountryCode;
    if (!COUNTRY_MAP.has(code)) continue;
    if (!countryObj || !Array.isArray(countryObj.stocks)) continue;

    const sourceUpdatedAt = toIsoFromUnix(countryObj.update ?? raw.timestamp);

    for (const item of countryObj.stocks) {
      if (!item || item.id === undefined || item.quantity === undefined) continue;
      const itemId = Number(item.id);
      const stock = Math.max(0, Math.floor(Number(item.quantity)));
      const cost = Math.max(0, Math.round(Number(item.cost ?? item.price ?? 0)));
      if (!Number.isFinite(itemId) || itemId <= 0 || !Number.isFinite(stock) || !Number.isFinite(cost)) {
        continue;
      }

      const category = classifyItemCategory(itemId);
      rows.push({
        country_code: code,
        item_id: itemId,
        item_name: String(item.name ?? '').trim() || `Item #${itemId}`,
        category,
        is_contraband: category === 'contraband',
        stock,
        cost,
        source,
        source_updated_at: sourceUpdatedAt,
        next_restock_at: toValidIso(item.nextRestock),
      });
    }
  }

  return rows;
}

/**
 * Merges Prombot + YATA into 1 canonical row per (country_code, item_id).
 * Picks the fresher source timestamp when both report the item, while preserving
 * Prombot's explicit `nextRestock` prediction whenever available.
 */
export function mergeStockSources(
  prombotRaw: RawTravelResponse | null | undefined,
  yataRaw: RawTravelResponse | null | undefined,
): NormalizedStockRow[] {
  const prombotRows = normalizeTravelSource('prombot', prombotRaw);
  const yataRows = normalizeTravelSource('yata', yataRaw);

  const merged = new Map<string, NormalizedStockRow>();

  for (const row of [...prombotRows, ...yataRows]) {
    const key = `${row.country_code}:${row.item_id}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...row });
      continue;
    }

    const existingTs = existing.source_updated_at ? Date.parse(existing.source_updated_at) : 0;
    const candidateTs = row.source_updated_at ? Date.parse(row.source_updated_at) : 0;
    const nextRestock = row.next_restock_at ?? existing.next_restock_at;
    const tsGapMs = Math.abs(candidateTs - existingTs);

    // Anti-flicker consensus: when Prombot and YATA report within 15s and disagree on 0 vs >0,
    // prefer the positive stock reading to suppress stale-zero phantom restock bounces.
    if (tsGapMs <= 15_000 && ((existing.stock === 0 && row.stock > 0) || (row.stock === 0 && existing.stock > 0))) {
      const pick = row.stock > 0 ? row : existing;
      const other = row.stock > 0 ? existing : row;
      merged.set(key, {
        ...pick,
        item_name: pick.item_name.startsWith('Item #') ? other.item_name : pick.item_name,
        cost: pick.cost > 0 ? pick.cost : other.cost,
        next_restock_at: nextRestock,
        source: 'merged',
      });
      continue;
    }

    if (candidateTs > existingTs) {
      merged.set(key, {
        ...row,
        item_name: row.item_name.startsWith('Item #') ? existing.item_name : row.item_name,
        cost: row.cost > 0 ? row.cost : existing.cost,
        next_restock_at: nextRestock,
        source: 'merged',
      });
    } else {
      merged.set(key, {
        ...existing,
        item_name: existing.item_name.startsWith('Item #') ? row.item_name : existing.item_name,
        cost: existing.cost > 0 ? existing.cost : row.cost,
        next_restock_at: nextRestock,
        source: 'merged',
      });
    }
  }

  return [...merged.values()].sort((a, b) =>
    a.country_code === b.country_code
      ? a.item_id - b.item_id
      : a.country_code.localeCompare(b.country_code),
  );
}

/** Stable 32-bit FNV-1a hex fingerprint for skipping redundant Supabase RPC writes. */
function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function computeStockFingerprint(rows: NormalizedStockRow[]): string {
  const parts = rows.map(
    (r) => `${r.country_code}:${r.item_id}:${r.stock}:${r.cost}:${r.next_restock_at ?? ''}`,
  );
  return fnv1aHex(parts.join('|'));
}

export function computeMarketFingerprint(rows: NormalizedMarketPriceRow[]): string {
  const sorted = [...rows].sort((a, b) => a.item_id - b.item_id);
  const parts = sorted.map(
    (r) => `${r.item_id}:${r.market_price ?? ''}:${r.bazaar_average ?? ''}:${r.lowest_price ?? ''}:${r.total_bazaars}`,
  );
  return fnv1aHex(parts.join('|'));
}

export function normalizeWeav3rPrices(
  raw: RawWeav3rResponse | null | undefined,
): NormalizedMarketPriceRow[] {
  if (!raw || !Array.isArray(raw.items)) return [];
  const rows: NormalizedMarketPriceRow[] = [];

  for (const item of raw.items) {
    const itemId = Number(item.item_id);
    if (!Number.isFinite(itemId) || itemId <= 0) continue;

    rows.push({
      item_id: itemId,
      item_name: String(item.item_name ?? '').trim() || `Item #${itemId}`,
      market_price:
        item.market_price !== null && item.market_price !== undefined && Number.isFinite(Number(item.market_price))
          ? Math.round(Number(item.market_price))
          : null,
      bazaar_average:
        item.bazaar_average !== null && item.bazaar_average !== undefined && Number.isFinite(Number(item.bazaar_average))
          ? Math.round(Number(item.bazaar_average))
          : null,
      lowest_price:
        item.lowest_price !== null && item.lowest_price !== undefined && Number.isFinite(Number(item.lowest_price))
          ? Math.round(Number(item.lowest_price))
          : null,
      total_bazaars: Math.max(0, Math.floor(Number(item.total_bazaars ?? 0))),
    });
  }

  return rows;
}
