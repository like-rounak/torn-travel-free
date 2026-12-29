import {
  DEFAULT_BCT_PRICE,
  DEFAULT_PLANNER_SETTINGS,
  generateTravelPlan,
  type CityShopLiveStock,
  type DemandDowHourProfile,
  type DemandHourProfileMap,
  type ForeignSellCatalogItem,
  type MarketListing,
  type PlannerSettings,
  type StockLiquidity,
  type TravelMarketItem,
  type TravelPlanResult,
  type UserTravelStatus,
} from '@torn-travel/core';
import {
  getActiveApiKey,
  httpGetJsonWithEtag,
  storageGet,
  storageRemove,
  storageSet,
  triggerOptInAlert,
} from './platform';
import { decodeSettingsCode } from './settings-codec';
import { TornApiError, fetchCityShopsLive, fetchItemMarketListings, fetchTornUserSnapshot } from './torn-api';
import { TornTravelHud, type AlertPrefs } from './ui/hud';
import { syncPageBadges } from './ui/page-badges';

const MARKET_FEED_URL = 'https://torn-travel-free.vercel.app/api/market';
const POLL_MS = 60_000;
const MARKET_CACHE_MS = 60_000;
const LISTING_POLL_COOLDOWN_MS = 180_000;
const MAX_LISTINGS_PER_POLL = 12;

interface MarketFeedPayload {
  items: TravelMarketItem[];
  foreignCatalog?: ForeignSellCatalogItem[];
  demandHourProfile?: DemandHourProfileMap | null;
  demandDowHourProfile?: DemandDowHourProfile | null;
  bctPrice?: number;
  fetchedAtIso?: string;
}

const DEFAULT_ALERTS: AlertPrefs = {
  landing: false,
  barsFull: false,
  restockReady: false,
  sound: true,
  vibrate: false,
  notify: false,
};

function loadSettings(): { settings: PlannerSettings; hasSaved: boolean } {
  const raw = storageGet('settings');
  if (!raw) return { settings: { ...DEFAULT_PLANNER_SETTINGS }, hasSaved: false };
  try {
    const parsed = JSON.parse(raw) as Partial<PlannerSettings>;
    return {
      settings: {
        ...DEFAULT_PLANNER_SETTINGS,
        ...parsed,
        cashOnHand: null,
        minStockProbability: 0.75,
        returnBefore: { ...DEFAULT_PLANNER_SETTINGS.returnBefore, ...(parsed.returnBefore ?? {}) },
        enabledCategories: { ...DEFAULT_PLANNER_SETTINGS.enabledCategories, ...(parsed.enabledCategories ?? {}) },
      },
      hasSaved: true,
    };
  } catch {
    return { settings: { ...DEFAULT_PLANNER_SETTINGS }, hasSaved: false };
  }
}

function saveSettings(settings: PlannerSettings): void {
  storageSet('settings', JSON.stringify({ ...settings, cashOnHand: null }));
}

function loadAlerts(): AlertPrefs {
  const raw = storageGet('alerts');
  if (!raw) return { ...DEFAULT_ALERTS };
  try {
    return { ...DEFAULT_ALERTS, ...(JSON.parse(raw) as Partial<AlertPrefs>) };
  } catch {
    return { ...DEFAULT_ALERTS };
  }
}

function loadCachedMarket(): { payload: MarketFeedPayload | null; etag: string | null } {
  const etag = storageGet('marketEtag');
  const raw = storageGet('marketCache');
  if (!raw) return { payload: null, etag };
  try {
    const parsed = JSON.parse(raw) as MarketFeedPayload;
    if (Array.isArray(parsed.items) && parsed.items.length > 0) {
      return { payload: parsed, etag };
    }
  } catch {
    // ignore corrupt cache
  }
  return { payload: null, etag: null };
}

function bootstrap(): void {
  const initial = loadSettings();
  let settings: PlannerSettings = initial.settings;
  const hasSavedSettings = initial.hasSaved;
  let profileAutoApplied = false;

  let betaMode = storageGet('beta') === '1';
  let badgesEnabled = storageGet('badges') !== '0';
  let liquidityFilter: 'all' | StockLiquidity = (storageGet('liqFilter') as 'all' | StockLiquidity) || 'all';
  let alerts: AlertPrefs = loadAlerts();

  const cachedBoot = loadCachedMarket();
  let marketFeed: MarketFeedPayload | null = cachedBoot.payload;
  let marketEtag: string | null = cachedBoot.etag;
  let etagHit = false;
  let lastMarketFetchMs = 0;

  let user: UserTravelStatus | null = null;
  let plan: TravelPlanResult | null = null;
  let marketListingsByItem: Record<number, MarketListing[]> = {};
  let cityShopLiveStock: CityShopLiveStock | undefined = undefined;
  let lastCityShopsPollMs = 0;
  let lastListingPollMs = 0;
  let loading = false;
  let errorMessage: string | null = null;
  let pollPaused = false;
  let rateLimitUntilMs = 0;
  let badgeRafPending = false;
  const firedAlerts = new Set<string>();

  const checkAlerts = () => {
    if (!alerts.landing && !alerts.barsFull && !alerts.restockReady) return;
    if (alerts.landing && user?.currentTravel.status === 'flying_to' && user.currentTravel.timeLeftMinutes <= 2) {
      const id = `land:${user.currentTravel.countryCode}:${Math.floor(Date.now() / 600_000)}`;
      if (!firedAlerts.has(id)) {
        firedAlerts.add(id);
        triggerOptInAlert(
          `Landing in ${user.currentTravel.countryName ?? 'destination'}`,
          `${user.currentTravel.timeLeftMinutes}m left — open shop & stay inside 15s grace window.`,
          alerts,
        );
      }
    }
    if (alerts.barsFull && user?.timing) {
      const eFull =
        typeof user.timing.energyCurrent === 'number' &&
        typeof user.timing.energyMax === 'number' &&
        user.timing.energyCurrent >= user.timing.energyMax;
      const nFull =
        typeof user.timing.nerveCurrent === 'number' &&
        typeof user.timing.nerveMax === 'number' &&
        user.timing.nerveCurrent >= user.timing.nerveMax;
      if (eFull || nFull) {
        const id = `bar:${eFull ? 'e' : ''}${nFull ? 'n' : ''}:${Math.floor(Date.now() / 1_800_000)}`;
        if (!firedAlerts.has(id)) {
          firedAlerts.add(id);
          triggerOptInAlert('Bar full in Torn', eFull && nFull ? 'Energy and Nerve are full.' : eFull ? 'Energy is full.' : 'Nerve is full.', alerts);
        }
      }
    }
    if (alerts.restockReady && plan?.trips[0] && !plan.trips[0].isCurrentTrip) {
      const first = plan.trips[0];
      if (!first.waitMinutes && first.profit > 0 && first.stockDotColor === 'green') {
        const id = `rs:${first.countryCode}:${first.primaryItemId}:${Math.floor(Date.now() / 1_800_000)}`;
        if (!firedAlerts.has(id)) {
          firedAlerts.add(id);
          triggerOptInAlert('Optimal route ready', `${first.countryName}: +${Math.round(first.profit).toLocaleString()}`, alerts);
        }
      }
    }
  };

  const computeAndRender = () => {
    const { source } = getActiveApiKey();
    if (marketFeed && marketFeed.items.length > 0) {
      const effectiveSettings: PlannerSettings = {
        ...settings,
        cashOnHand: user?.moneyOnHand !== undefined ? user.moneyOnHand : null,
      };
      plan = generateTravelPlan(marketFeed.items, effectiveSettings, Date.now(), {
        currentTravel: user ? user.currentTravel : null,
        bctPrice: marketFeed.bctPrice ?? DEFAULT_BCT_PRICE,
        timing: user?.timing ?? null,
        demandHourProfile: marketFeed.demandHourProfile ?? null,
        demandDowHourProfile: marketFeed.demandDowHourProfile ?? null,
        ...(betaMode && marketFeed.foreignCatalog
          ? {
              foreignCatalog: marketFeed.foreignCatalog,
              carriedBagItems: user?.bagItems,
              marketListingsByItem,
              cityShopLiveStock,
            }
          : {}),
      });
    } else {
      plan = null;
    }

    const marketAgeMin =
      lastMarketFetchMs > 0 ? Math.max(0, Math.floor((Date.now() - lastMarketFetchMs) / 60_000)) : null;

    hud.render({
      plan,
      settings,
      user,
      keySource: source,
      betaMode,
      badgesEnabled,
      liquidityFilter,
      alerts,
      marketAgeMin,
      etagHit,
      errorMessage,
      loading,
    });
    syncPageBadges(plan, betaMode, badgesEnabled);
    checkAlerts();
  };

  const applyProfile = (status: UserTravelStatus) => {
    user = status;
    if (profileAutoApplied || hasSavedSettings) return;
    profileAutoApplied = true;
    const detectedCap = status.bagCapacityBase ?? status.capacityHint;
    let changed = false;
    if (detectedCap && settings.capacity === DEFAULT_PLANNER_SETTINGS.capacity) {
      settings = { ...settings, capacity: detectedCap };
      changed = true;
    }
    if (status.companySpecialHint && status.companySpecialHint !== 'none') {
      settings = { ...settings, companySpecial: status.companySpecialHint };
      changed = true;
    }
    if (status.travelMethodHint) {
      settings = { ...settings, travelMethod: status.travelMethodHint };
      changed = true;
    }
    if (status.mailingBookHint !== undefined) {
      settings = { ...settings, mailingBook: status.mailingBookHint };
      changed = true;
    }
    if (status.freeBctHint) {
      settings = { ...settings, deductBctCost: false };
      changed = true;
    }
    if (changed) saveSettings(settings);
  };

  const refreshMarket = async (force = false) => {
    if (!force && marketFeed && Date.now() - lastMarketFetchMs < MARKET_CACHE_MS) return;
    try {
      const res = await httpGetJsonWithEtag<MarketFeedPayload>(MARKET_FEED_URL, marketEtag);
      if (res.status === 304 && marketFeed) {
        etagHit = true;
        lastMarketFetchMs = Date.now();
        errorMessage = null;
        return;
      }
      if (res.status === 200 && Array.isArray(res.data.items) && res.data.items.length > 0) {
        etagHit = false;
        marketFeed = res.data;
        marketEtag = res.etag;
        lastMarketFetchMs = Date.now();
        errorMessage = null;
        storageSet('marketCache', JSON.stringify(res.data));
        if (res.etag) storageSet('marketEtag', res.etag);
      }
    } catch (err) {
      errorMessage = err instanceof Error ? `Market feed error: ${err.message}` : 'Could not reach market feed.';
    }
  };

  const refreshCityShops = async (force = false) => {
    const { key } = getActiveApiKey();
    if (!betaMode || !key || document.visibilityState !== 'visible') return;
    if (user && user.currentTravel.status !== 'in_torn') return;
    if (Date.now() < rateLimitUntilMs) return;
    if (!force && Date.now() - lastCityShopsPollMs < MARKET_CACHE_MS) return;
    lastCityShopsPollMs = Date.now();
    try {
      cityShopLiveStock = await fetchCityShopsLive(key);
    } catch (err) {
      if (err instanceof TornApiError && err.rateLimited) {
        rateLimitUntilMs = Date.now() + 120_000;
      }
    }
  };

  const refreshUniqueMarketListings = async () => {
    const { key } = getActiveApiKey();
    if ((settings.outboundCityOnly ?? true) || !betaMode || !key || !marketFeed?.foreignCatalog || document.visibilityState !== 'visible') return;
    if (user && user.currentTravel.status !== 'in_torn') return;
    if (Date.now() < rateLimitUntilMs) return;
    if (Date.now() - lastListingPollMs < LISTING_POLL_COOLDOWN_MS) return;

    const includeWeapons = settings.outboundIncludeWeapons ?? false;
    const uniqueIds = [
      ...new Set(
        marketFeed.foreignCatalog
          .filter((fc) => (includeWeapons || fc.shop_name !== 'Arms Dealer') && !fc.is_black_market)
          .filter((fc) => (fc.market_price && fc.market_price > 0 && fc.market_price < fc.static_sell_price) || (fc.lowest_price && fc.lowest_price > 0 && fc.lowest_price < fc.static_sell_price))
          .map((fc) => fc.item_id),
      ),
    ].slice(0, MAX_LISTINGS_PER_POLL);
    if (uniqueIds.length === 0) return;

    lastListingPollMs = Date.now();
    const next: Record<number, MarketListing[]> = { ...marketListingsByItem };
    for (const id of uniqueIds) {
      if (document.visibilityState !== 'visible') break;
      try {
        next[id] = await fetchItemMarketListings(key, id);
      } catch (err) {
        if (err instanceof TornApiError && err.rateLimited) {
          rateLimitUntilMs = Date.now() + 120_000;
          break;
        }
      }
      await new Promise((r) => window.setTimeout(r, 150));
    }
    marketListingsByItem = next;
  };

  const refreshProfile = async (force = false) => {
    const { key } = getActiveApiKey();
    if (!key) {
      user = null;
      return;
    }
    if (pollPaused && !force) return;
    if (Date.now() < rateLimitUntilMs) return;
    try {
      const snap = await fetchTornUserSnapshot(key);
      pollPaused = false;
      errorMessage = null;
      applyProfile(snap.status);
    } catch (err) {
      if (err instanceof TornApiError) {
        if (err.fatalKey) {
          pollPaused = true;
          errorMessage = `${err.message} — polling stopped.`;
        } else if (err.rateLimited) {
          rateLimitUntilMs = Date.now() + 120_000;
          errorMessage = 'Torn API rate limit reached — pausing 2m.';
        } else {
          errorMessage = err.message;
        }
      } else {
        errorMessage = err instanceof Error ? err.message : 'Torn API error.';
      }
    }
  };

  const refreshAll = async (force = false) => {
    loading = true;
    computeAndRender();
    await Promise.all([refreshMarket(force), refreshProfile(force)]);
    await Promise.all([refreshCityShops(force), refreshUniqueMarketListings()]);
    loading = false;
    computeAndRender();
  };

  const hud = new TornTravelHud({
    onUpdateSettings: (patch) => {
      settings = { ...settings, ...patch, minStockProbability: 0.75 };
      saveSettings(settings);
      computeAndRender();
    },
    onToggleBeta: () => {
      betaMode = !betaMode;
      storageSet('beta', betaMode ? '1' : '0');
      computeAndRender();
      if (betaMode) void Promise.all([refreshCityShops(true), refreshUniqueMarketListings()]).then(computeAndRender);
    },
    onToggleBadges: () => {
      badgesEnabled = !badgesEnabled;
      storageSet('badges', badgesEnabled ? '1' : '0');
      computeAndRender();
    },
    onSetLiquidityFilter: (f) => {
      liquidityFilter = f;
      storageSet('liqFilter', f);
      computeAndRender();
    },
    onUpdateAlerts: (patch) => {
      alerts = { ...alerts, ...patch };
      storageSet('alerts', JSON.stringify(alerts));
      computeAndRender();
    },
    onSaveApiKey: (rawKey) => {
      storageSet('apiKey', rawKey);
      pollPaused = false;
      rateLimitUntilMs = 0;
      profileAutoApplied = false;
      errorMessage = null;
      void refreshAll(true);
    },
    onRemoveApiKey: () => {
      storageRemove('apiKey');
      user = null;
      marketListingsByItem = {};
      cityShopLiveStock = undefined;
      pollPaused = false;
      errorMessage = null;
      computeAndRender();
    },
    onImportCode: (code) => {
      try {
        const patch = decodeSettingsCode(code);
        settings = {
          ...settings,
          ...patch,
          minStockProbability: 0.75,
          returnBefore: patch.returnBefore
            ? { ...settings.returnBefore, ...patch.returnBefore }
            : settings.returnBefore,
          enabledCategories: patch.enabledCategories
            ? { ...settings.enabledCategories, ...patch.enabledCategories }
            : settings.enabledCategories,
        };
        saveSettings(settings);
        computeAndRender();
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Invalid code.';
      }
    },
    onRefresh: () => {
      void refreshAll(true);
    },
  });

  void refreshAll(true);
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    void refreshAll(false);
  }, POLL_MS);

  // Targeted MutationObserver batched via requestAnimationFrame & disconnected when tab is hidden.
  const scheduleBadgeSync = () => {
    if (badgeRafPending || document.visibilityState !== 'visible') return;
    badgeRafPending = true;
    window.requestAnimationFrame(() => {
      badgeRafPending = false;
      syncPageBadges(plan, betaMode, badgesEnabled);
    });
  };

  const observer = new MutationObserver((mutations) => {
    const external = mutations.some((m) => {
      const target = m.target as Element | null;
      if (!target || typeof target.closest !== 'function') return false;
      return !target.closest('#ttf-hud-host') && !target.hasAttribute('data-ttf-badge');
    });
    if (external) scheduleBadgeSync();
  });

  const attachObserver = () => {
    if (document.visibilityState === 'visible') {
      observer.observe(document.body, { childList: true, subtree: true });
    } else {
      observer.disconnect();
    }
  };
  attachObserver();

  document.addEventListener('visibilitychange', () => {
    attachObserver();
    if (document.visibilityState === 'visible' && Date.now() - lastMarketFetchMs >= 30_000) {
      void refreshAll(false);
    }
  });
  window.addEventListener('hashchange', scheduleBadgeSync);
  window.addEventListener('popstate', scheduleBadgeSync);
}

bootstrap();
