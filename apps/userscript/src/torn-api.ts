import {
  EXTERNAL_APIS,
  parseTornProfileStatus,
  type CityShopLiveStock,
  type MarketListing,
  type TornKeyTier,
  type UserTravelStatus,
} from '@torn-travel/core';
import { httpGetJson } from './platform';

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
  organizedCrime?: { ready_at?: number | null; status?: string } | null;
  error?: { code?: number; error?: string };
}

interface RankedWarsV2Response {
  rankedwars?: Array<{ start?: number; end?: number }>;
  error?: { code?: number; error?: string };
}

interface ItemMarketV2Response {
  itemmarket?:
    | { listings?: Array<{ price?: number; amount?: number; cost?: number; quantity?: number }> }
    | Array<{ price?: number; amount?: number; cost?: number; quantity?: number }>;
  error?: { code?: number; error?: string };
}

export class TornApiError extends Error {
  readonly code?: number;
  readonly fatalKey: boolean;
  readonly rateLimited: boolean;

  constructor(message: string, code?: number) {
    super(message);
    this.name = 'TornApiError';
    this.code = code;
    this.fatalKey = code === 1 || code === 2 || code === 10 || code === 13 || code === 18;
    this.rateLimited = code === 5 || code === 8 || code === 9 || code === 14;
  }
}

function tierFromLevel(level: number | undefined): TornKeyTier {
  if (level === 4) return 'full';
  if (level === 3) return 'limited';
  if (level === 2) return 'minimal';
  return 'public';
}

/**
 * Fetches live player state directly from api.torn.com (never sent to torn-travel-free servers).
 */
export async function fetchTornUserSnapshot(apiKey: string): Promise<{
  status: UserTravelStatus;
  accessLevel: TornKeyTier;
  accessType: string;
}> {
  const clean = apiKey.trim();
  if (!clean || clean.length < 8) throw new Error('Enter a valid Torn API key.');
  const encodedKey = encodeURIComponent(clean);

  let tier: TornKeyTier | null = null;
  let accessType: string | undefined;
  try {
    const info = await httpGetJson<KeyInfoResponse>(
      `${EXTERNAL_APIS.TORN_API_V1}/key/?selections=info&key=${encodedKey}`,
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
              { tier: 'public', selections: 'profile,basic', label: accessType ?? 'Public Only' },
            ];

  let lastError = 'Failed to verify API key with Torn.';
  for (const attempt of attempts) {
    const hasTimingTier = attempt.tier !== 'public';
    const isRichTier = attempt.tier === 'limited' || attempt.tier === 'full';

    const [json, invJson, ocJson, rwJson] = await Promise.all([
      httpGetJson<Record<string, unknown> & { error?: { code?: number; error?: string } }>(
        `${EXTERNAL_APIS.TORN_API_V1}/user/?selections=${attempt.selections}&key=${encodedKey}`,
      ),
      isRichTier
        ? httpGetJson<TravelInventoryV2Response>(
            `${EXTERNAL_APIS.TORN_API_V2}/user/travelinventory?key=${encodedKey}`,
          ).catch(() => null)
        : Promise.resolve(null),
      hasTimingTier
        ? httpGetJson<OrganizedCrimeV2Response>(
            `${EXTERNAL_APIS.TORN_API_V2}/user/organizedcrime?key=${encodedKey}`,
          ).catch(() => null)
        : Promise.resolve(null),
      hasTimingTier
        ? httpGetJson<RankedWarsV2Response>(
            `${EXTERNAL_APIS.TORN_API_V2}/faction/rankedwars?key=${encodedKey}`,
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

/**
 * Fetches live Torn v2 Item Market listings sorted ascending for unique weapons/armor.
 * Called strictly when BETA + API key + in_torn + visible tab (max 12 items / 3 min).
 */
export async function fetchItemMarketListings(
  apiKey: string,
  itemId: number,
): Promise<MarketListing[]> {
  if (!Number.isInteger(itemId) || itemId <= 0) return [];
  const encodedKey = encodeURIComponent(apiKey.trim());
  const data = await httpGetJson<ItemMarketV2Response>(
    `${EXTERNAL_APIS.TORN_API_V2}/market/${itemId}/itemmarket?limit=30&key=${encodedKey}`,
  );
  if (data.error) {
    throw new TornApiError(data.error.error || `Torn API Error #${data.error.code}`, data.error.code);
  }
  const rawList = Array.isArray(data.itemmarket)
    ? data.itemmarket
    : Array.isArray(data.itemmarket?.listings)
      ? data.itemmarket!.listings!
      : [];
  const listings: MarketListing[] = [];
  for (const row of rawList) {
    const price = Number(row.price ?? row.cost ?? 0);
    const amount = Number(row.amount ?? row.quantity ?? 0);
    if (Number.isFinite(price) && price > 0 && Number.isFinite(amount) && amount > 0) {
      listings.push({ price: Math.round(price), amount: Math.floor(amount) });
    }
  }
  listings.sort((a, b) => a.price - b.price);
  return listings;
}

interface CityShopItemRaw {
  id?: number;
  item_id?: number;
  price?: number;
  cost?: number;
  in_stock?: number;
  amount?: number;
  quantity?: number;
  stock?: number;
}

interface CityShopRaw {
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

/** Fetches live Torn City Shop stock/prices in 1 call (Public key works). */
export async function fetchCityShopsLive(apiKey: string): Promise<CityShopLiveStock> {
  const clean = apiKey.trim();
  if (!clean) return {};
  const data = await httpGetJson<CityShopsV2Response>(
    `${EXTERNAL_APIS.TORN_API_V2}/torn/cityshops?key=${encodeURIComponent(clean)}`,
  );
  if (data.error) {
    throw new TornApiError(data.error.error || `Torn API Error #${data.error.code}`, data.error.code);
  }
  const container = data.cityshops ?? data.shops;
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
      if (!existing) result[id] = { price: cleanPrice, inStock: cleanStock, shopName };
      else if (cleanStock > 0 && (existing.inStock <= 0 || cleanPrice < existing.price)) {
        result[id] = { price: cleanPrice, inStock: cleanStock + Math.max(0, existing.inStock), shopName };
      } else if (cleanStock > 0) existing.inStock += cleanStock;
    }
  }
  return result;
}
