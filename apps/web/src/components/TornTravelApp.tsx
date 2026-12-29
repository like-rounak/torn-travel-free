'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Heart, Info, KeyRound, Plane, Search, X } from 'lucide-react';
import {
  DEFAULT_PLANNER_SETTINGS,
  decodeSettingsCode,
  encodeSettingsCode,
  type CityShopLiveStock,
  type CurrentTravelState,
  type DemandDowHourProfile,
  type DemandHourProfileMap,
  type ForeignSellCatalogItem,
  type MarketListing,
  type OutboundBuySource,
  type PlannedTrip,
  type PlannerOptions,
  type PlannerSettings,
  type StockLiquidity,
  type TravelMarketItem,
  type UserTravelStatus,
} from '@torn-travel/core';
import { usePlannerWorker } from '@/hooks/use-planner-worker';
import { CommandPalette, type CommandAction } from './CommandPalette';
import { LandingCompanionCard } from './LandingCompanionCard';
import { TripInspectorDrawer } from './TripInspectorDrawer';
import {
  loadPendingTripIntent,
  maybeFlushTripOutcome,
  savePendingTripIntent,
  trackEvent,
} from '@/lib/telemetry';
import {
  TORN_KEY_STORAGE_KEY,
  TornApiError,
  fetchCityShopsLiveClient,
  fetchItemMarketListingsClient,
  fetchTornUserSnapshotClient,
} from '@/lib/torn-client';
import { FiltersPanel } from './FiltersPanel';
import { ItemsPanel } from './ItemsPanel';
import { LiveAge, LiveClock, LiveUserStatus } from './LiveIndicators';
import { PrivacyBanner } from './PrivacyBanner';
import { SettingsPanel } from './SettingsPanel';
import { SiteFooter } from './SiteFooter';
import { TravelPlanView } from './TravelPlanView';

const ApiKeyModal = dynamic(
  () => import('./ApiKeyModal').then((m) => m.ApiKeyModal),
  { ssr: false },
);

const DonateModal = dynamic(
  () => import('./DonateModal').then((m) => m.DonateModal),
  { ssr: false },
);

const STORAGE_KEY = 'torntravel.settings.v2';
const BETA_STORAGE_KEY = 'torntravel.beta.v1';
const FEED_CACHE_KEY = 'torntravel.feedCache.v3';
const FEED_ETAG_KEY = 'torntravel.feedEtag.v3';
const AUTO_POLL_MS = 60_000;
const CITY_SHOPS_TTL_MS = 60_000;
const EQUIP_LISTINGS_TTL_MS = 180_000;
const RETURN_REFRESH_DEBOUNCE_MS = 10_000;
const EQUIP_LISTINGS_MAX_ITEMS = 12;
const STALE_DATA_MS = 5 * 60_000;

const IDLE_TRAVEL: CurrentTravelState = {
  status: 'in_torn',
  countryCode: null,
  countryName: null,
  timeLeftMinutes: 0,
  arrivesAtIso: null,
};

interface TornTravelAppProps {
  initialItems: TravelMarketItem[];
  initialForeignCatalog: ForeignSellCatalogItem[];
  initialDemandProfile?: DemandHourProfileMap | null;
  initialDemandDowProfile?: DemandDowHourProfile | null;
  initialBctPrice: number;
  initialSource: 'supabase' | 'live-fallback';
  initialFetchedAtIso: string;
}

export function TornTravelApp({
  initialItems,
  initialForeignCatalog,
  initialDemandProfile = null,
  initialDemandDowProfile = null,
  initialBctPrice,
  initialSource,
  initialFetchedAtIso,
}: TornTravelAppProps) {
  const [items, setItems] = useState<TravelMarketItem[]>(initialItems);
  const [foreignCatalog, setForeignCatalog] = useState<ForeignSellCatalogItem[]>(initialForeignCatalog);
  const [demandProfile, setDemandProfile] = useState<DemandHourProfileMap | null>(initialDemandProfile);
  const [demandDowProfile, setDemandDowProfile] = useState<DemandDowHourProfile | null>(initialDemandDowProfile);
  const [liquidityFilter, setLiquidityFilter] = useState<'all' | StockLiquidity>('all');
  const [selectedTrip, setSelectedTrip] = useState<PlannedTrip | null>(null);
  const [showPalette, setShowPalette] = useState(false);
  const [betaEnabled, setBetaEnabled] = useState<boolean>(false);
  const [outboundBuySource, setOutboundBuySource] = useState<OutboundBuySource>('best_bulk');
  const [respectCityBuyCap, setRespectCityBuyCap] = useState<boolean>(true);
  const [bctPrice, setBctPrice] = useState<number>(initialBctPrice);
  const [feedSource, setFeedSource] = useState<'supabase' | 'live-fallback'>(initialSource);
  const [fetchedAtIso, setFetchedAtIso] = useState<string>(initialFetchedAtIso);
  const [settings, setSettings] = useState<PlannerSettings>(DEFAULT_PLANNER_SETTINGS);
  const [manualTravel, setManualTravel] = useState<CurrentTravelState>(IDLE_TRAVEL);
  const [publicEtaMinutes, setPublicEtaMinutes] = useState<number>(30);
  const [minuteBucket, setMinuteBucket] = useState<number>(
    () => Math.floor(Date.parse(initialFetchedAtIso) / 60_000) * 60_000,
  );

  const [apiKey, setApiKey] = useState<string | null>(null);
  const [user, setUser] = useState<UserTravelStatus | null>(null);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [showDonateModal, setShowDonateModal] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pollPausedMsg, setPollPausedMsg] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [marketListingsByItem, setMarketListingsByItem] = useState<Record<number, MarketListing[]>>({});
  const [cityShopLiveStock, setCityShopLiveStock] = useState<CityShopLiveStock | undefined>(undefined);

  const lastFetchRef = useRef<number>(Date.parse(initialFetchedAtIso));
  const feedEtagRef = useRef<string | null>(null);
  const cityShopsFetchedAtRef = useRef<number>(0);
  const listingsFetchedAtRef = useRef<number>(0);
  const pendingOutboundRefreshRef = useRef<boolean>(false);
  const lastReturnRefreshRef = useRef<number>(0);
  const profileAutoAppliedRef = useRef<boolean>(false);
  const hasSavedSettingsRef = useRef<boolean>(false);
  const prevTravelStatusRef = useRef<UserTravelStatus['currentTravel']['status'] | null>(null);
  const pollBackoffUntilRef = useRef<number>(0);
  const pollPausedRef = useRef<boolean>(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2800);
  }, []);

  // Align planning clock tick to minute boundaries (never re-renders the whole tree every second)
  useEffect(() => {
    const sync = () => setMinuteBucket(Math.floor(Date.now() / 60_000) * 60_000);
    const delay = 60_000 - (Date.now() % 60_000) + 50;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const timeoutId = setTimeout(() => {
      sync();
      intervalId = setInterval(sync, 60_000);
    }, delay);
    return () => {
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, []);

  const applyUserProfile = useCallback((u: UserTravelStatus) => {
    maybeFlushTripOutcome(prevTravelStatusRef.current, u);
    prevTravelStatusRef.current = u.currentTravel.status;
    setAvatarFailed(false);
    setUser(u);
    if (profileAutoAppliedRef.current) return;
    profileAutoAppliedRef.current = true;
    // Never overwrite settled users' saved capacity/travel method defaults.
    if (hasSavedSettingsRef.current) return;
    const detectedCap = u.bagCapacityBase ?? u.capacityHint;
    setSettings((prev) => {
      const patch: Partial<PlannerSettings> = {};
      if (detectedCap && prev.capacity === DEFAULT_PLANNER_SETTINGS.capacity) patch.capacity = detectedCap;
      if (u.companySpecialHint && u.companySpecialHint !== 'none') patch.companySpecial = u.companySpecialHint;
      if (u.travelMethodHint) patch.travelMethod = u.travelMethodHint;
      if (u.mailingBookHint !== undefined) patch.mailingBook = u.mailingBookHint;
      if (u.freeBctHint) patch.deductBctCost = false;
      return Object.keys(patch).length > 0 ? { ...prev, ...patch } : prev;
    });
  }, []);

  const refreshTornProfile = useCallback(
    async (key: string) => {
      if (pollPausedRef.current || Date.now() < pollBackoffUntilRef.current) return false;
      try {
        const res = await fetchTornUserSnapshotClient(key);
        setAuthError(null);
        setPollPausedMsg(null);
        applyUserProfile(res.status);
        return true;
      } catch (err) {
        if (err instanceof TornApiError) {
          if (err.fatalKey) {
            pollPausedRef.current = true;
            setPollPausedMsg(`${err.message} — polling paused. Click API key to update.`);
          } else if (err.rateLimited) {
            pollBackoffUntilRef.current = Date.now() + 120_000;
            showToast('err', 'Torn API rate limit reached — pausing 2m.');
          }
          setAuthError(err.message);
        } else {
          setAuthError(err instanceof Error ? err.message : 'Could not reach Torn API');
        }
        return false;
      }
    },
    [applyUserProfile, showToast],
  );

  // Hydrate local-only settings, beta flag, browser-stored key, and record 1 anonymous page_view
  useEffect(() => {
    trackEvent('page_view');
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          hasSavedSettingsRef.current = true;
          const saved = parsed as Partial<PlannerSettings>;
          setSettings((prev) => ({
            ...prev,
            ...saved,
            cashOnHand: null,
            blacklistedOutboundItemIds: saved.blacklistedOutboundItemIds ?? [],
            returnBefore: { ...prev.returnBefore, ...(saved.returnBefore ?? {}) },
            enabledCategories: { ...prev.enabledCategories, ...(saved.enabledCategories ?? {}) },
          }));
        }
      }
    } catch {
      // ignore corrupted settings so beta flag and API key still hydrate
    }
    try {
      if (localStorage.getItem(BETA_STORAGE_KEY) === '1') setBetaEnabled(true);
    } catch {
      // ignore
    }
    try {
      const savedKey = localStorage.getItem(TORN_KEY_STORAGE_KEY);
      if (savedKey) {
        setApiKey(savedKey);
        void refreshTornProfile(savedKey);
      }
    } catch {
      // ignore
    }
    try {
      const savedEtag = localStorage.getItem(FEED_ETAG_KEY);
      if (savedEtag) feedEtagRef.current = savedEtag;
      // Only hydrate cached feed if SSR initialItems were empty/fallback
      if (initialItems.length === 0) {
        const cached = localStorage.getItem(FEED_CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as { items?: TravelMarketItem[]; foreignCatalog?: ForeignSellCatalogItem[]; bctPrice?: number };
          if (Array.isArray(parsed.items) && parsed.items.length > 0) {
            setItems(parsed.items);
            if (parsed.foreignCatalog) setForeignCatalog(parsed.foreignCatalog);
            if (parsed.bctPrice) setBctPrice(parsed.bctPrice);
          }
        }
      }
    } catch {
      // ignore
    }
    // Import shareable #tt3=... / #tt2=... settings hash (never contains API keys or wallet cash)
    try {
      const hash = window.location.hash;
      const match = /^#(tt[23]=[A-Za-z0-9_-]+)$/.exec(hash);
      if (match) {
        const code = match[1].replace('=', ':');
        const patch = decodeSettingsCode(code);
        setSettings((prev) => ({
          ...prev,
          ...patch,
          cashOnHand: null,
          returnBefore: patch.returnBefore ? { ...prev.returnBefore, ...patch.returnBefore } : prev.returnBefore,
          enabledCategories: patch.enabledCategories ? { ...prev.enabledCategories, ...patch.enabledCategories } : prev.enabledCategories,
        }));
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        showToast('ok', 'Shared route settings loaded.');
      }
    } catch {
      // ignore invalid hash
    }
  }, [initialItems.length, refreshTornProfile, showToast]);

  // Ctrl+K / Cmd+K Command Palette shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleBeta = useCallback(() => {
    setBetaEnabled((prev) => {
      const next = !prev;
      trackEvent('beta_toggle', next ? 'on' : 'off');
      try {
        localStorage.setItem(BETA_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const fetchMarket = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (feedEtagRef.current) headers['If-None-Match'] = feedEtagRef.current;
      const res = await fetch('/api/market', { cache: 'no-store', headers });
      if (res.status === 304) {
        lastFetchRef.current = Date.now();
        return;
      }
      if (!res.ok) return;
      const etag = res.headers.get('etag');
      const json = (await res.json()) as {
        items?: TravelMarketItem[];
        foreignCatalog?: ForeignSellCatalogItem[];
        demandHourProfile?: DemandHourProfileMap | null;
        demandDowHourProfile?: DemandDowHourProfile | null;
        bctPrice?: number;
        source?: 'supabase' | 'live-fallback';
        fetchedAtIso?: string;
      };
      if (json.items) {
        setItems(json.items);
        if (json.foreignCatalog) setForeignCatalog(json.foreignCatalog);
        if (json.demandHourProfile !== undefined) setDemandProfile(json.demandHourProfile);
        if (json.demandDowHourProfile !== undefined) setDemandDowProfile(json.demandDowHourProfile);
        if (json.bctPrice) setBctPrice(json.bctPrice);
        if (json.source) setFeedSource(json.source);
        const ts = json.fetchedAtIso ?? new Date().toISOString();
        setFetchedAtIso(ts);
        lastFetchRef.current = Date.parse(ts);
        if (etag) {
          feedEtagRef.current = etag;
          try {
            localStorage.setItem(FEED_ETAG_KEY, etag);
            localStorage.setItem(
              FEED_CACHE_KEY,
              JSON.stringify({ items: json.items, foreignCatalog: json.foreignCatalog ?? [], bctPrice: json.bctPrice }),
            );
          } catch {
            // ignore quota errors
          }
        }
      }
    } catch {
      // quiet retry on next visible poll
    }
  }, []);

  // Auto-refresh ONLY when user tab is active / visible / focused (no manual Refresh button)
  useEffect(() => {
    const maybeRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastFetchRef.current >= 20_000) {
        void fetchMarket();
        if (apiKey) void refreshTornProfile(apiKey);
      }
    };

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchMarket();
        if (apiKey) void refreshTornProfile(apiKey);
      }
    }, AUTO_POLL_MS);

    document.addEventListener('visibilitychange', maybeRefresh);
    window.addEventListener('focus', maybeRefresh);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', maybeRefresh);
      window.removeEventListener('focus', maybeRefresh);
    };
  }, [apiKey, fetchMarket, refreshTornProfile]);

  const updateSettings = useCallback((patch: Partial<PlannerSettings>) => {
    setSettings((prev) => {
      const next: PlannerSettings = { ...prev, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, cashOnHand: null }));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const handleConnectKey = useCallback(
    async (rawKey: string) => {
      setConnecting(true);
      setAuthError(null);
      try {
        const res = await fetchTornUserSnapshotClient(rawKey);
        try {
          localStorage.setItem(TORN_KEY_STORAGE_KEY, rawKey);
        } catch {
          // ignore
        }
        pollPausedRef.current = false;
        pollBackoffUntilRef.current = 0;
        setPollPausedMsg(null);
        profileAutoAppliedRef.current = false;
        setApiKey(rawKey);
        applyUserProfile(res.status);
        setShowKeyModal(false);
        trackEvent('key_connected', res.accessLevel);
        showToast('ok', `Connected (${res.accessType}).`);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Could not verify API key');
      } finally {
        setConnecting(false);
      }
    },
    [applyUserProfile, showToast],
  );

  const handleDisconnect = useCallback(() => {
    try {
      localStorage.removeItem(TORN_KEY_STORAGE_KEY);
    } catch {
      // ignore
    }
    pollPausedRef.current = false;
    setPollPausedMsg(null);
    setApiKey(null);
    setUser(null);
    setAuthError(null);
    prevTravelStatusRef.current = null;
    profileAutoAppliedRef.current = false;
    listingsFetchedAtRef.current = 0;
    cityShopsFetchedAtRef.current = 0;
    pendingOutboundRefreshRef.current = false;
    setMarketListingsByItem({});
    setCityShopLiveStock(undefined);
    setShowKeyModal(false);
    trackEvent('key_removed');
    showToast('ok', 'API key removed from this browser.');
  }, [showToast]);

  const handleBlacklist = useCallback(
    (id: number) => {
      trackEvent('item_blacklist');
      setSettings((prev) => {
        if (prev.blacklistedItemIds.includes(id)) return prev;
        const next = { ...prev, blacklistedItemIds: [...prev.blacklistedItemIds, id] };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, cashOnHand: null }));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [],
  );

  const handleBlacklistOutbound = useCallback(
    (id: number) => {
      trackEvent('item_blacklist', 'outbound');
      setSettings((prev) => {
        const cur = prev.blacklistedOutboundItemIds ?? [];
        if (cur.includes(id)) return prev;
        const next = { ...prev, blacklistedOutboundItemIds: [...cur, id] };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, cashOnHand: null }));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [],
  );

  const handlePriceSourceChange = useCallback(
    (priceSource: PlannerSettings['priceSource']) => updateSettings({ priceSource }),
    [updateSettings],
  );

  const handleSaveOverrides = useCallback(
    (priceOverrides: PlannerSettings['priceOverrides']) => {
      updateSettings({ priceOverrides });
      showToast('ok', 'Price preferences saved.');
    },
    [updateSettings, showToast],
  );

  const connected = Boolean(apiKey && user);

  // Polite, strictly gated live City Shop + Item Market listing poll:
  // ONLY runs when BETA is ON, user has an API key, user is in Torn (never flying/abroad/returning),
  // and the browser tab is active/visible. Also refreshes immediately when returning from a Torn redirect link.
  useEffect(() => {
    const inTorn = user?.currentTravel.status === 'in_torn';
    if (!betaEnabled || !connected || !apiKey || !inTorn || pollPausedRef.current) return;

    const controller = new AbortController();
    let cancelled = false;
    const cityOnly = settings.outboundCityOnly ?? true;
    const includeWeapons = settings.outboundIncludeWeapons ?? false;

    const pollCityShops = async (force = false) => {
      if (cancelled || document.visibilityState !== 'visible') return false;
      if (pollPausedRef.current || Date.now() < pollBackoffUntilRef.current) return false;
      if (!force && Date.now() - cityShopsFetchedAtRef.current < CITY_SHOPS_TTL_MS) return false;
      cityShopsFetchedAtRef.current = Date.now();
      try {
        const stockMap = await fetchCityShopsLiveClient(apiKey, controller.signal);
        if (!cancelled) {
          setCityShopLiveStock(stockMap);
          return true;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return false;
        if (err instanceof TornApiError) {
          if (err.fatalKey) {
            pollPausedRef.current = true;
            setPollPausedMsg(`${err.message} — polling paused. Click API key to update.`);
          } else if (err.rateLimited) {
            pollBackoffUntilRef.current = Date.now() + 120_000;
          }
        }
      }
      return false;
    };

    const pollListings = async (force = false) => {
      if (cityOnly) return false;
      if (cancelled || document.visibilityState !== 'visible') return false;
      if (pollPausedRef.current || Date.now() < pollBackoffUntilRef.current) return false;
      if (!force && Date.now() - listingsFetchedAtRef.current < EQUIP_LISTINGS_TTL_MS) return false;

      const blacklistedOut = new Set<number>(settings.blacklistedOutboundItemIds ?? []);
      const disabledIds = new Set<number>(settings.disabledItemIds);
      const bestMargin = new Map<number, number>();
      for (const f of foreignCatalog) {
        if (!includeWeapons && f.shop_name === 'Arms Dealer') continue;
        if (!settings.enabledCategories[f.category]) continue;
        if (blacklistedOut.has(f.item_id) || disabledIds.has(f.item_id)) continue;
        const sell = f.is_black_market && f.live_cost && f.live_cost > 0 ? f.live_cost : f.static_sell_price;
        const lowRef = Math.min(
          f.market_price && f.market_price > 0 ? f.market_price : Infinity,
          f.lowest_price && f.lowest_price > 0 ? f.lowest_price : Infinity,
        );
        if (!Number.isFinite(lowRef) || lowRef >= sell) continue;
        const margin = sell - lowRef;
        if ((bestMargin.get(f.item_id) ?? -Infinity) < margin) bestMargin.set(f.item_id, margin);
      }

      const targets = [...bestMargin.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, EQUIP_LISTINGS_MAX_ITEMS)
        .map(([id]) => id);

      if (targets.length === 0) return false;
      listingsFetchedAtRef.current = Date.now();
      const updates: Record<number, MarketListing[]> = {};

      for (const itemId of targets) {
        if (cancelled || document.visibilityState !== 'visible') break;
        try {
          updates[itemId] = await fetchItemMarketListingsClient(apiKey, itemId, controller.signal);
          await new Promise((resolve) => setTimeout(resolve, 150));
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return false;
          if (err instanceof TornApiError) {
            if (err.fatalKey) {
              pollPausedRef.current = true;
              setPollPausedMsg(`${err.message} — polling paused. Click API key to update.`);
              return false;
            }
            if (err.rateLimited) {
              pollBackoffUntilRef.current = Date.now() + 120_000;
              return false;
            }
          }
          break;
        }
      }

      if (!cancelled && Object.keys(updates).length > 0) {
        setMarketListingsByItem((prev) => ({ ...prev, ...updates }));
        return true;
      }
      return false;
    };

    const runCycle = async (forceReturn = false) => {
      const [cityOk, mktOk] = await Promise.all([pollCityShops(forceReturn), pollListings(forceReturn)]);
      if (forceReturn && !cancelled && (cityOk || mktOk)) {
        showToast('ok', 'Live Torn stock & prices refreshed.');
      }
    };

    void runCycle(false);
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return;
      const shouldForce =
        pendingOutboundRefreshRef.current &&
        Date.now() - lastReturnRefreshRef.current >= RETURN_REFRESH_DEBOUNCE_MS;
      if (shouldForce) {
        pendingOutboundRefreshRef.current = false;
        lastReturnRefreshRef.current = Date.now();
        void refreshTornProfile(apiKey);
        void fetchMarket();
        void runCycle(true);
      } else {
        void runCycle(false);
      }
    };
    const interval = setInterval(() => void runCycle(false), CITY_SHOPS_TTL_MS);
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [
    betaEnabled,
    connected,
    apiKey,
    user?.currentTravel.status,
    foreignCatalog,
    settings.outboundCityOnly,
    settings.outboundIncludeWeapons,
    settings.enabledCategories,
    settings.blacklistedOutboundItemIds,
    settings.disabledItemIds,
    refreshTornProfile,
    fetchMarket,
    showToast,
  ]);

  const effectiveCurrentTravel = useMemo<CurrentTravelState | null>(() => {
    const source = connected && user ? user.currentTravel : manualTravel;
    if (!source || source.status === 'in_torn') return null;
    if (source.arrivesAtIso) {
      const secs = Math.max(0, Math.floor((Date.parse(source.arrivesAtIso) - minuteBucket) / 1000));
      if (secs <= 0 && source.status === 'returning') return null;
      if (secs <= 0 && source.status === 'flying_to') {
        return { ...source, status: 'in_abroad', timeLeftMinutes: 0 };
      }
      return { ...source, timeLeftMinutes: Math.max(1, Math.ceil(secs / 60)) };
    }
    if (
      connected &&
      user &&
      !user.hasExactTimer &&
      (source.status === 'flying_to' || source.status === 'returning')
    ) {
      return { ...source, timeLeftMinutes: Math.max(1, publicEtaMinutes) };
    }
    return source;
  }, [connected, user, manualTravel, publicEtaMinutes, minuteBucket]);

  const effectiveSettings = useMemo<PlannerSettings>(
    () => ({
      ...settings,
      // In non-BETA mode, only "Fly with cash" is exposed — never silently cap by hidden Torn buy budget.
      maxCashPerTrip: betaEnabled ? settings.maxCashPerTrip : (settings.maxCarryFlightCash ?? null),
      cashOnHand: connected && user?.moneyOnHand !== undefined ? user.moneyOnHand : null,
    }),
    [settings, betaEnabled, connected, user?.moneyOnHand],
  );

  const plannerOptions = useMemo<PlannerOptions>(
    () => ({
      currentTravel: effectiveCurrentTravel,
      bctPrice,
      demandHourProfile: demandProfile,
      demandDowHourProfile: demandDowProfile,
      timing: connected ? (user?.timing ?? null) : null,
      ...(betaEnabled
        ? {
            foreignCatalog,
            outboundBuySource,
            respectCityBuyCap,
            carriedBagItems: connected ? user?.bagItems : undefined,
            marketListingsByItem:
              connected && user?.currentTravel.status === 'in_torn' ? marketListingsByItem : undefined,
            cityShopLiveStock:
              connected && user?.currentTravel.status === 'in_torn' ? cityShopLiveStock : undefined,
          }
        : {}),
    }),
    [
      effectiveCurrentTravel,
      bctPrice,
      demandProfile,
      demandDowProfile,
      connected,
      user?.timing,
      user?.bagItems,
      user?.currentTravel.status,
      betaEnabled,
      foreignCatalog,
      outboundBuySource,
      respectCityBuyCap,
      marketListingsByItem,
      cityShopLiveStock,
    ],
  );

  const { plan } = usePlannerWorker(items, effectiveSettings, minuteBucket, plannerOptions);

  const commandActions = useMemo<CommandAction[]>(
    () => [
      { id: 'toggle-beta', label: `Switch BETA two-way ${betaEnabled ? 'OFF' : 'ON'}`, hint: 'Mode', run: toggleBeta },
      {
        id: 'copy-share',
        label: 'Copy shareable #tt3 settings link',
        hint: 'Zero keys',
        run: () => {
          const code = encodeSettingsCode(settings).replace(':', '=');
          const url = `${window.location.origin}${window.location.pathname}#${code}`;
          void navigator.clipboard.writeText(url).then(() => showToast('ok', 'Share link copied (no API key included).'));
        },
      },
      { id: 'userscript', label: 'Open Userscript & Torn PDA installer', hint: '/userscript', href: '/userscript' },
      { id: 'api-key', label: connected ? 'Manage Torn API key' : 'Connect Torn API key', hint: 'Local only', run: () => setShowKeyModal(true) },
      { id: 'reset-bl', label: 'Reset item blacklists', run: () => updateSettings({ blacklistedItemIds: [], blacklistedOutboundItemIds: [] }) },
    ],
    [betaEnabled, toggleBeta, settings, showToast, connected, updateSettings],
  );

  // Record pending local trip intent when airborne or just landed abroad (diffed on return flight)
  useEffect(() => {
    if (!connected || !user || !Array.isArray(user.bagItemIds)) return;
    const status = user.currentTravel.status;
    if ((status !== 'flying_to' && status !== 'in_abroad') || !user.currentTravel.countryCode) return;
    const existing = loadPendingTripIntent();
    if (existing && existing.countryCode === user.currentTravel.countryCode) return;

    const cc = user.currentTravel.countryCode;
    const primaryClassic = plan.trips.find((t) => t.countryCode === cc);
    const suggestedItemId = primaryClassic?.items[0]?.itemId;
    if (!suggestedItemId) return;

    savePendingTripIntent({
      countryCode: cc,
      suggestedItemId,
      predictedStock: primaryClassic?.predictedStockOnLanding ?? null,
      dataAgeMin: primaryClassic?.dataAgeMinutes ?? null,
      plannerMode: betaEnabled ? 'beta' : 'classic',
      travelMethod: settings.travelMethod,
      preTripItemIds: user.bagItemIds,
      startedAtMs: Date.now(),
    });
  }, [connected, user, plan.trips, betaEnabled, settings.travelMethod]);

  const publicFlightNoTimer = Boolean(
    connected &&
      user &&
      !user.hasExactTimer &&
      (user.currentTravel.status === 'flying_to' || user.currentTravel.status === 'returning'),
  );
  const publicFlightLabel =
    user?.currentTravel.status === 'returning'
      ? 'Returning to Torn'
      : user?.destination
        ? `Flying to ${user.destination}`
        : 'In flight';

  const staleAgeMin = Math.floor((minuteBucket - Date.parse(fetchedAtIso)) / 60_000);
  const isFeedStale = staleAgeMin >= STALE_DATA_MS / 60_000;
  const userInitial = user?.name?.trim()?.[0]?.toUpperCase() || 'T';

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0e]">
      <header className="sticky top-0 z-30 border-b border-[#20242c] bg-[#0b0c0e]">
        <div className="mx-auto flex h-[52px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link
              href="/"
              className="text-[15px] font-semibold tracking-tight text-[#eceef2] transition hover:opacity-85"
            >
              torn<span className="text-[#4c5463]">.</span>travel
            </Link>
            <button
              type="button"
              role="switch"
              aria-checked={betaEnabled}
              onClick={toggleBeta}
              title="Toggle BETA two-way trading (sell abroad + return load)"
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition ${
                betaEnabled
                  ? 'border-[#fbbf24]/50 bg-[#fbbf24]/15 text-[#fbbf24]'
                  : 'border-[#282d38] bg-[#16191f] text-[#7c8596] hover:border-[#3d4452] hover:text-[#eceef2]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full transition ${
                  betaEnabled ? 'bg-[#fbbf24]' : 'bg-[#4c5463]'
                }`}
              />
              BETA
            </button>
            <LiveAge fetchedAtIso={fetchedAtIso} feedSource={feedSource} />
          </div>

          {connected && user && (
            <LiveUserStatus user={user} publicEtaMinutes={publicEtaMinutes} />
          )}

          <div className="flex items-center gap-2 text-[12px] sm:gap-2.5">
            <LiveClock
              timeDisplay={settings.timeDisplay}
              clockFormat={settings.clockFormat}
              fallbackIso={initialFetchedAtIso}
            />
            <button
              type="button"
              onClick={() => setShowPalette(true)}
              title="Quick commands (Ctrl+K)"
              aria-label="Open quick command palette"
              className="hidden items-center gap-1 rounded border border-[#20242c] bg-[#111317] px-2 py-1.5 text-[11px] text-[#7c8596] transition hover:border-[#3d4452] hover:text-[#eceef2] sm:flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="font-mono-num">⌘K</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDonateModal(true)}
              aria-label="Donate to support torn.travel"
              title="Send Xanax or any item to Lithium69 [3815420]"
              className="flex items-center gap-1.5 rounded border border-[#4a3a18] bg-[#1b160c] px-2.5 py-1.5 text-[12px] font-medium text-[#fbbf24] transition hover:border-[#fbbf24]/70 hover:text-[#fde68a]"
            >
              <Heart className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Donate</span>
            </button>
            <button
              type="button"
              onClick={() => setShowKeyModal(true)}
              aria-label={connected ? `Profile (${user?.name ?? 'connected'})` : 'Connect Torn API key'}
              title={connected ? `${user?.name ?? 'Profile'} · click to edit API key` : 'Connect Torn API key'}
              className={
                connected
                  ? 'relative flex h-8 w-8 items-center justify-center rounded-full border border-[#4ade80]/50 bg-[#142019] text-[13px] font-semibold text-[#4ade80] transition hover:border-[#4ade80]'
                  : 'flex items-center gap-1.5 rounded border border-[#20242c] bg-[#111317] px-2.5 py-1.5 text-[#9aa3b2] transition hover:border-[#3d4452] hover:text-[#eceef2]'
              }
            >
              {connected ? (
                <>
                  {user?.profileImageUrl && !avatarFailed ? (
                    <img
                      src={user.profileImageUrl}
                      alt={user.name}
                      width={32}
                      height={32}
                      loading="eager"
                      decoding="async"
                      onError={() => setAvatarFailed(true)}
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <span>{userInitial}</span>
                  )}
                  {user?.isTraveling ? (
                    <span
                      aria-label="In flight"
                      className="absolute -right-1 -bottom-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#0b0c0e] bg-[#162032] text-[#93c5fd]"
                    >
                      <Plane className="h-2.5 w-2.5" />
                    </span>
                  ) : (
                    <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0b0c0e] bg-[#4ade80]" />
                  )}
                </>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>API key</span>
                </>
              )}
            </button>
          </div>
        </div>

        {connected && user && (
          <div className="border-t border-[#1c2027] px-4 py-1.5 md:hidden">
            <LiveUserStatus user={user} publicEtaMinutes={publicEtaMinutes} compact />
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-3 py-4 sm:space-y-5 sm:px-6 sm:py-5">
        {(isFeedStale || pollPausedMsg) && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#4a3a18] bg-[#1b160c] px-4 py-2.5 text-[12px] text-[#fbbf24]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {pollPausedMsg ||
                `Stock feed delayed (${staleAgeMin}m old) — double-check live stock in Torn before flying.`}
            </span>
          </div>
        )}

        {connected && typeof user?.level === 'number' && user.level < 15 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#3b3355] bg-[#161424] px-4 py-2.5 text-[12px] text-[#c4b5fd]">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              You&apos;re level <strong className="font-mono-num text-[#eceef2]">{user.level}</strong> — traveling unlocks at{' '}
              <strong className="text-[#eceef2]">Level 15</strong>. You can still explore routes and plan ahead freely.
            </span>
          </div>
        )}

        {plan.trips[0]?.isCurrentTrip && (
          <LandingCompanionCard trip={plan.trips[0]} arrivesAtIso={effectiveCurrentTravel?.arrivesAtIso} />
        )}

        <TravelPlanView
          plan={plan}
          settings={effectiveSettings}
          hasActiveFlight={Boolean(effectiveCurrentTravel && effectiveCurrentTravel.status !== 'in_torn')}
          betaMode={betaEnabled}
          outboundBuySource={outboundBuySource}
          respectCityBuyCap={respectCityBuyCap}
          liquidityFilter={liquidityFilter}
          onLiquidityFilterChange={setLiquidityFilter}
          onSelectTrip={setSelectedTrip}
          onOutboundSourceChange={setOutboundBuySource}
          onOutboundLinkClick={() => {
            pendingOutboundRefreshRef.current = true;
          }}
          onToggleCityCap={() => setRespectCityBuyCap((v) => !v)}
          onToggleOption={updateSettings}
          onBlacklist={handleBlacklist}
          onBlacklistOutbound={handleBlacklistOutbound}
        />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[335px_1fr_390px]">
          <SettingsPanel
            settings={effectiveSettings}
            onChange={updateSettings}
            bctPrice={bctPrice}
            connected={connected}
            betaMode={betaEnabled}
            accessLevel={user?.accessLevel}
            apiCashOnHand={user?.moneyOnHand}
            timing={connected ? (user?.timing ?? null) : null}
            publicFlightNoTimer={publicFlightNoTimer}
            publicFlightLabel={publicFlightLabel}
            publicEtaMinutes={publicEtaMinutes}
            onPublicEtaChange={setPublicEtaMinutes}
            manualTravel={manualTravel}
            onManualTravelChange={setManualTravel}
          />
          <FiltersPanel
            items={items}
            foreignCatalog={foreignCatalog}
            settings={settings}
            onChange={updateSettings}
          />
          <ItemsPanel
            items={items}
            evaluated={plan.evaluatedItems}
            priceSource={settings.priceSource}
            applyMarketTax={settings.applyMarketTax}
            priceOverrides={settings.priceOverrides}
            onPriceSourceChange={handlePriceSourceChange}
            onSaveOverrides={handleSaveOverrides}
            onBlacklist={handleBlacklist}
          />
        </div>
      </main>

      <SiteFooter />
      <PrivacyBanner
        onTelemetryChange={(enabled) =>
          showToast('ok', enabled ? 'Anonymous telemetry enabled.' : 'Anonymous telemetry turned off.')
        }
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-16 right-4 z-50 flex items-center gap-2 rounded-lg border px-3.5 py-2 text-[12px] shadow-xl ${
            toast.kind === 'ok'
              ? 'border-[#1f3328] bg-[#0f1a14] text-[#86efac]'
              : 'border-[#4a2020] bg-[#1a0f0f] text-[#fca5a5]'
          }`}
        >
          {toast.kind === 'ok' ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-[#4ade80]" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5 text-[#f87171]" />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="ml-1 opacity-70 hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {showDonateModal && <DonateModal onClose={() => setShowDonateModal(false)} />}

      {selectedTrip && (
        <TripInspectorDrawer
          trip={selectedTrip}
          settings={effectiveSettings}
          eventNotice={plan.eventNotice}
          betaMode={betaEnabled}
          onBlacklist={handleBlacklist}
          onBlacklistOutbound={handleBlacklistOutbound}
          onClose={() => setSelectedTrip(null)}
        />
      )}

      <CommandPalette open={showPalette} actions={commandActions} onClose={() => setShowPalette(false)} />

      {showKeyModal && (
        <ApiKeyModal
          connected={connected}
          user={user}
          activeTier={user?.accessLevel}
          connecting={connecting}
          authError={authError}
          onConnect={handleConnectKey}
          onDisconnect={handleDisconnect}
          onClose={() => setShowKeyModal(false)}
        />
      )}
    </div>
  );
}
