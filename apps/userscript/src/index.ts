import {
  DEFAULT_BCT_PRICE,
  DEFAULT_PLANNER_SETTINGS,
  generateTravelPlan,
  type ForeignSellCatalogItem,
  type PlannerSettings,
  type TravelMarketItem,
  type TravelPlanResult,
  type UserTravelStatus,
} from '@torn-travel/core';
import { getActiveApiKey, httpGetJson, storageGet, storageRemove, storageSet } from './platform';
import { decodeSettingsCode } from './settings-codec';
import { TornApiError, fetchTornUserSnapshot } from './torn-api';
import { TornTravelHud } from './ui/hud';
import { syncPageBadges } from './ui/page-badges';

const MARKET_FEED_URL = 'https://torn-travel-free.vercel.app/api/market';
const POLL_MS = 60_000;
const MARKET_CACHE_MS = 60_000;

interface MarketFeedPayload {
  items: TravelMarketItem[];
  foreignCatalog?: ForeignSellCatalogItem[];
  bctPrice?: number;
  fetchedAtIso?: string;
}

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

function bootstrap(): void {
  const initial = loadSettings();
  let settings: PlannerSettings = initial.settings;
  const hasSavedSettings = initial.hasSaved;
  let profileAutoApplied = false;

  let betaMode = storageGet('beta') === '1';
  let badgesEnabled = storageGet('badges') !== '0';
  let marketFeed: MarketFeedPayload | null = null;
  let lastMarketFetchMs = 0;
  let user: UserTravelStatus | null = null;
  let plan: TravelPlanResult | null = null;
  let loading = false;
  let statusMessage: string | null = null;
  let errorMessage: string | null = null;
  let pollPaused = false;
  let rateLimitUntilMs = 0;
  let badgeTimer: number | null = null;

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
        ...(betaMode && marketFeed.foreignCatalog
          ? {
              foreignCatalog: marketFeed.foreignCatalog,
              carriedBagItems: user?.bagItems,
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
      marketAgeMin,
      statusMessage,
      errorMessage,
      loading,
    });
    syncPageBadges(plan, betaMode, badgesEnabled);
  };

  const applyProfile = (status: UserTravelStatus) => {
    user = status;
    // Never overwrite settled users' saved capacity / travel method settings.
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
      const data = await httpGetJson<MarketFeedPayload>(MARKET_FEED_URL);
      if (Array.isArray(data.items) && data.items.length > 0) {
        marketFeed = data;
        lastMarketFetchMs = Date.now();
        errorMessage = null;
      }
    } catch (err) {
      errorMessage = err instanceof Error ? `Market feed error: ${err.message}` : 'Could not reach market feed.';
    }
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
    loading = false;
    computeAndRender();
  };

  const hud = new TornTravelHud({
    onUpdateSettings: (patch) => {
      settings = { ...settings, ...patch };
      saveSettings(settings);
      computeAndRender();
    },
    onToggleBeta: () => {
      betaMode = !betaMode;
      storageSet('beta', betaMode ? '1' : '0');
      computeAndRender();
    },
    onToggleBadges: () => {
      badgesEnabled = !badgesEnabled;
      storageSet('badges', badgesEnabled ? '1' : '0');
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

  // Initial load + active-tab-only polling (≤1×/min).
  void refreshAll(true);
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    void refreshAll(false);
  }, POLL_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastMarketFetchMs >= 30_000) {
      void refreshAll(false);
    }
  });

  // Debounced observer to keep page badges aligned after Torn SPA updates (never self-triggers).
  const scheduleBadgeSync = () => {
    if (badgeTimer !== null) window.clearTimeout(badgeTimer);
    badgeTimer = window.setTimeout(() => {
      badgeTimer = null;
      syncPageBadges(plan, betaMode, badgesEnabled);
    }, 350);
  };

  const observer = new MutationObserver((mutations) => {
    const external = mutations.some((m) => {
      const target = m.target as Element | null;
      if (!target || typeof target.closest !== 'function') return false;
      return !target.closest('#ttf-hud-host') && !target.hasAttribute('data-ttf-badge');
    });
    if (external) scheduleBadgeSync();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  window.addEventListener('hashchange', scheduleBadgeSync);
  window.addEventListener('popstate', scheduleBadgeSync);
}

bootstrap();
