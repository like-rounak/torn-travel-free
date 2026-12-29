import {
  EXTERNAL_APIS,
  parseTornProfileStatus,
  type CityShopLiveStock,
  type MarketListing,
  type TornKeyTier,
  type UserTravelStatus,
} from '@torn-travel/core';

interface KeyInfoResponse {
  access_level?: number;
  access_type?: string;
  error?: { code?: number; error?: string };
}

interface TravelInventoryV2Response {
  travelinventory?: {
    capacity?: { base?: number; special?: number };
    inventory?: Array<{ id?: number; item?: unknown }>;
  };
  error?: { code?: number; error?: string };
}

interface OrganizedCrimeV2Response {
  organizedCrime?: {
    ready_at?: number | null;
    status?: string;
  } | null;
  error?: { code?: number; error?: string };
}

interface RankedWarsV2Response {
  rankedwars?: Array<{
    start?: number;
    end?: number;
  }>;
  error?: { code?: number; error?: string };
}

export const TORN_KEY_STORAGE_KEY = 'torntravel.apiKey.v1';

export class TornApiError extends Error {
  readonly code?: number;
  readonly fatalKey: boolean;
  readonly rateLimited: boolean;

  constructor(message: string, code?: number) {
    super(message);
    this.name = 'TornApiError';
    this.code = code;
    // #1 empty, #2 incorrect, #10 fedded owner, #13 inactive, #18 paused -> stop polling immediately
    this.fatalKey = code === 1 || code === 2 || code === 10 || code === 13 || code === 18;
    // #5 too many requests, #8 IP block, #9 API disabled, #14 daily read limit -> back off gently
    this.rateLimited = code === 5 || code === 8 || code === 9 || code === 14;
  }
}

export function maskApiKey(key: string): string {
  const clean = key.trim();
  if (clean.length <= 6) return '••••';
  return `••••${clean.slice(-4)}`;
}

function tierFromLevel(level: number | undefined): TornKeyTier {
  if (level === 4) return 'full';
  if (level === 3) return 'limited';
  if (level === 2) return 'minimal';
  return 'public';
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', signal });
  if (!res.ok) throw new Error(`Torn API HTTP ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Calls Torn API directly from the user's browser (CORS-enabled).
 * User API keys are never sent to our backend or persisted in any database.
 */
export async function fetchTornUserSnapshotClient(
  apiKey: string,
  signal?: AbortSignal,
): Promise<{
  status: UserTravelStatus;
  accessLevel: TornKeyTier;
  accessType: string;
}> {
  const clean = apiKey.trim();
  if (!clean || clean.length < 8) {
    throw new Error('Enter a valid Torn API key.');
  }
  const encodedKey = encodeURIComponent(clean);

  let tier: TornKeyTier | null = null;
  let accessType: string | undefined;
  try {
    const info = await fetchJson<KeyInfoResponse>(
      `${EXTERNAL_APIS.TORN_API_V1}/key/?selections=info&key=${encodedKey}`,
      signal,
    );
    if (info.error) {
      if (info.error.code !== 16) {
        throw new TornApiError(info.error.error || `Torn API Error #${info.error.code}`, info.error.code);
      }
    } else if (typeof info.access_level === 'number') {
      tier = tierFromLevel(info.access_level);
      accessType = info.access_type;
    }
  } catch (err) {
    if (err instanceof TornApiError) throw err;
    if (err instanceof Error && err.message.startsWith('Torn API')) throw err;
  }

  const attempts: Array<{ tier: TornKeyTier; selections: string; label: string }> =
    tier === 'full' || tier === 'limited'
      ? [{ tier, selections: 'profile,basic,travel,money,perks,bars,cooldowns', label: accessType ?? tier }]
      : tier === 'minimal'
        ? [{ tier: 'minimal', selections: 'profile,basic,travel,perks,bars,cooldowns', label: accessType ?? 'Minimal Access' }]
        : tier === 'public'
          ? [{ tier: 'public', selections: 'profile,basic', label: accessType ?? 'Public Only' }]
          : [
              { tier: 'limited', selections: 'profile,basic,travel,money,perks,bars,cooldowns', label: 'Limited Access' },
              { tier: 'minimal', selections: 'profile,basic,travel,perks,bars,cooldowns', label: 'Minimal Access' },
              { tier: 'public', selections: 'profile,basic', label: 'Public Only' },
            ];

  let lastError = 'Failed to verify API key with Torn.';

  for (const attempt of attempts) {
    const hasTimingTier = attempt.tier !== 'public';
    const isRichTier = attempt.tier === 'limited' || attempt.tier === 'full';

    const [json, invJson, ocJson, rwJson] = await Promise.all([
      fetchJson<Record<string, unknown> & { error?: { code?: number; error?: string } }>(
        `${EXTERNAL_APIS.TORN_API_V1}/user/?selections=${attempt.selections}&key=${encodedKey}`,
        signal,
      ),
      isRichTier
        ? fetchJson<TravelInventoryV2Response>(
            `${EXTERNAL_APIS.TORN_API_V2}/user/travelinventory?key=${encodedKey}`,
            signal,
          ).catch(() => null)
        : Promise.resolve(null),
      hasTimingTier
        ? fetchJson<OrganizedCrimeV2Response>(
            `${EXTERNAL_APIS.TORN_API_V2}/user/organizedcrime?key=${encodedKey}`,
            signal,
          ).catch(() => null)
        : Promise.resolve(null),
      hasTimingTier
        ? fetchJson<RankedWarsV2Response>(
            `${EXTERNAL_APIS.TORN_API_V2}/faction/rankedwars?key=${encodedKey}`,
            signal,
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (json.error) {
      if (json.error.code === 16) {
        lastError = json.error.error || 'Access level too low';
        continue;
      }
      throw new TornApiError(json.error.error || `Torn API Error #${json.error.code}`, json.error.code);
    }

    const status = parseTornProfileStatus(json);
    status.accessLevel = attempt.tier;
    status.accessType = attempt.label;

    const inv = invJson && !invJson.error ? invJson.travelinventory : undefined;
    if (inv?.capacity) {
      if (typeof inv.capacity.base === 'number') status.bagCapacityBase = inv.capacity.base;
      if (typeof inv.capacity.special === 'number') status.bagCapacitySpecial = inv.capacity.special;
    }
    if (Array.isArray(inv?.inventory)) {
      const used = inv.inventory.filter((slot) => slot.item !== null && slot.item !== undefined).length;
      status.bagUsedSlots = used;
      status.bagFreeSlots = Math.max(0, inv.inventory.length - used);
      // Extract item IDs & grouped items strictly in-memory (never persisted or transmitted raw)
      const ids: number[] = [];
      const grouped = new Map<number, { itemId: number; itemName: string; qty: number }>();
      for (const slot of inv.inventory) {
        if (!slot.item) continue;
        const obj = slot.item as { id?: number; name?: string };
        const itemId =
          typeof obj.id === 'number' && obj.id > 0
            ? obj.id
            : typeof slot.id === 'number' && slot.id > 0
              ? slot.id
              : 0;
        if (itemId <= 0) continue;
        ids.push(itemId);
        const existing = grouped.get(itemId);
        if (existing) existing.qty += 1;
        else {
          grouped.set(itemId, {
            itemId,
            itemName: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : `Item #${itemId}`,
            qty: 1,
          });
        }
      }
      status.bagItemIds = ids;
      status.bagItems = [...grouped.values()];
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const ocReadyAt = ocJson && !ocJson.error ? ocJson.organizedCrime?.ready_at : null;
    const upcomingWar =
      rwJson && !rwJson.error && Array.isArray(rwJson.rankedwars)
        ? rwJson.rankedwars
            .filter((w) => typeof w.start === 'number' && !w.end && w.start > nowSec)
            .sort((a, b) => (a.start ?? 0) - (b.start ?? 0))[0]?.start
        : null;

    if (hasTimingTier) {
      status.timing = {
        ...(status.timing ?? {}),
        ocReadyAtIso:
          typeof ocReadyAt === 'number' && ocReadyAt > nowSec
            ? new Date(ocReadyAt * 1000).toISOString()
            : null,
        rankedWarStartAtIso:
          typeof upcomingWar === 'number' ? new Date(upcomingWar * 1000).toISOString() : null,
      };
    }

    return { status, accessLevel: attempt.tier, accessType: attempt.label };
  }

  throw new Error(lastError);
}

interface ItemMarketV2Response {
  itemmarket?:
    | {
        listings?: Array<{ price?: number; amount?: number }>;
      }
    | Array<{ cost?: number; quantity?: number; price?: number; amount?: number }>;
  error?: { code?: number; error?: string };
}

/**
 * Fetches live individual Item Market listings for a single unique weapon/armor item.
 * Works on any key tier (Public+). Caller must gate polling to BETA + in_torn + active tab.
 */
export async function fetchItemMarketListingsClient(
  apiKey: string,
  itemId: number,
  signal?: AbortSignal,
): Promise<MarketListing[]> {
  const clean = apiKey.trim();
  if (!clean || !Number.isInteger(itemId) || itemId <= 0) return [];
  const url = `${EXTERNAL_APIS.TORN_API_V2}/market/${itemId}/itemmarket?limit=30&key=${encodeURIComponent(clean)}`;
  const json = await fetchJson<ItemMarketV2Response>(url, signal);
  if (json.error) {
    throw new TornApiError(json.error.error || `Torn API Error #${json.error.code}`, json.error.code);
  }
  const rawList = Array.isArray(json.itemmarket)
    ? json.itemmarket
    : Array.isArray(json.itemmarket?.listings)
      ? json.itemmarket.listings
      : [];
  const parsed: MarketListing[] = [];
  for (const row of rawList) {
    if (!row || typeof row !== 'object') continue;
    const price = Number('price' in row && row.price !== undefined ? row.price : 'cost' in row ? row.cost : NaN);
    const amount = Number('amount' in row && row.amount !== undefined ? row.amount : 'quantity' in row ? row.quantity : NaN);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount) || amount <= 0) continue;
    parsed.push({ price: Math.round(price), amount: Math.floor(amount) });
  }
  parsed.sort((a, b) => a.price - b.price);
  return parsed.slice(0, 30);
}

interface CityShopItemRaw {
  id?: number;
  item_id?: number;
  name?: string;
  price?: number;
  cost?: number;
  in_stock?: number;
  amount?: number;
  quantity?: number;
  stock?: number;
}

interface CityShopRaw {
  id?: number;
  name?: string;
  inventory?: CityShopItemRaw[];
  stocks?: CityShopItemRaw[];
  items?: CityShopItemRaw[];
}

interface CityShopsV2Response {
  cityshops?: CityShopRaw[] | Record<string, CityShopRaw>;
  shops?: CityShopRaw[] | Record<string, CityShopRaw>;
  error?: { code?: number; error?: string };
}

/**
 * Fetches live Torn City Shop inventory/prices in 1 single API call (`GET /v2/torn/cityshops`).
 * Works on any API key tier (Public). Caller must gate polling to BETA + in_torn + active tab.
 */
export async function fetchCityShopsLiveClient(
  apiKey: string,
  signal?: AbortSignal,
): Promise<CityShopLiveStock> {
  const clean = apiKey.trim();
  if (!clean) return {};
  const url = `${EXTERNAL_APIS.TORN_API_V2}/torn/cityshops?key=${encodeURIComponent(clean)}`;
  const json = await fetchJson<CityShopsV2Response>(url, signal);
  if (json.error) {
    throw new TornApiError(json.error.error || `Torn API Error #${json.error.code}`, json.error.code);
  }
  const container = json.cityshops ?? json.shops;
  const shopList: CityShopRaw[] = Array.isArray(container)
    ? container
    : container && typeof container === 'object'
      ? Object.values(container)
      : [];

  const result: CityShopLiveStock = {};
  for (const shop of shopList) {
    if (!shop || typeof shop !== 'object') continue;
    const shopName = typeof shop.name === 'string' && shop.name.trim() ? shop.name.trim() : 'City Shop';
    const items = Array.isArray(shop.inventory)
      ? shop.inventory
      : Array.isArray(shop.stocks)
        ? shop.stocks
        : Array.isArray(shop.items)
          ? shop.items
          : [];
    for (const row of items) {
      if (!row || typeof row !== 'object') continue;
      const id = Number(row.id ?? row.item_id ?? 0);
      const price = Number(row.price ?? row.cost ?? 0);
      const stock = Number(row.in_stock ?? row.amount ?? row.quantity ?? row.stock ?? 0);
      if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(price) || price <= 0) continue;
      const cleanStock = Number.isFinite(stock) && stock > 0 ? Math.floor(stock) : 0;
      const cleanPrice = Math.round(price);
      const existing = result[id];
      if (!existing) {
        result[id] = { price: cleanPrice, inStock: cleanStock, shopName };
      } else if (cleanStock > 0 && (existing.inStock <= 0 || cleanPrice < existing.price)) {
        result[id] = { price: cleanPrice, inStock: cleanStock + Math.max(0, existing.inStock), shopName };
      } else if (cleanStock > 0) {
        existing.inStock += cleanStock;
      }
    }
  }
  return result;
}
