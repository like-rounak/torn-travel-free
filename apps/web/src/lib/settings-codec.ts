import { COUNTRY_CODES, DEFAULT_PLANNER_SETTINGS, type CountryCode, type PlannerSettings } from '@torn-travel/core';

const PREFIX = 'tt2:';
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_COUNTRIES = new Set<string>(COUNTRY_CODES);
const VALID_TRAVEL_METHODS = new Set(['standard', 'airstrip', 'private', 'business']);
const VALID_SPECIALS = new Set(['none', 'flowers', 'plushies']);
const VALID_BAG_MODES = new Set(['mixed', 'single']);
const VALID_TIME_DISPLAY = new Set(['local', 'tct']);
const VALID_CLOCK_FORMAT = new Set(['12h', '24h']);
const VALID_END_LOC = new Set(['torn', 'abroad']);
const VALID_PRICE_SOURCES = new Set(['auto', 'city_shop', 'flightclub', 'trader_price', 'bazaar_average', 'market_price', 'lowest_price']);
const VALID_DEPARTURE = new Set(['now', 'custom']);
const VALID_CATS = ['plushie', 'flower', 'drug', 'contraband', 'other'] as const;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function toIntArray(v: unknown, maxLen = 500): number[] | null {
  if (!Array.isArray(v)) return null;
  const out: number[] = [];
  for (const x of v.slice(0, maxLen)) {
    if (typeof x === 'number' && Number.isInteger(x) && x > 0 && x < 100_000) out.push(x);
  }
  return out;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes only settings that differ from defaults into a compact copy/paste code.
 * Never includes the user's Torn API key or transient wallet cash.
 */
export function encodeSettingsCode(settings: PlannerSettings): string {
  const diff: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_PLANNER_SETTINGS) as Array<keyof PlannerSettings>) {
    if (key === 'cashOnHand') continue;
    const cur = settings[key];
    const def = DEFAULT_PLANNER_SETTINGS[key];
    if (JSON.stringify(cur) !== JSON.stringify(def)) {
      diff[key] = cur;
    }
  }
  return `${PREFIX}${toBase64Url(JSON.stringify(diff))}`;
}

export function decodeSettingsCode(input: string): Partial<PlannerSettings> {
  const trimmed = input.trim();
  if (trimmed.length > 16_384) throw new Error('Settings code is too large.');
  const payload = trimmed.startsWith(PREFIX) ? trimmed.slice(PREFIX.length) : trimmed;
  if (!payload) throw new Error('Paste a settings code first.');
  const raw = trimmed.startsWith('{') ? trimmed : fromBase64Url(payload);
  const parsed = JSON.parse(raw) as unknown;
  if (!isPlainObject(parsed)) {
    throw new Error('Invalid settings code.');
  }
  const safe: Partial<PlannerSettings> = {};

  for (const [k, v] of Object.entries(parsed)) {
    if (FORBIDDEN_KEYS.has(k) || k === 'cashOnHand') continue;
    switch (k) {
      case 'timeDisplay':
        if (typeof v === 'string' && VALID_TIME_DISPLAY.has(v)) safe.timeDisplay = v as PlannerSettings['timeDisplay'];
        break;
      case 'clockFormat':
        if (typeof v === 'string' && VALID_CLOCK_FORMAT.has(v)) safe.clockFormat = v as PlannerSettings['clockFormat'];
        break;
      case 'capacity':
        if (typeof v === 'number' && Number.isFinite(v)) safe.capacity = Math.max(1, Math.min(100, Math.floor(v)));
        break;
      case 'companySpecial':
        if (typeof v === 'string' && VALID_SPECIALS.has(v)) safe.companySpecial = v as PlannerSettings['companySpecial'];
        break;
      case 'bagMode':
        if (typeof v === 'string' && VALID_BAG_MODES.has(v)) safe.bagMode = v as PlannerSettings['bagMode'];
        break;
      case 'travelMethod':
        if (typeof v === 'string' && VALID_TRAVEL_METHODS.has(v)) safe.travelMethod = v as PlannerSettings['travelMethod'];
        break;
      case 'mailingBook':
      case 'applyMarketTax':
      case 'deductBctCost':
      case 'respectAbroadStock':
      case 'allowPausesForRestock':
      case 'rehabTrip':
      case 'showStockPrediction':
      case 'showAlternativeItem':
      case 'outboundCityOnly':
      case 'outboundIncludeWeapons':
        if (typeof v === 'boolean') safe[k] = v;
        break;
      case 'priceSource':
        if (typeof v === 'string' && VALID_PRICE_SOURCES.has(v)) safe.priceSource = v as PlannerSettings['priceSource'];
        break;
      case 'departureMode':
        if (typeof v === 'string' && VALID_DEPARTURE.has(v)) safe.departureMode = v as PlannerSettings['departureMode'];
        break;
      case 'startTimeIso':
      case 'endTimeIso':
        if (v === null || (typeof v === 'string' && Number.isFinite(Date.parse(v)))) safe[k] = v;
        break;
      case 'transferMinutes':
        if (typeof v === 'number' && Number.isFinite(v)) safe.transferMinutes = Math.max(0, Math.min(60, Math.floor(v)));
        break;
      case 'autoShiftHours':
        if (typeof v === 'number' && Number.isFinite(v)) safe.autoShiftHours = Math.max(1, Math.min(72, Math.floor(v)));
        break;
      case 'preferredEndLocation':
        if (typeof v === 'string' && VALID_END_LOC.has(v)) safe.preferredEndLocation = v as PlannerSettings['preferredEndLocation'];
        break;
      case 'minStockProbability':
        if (typeof v === 'number' && Number.isFinite(v)) safe.minStockProbability = Math.max(0, Math.min(1, v));
        break;
      case 'minStockOnLanding':
        if (typeof v === 'number' && Number.isFinite(v)) safe.minStockOnLanding = Math.max(0, Math.min(50_000, Math.floor(v)));
        break;
      case 'wasteEnergyLimit':
      case 'wasteNerveLimit':
      case 'maxCashPerTrip':
      case 'maxCarryFlightCash':
        if (v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0)) safe[k] = v;
        break;
      case 'enabledCountries':
        if (Array.isArray(v)) {
          safe.enabledCountries = v.filter((c): c is CountryCode => typeof c === 'string' && VALID_COUNTRIES.has(c));
        }
        break;
      case 'disabledItemIds':
      case 'blacklistedItemIds':
      case 'blacklistedOutboundItemIds': {
        const arr = toIntArray(v);
        if (arr) safe[k] = arr;
        break;
      }
      case 'enabledCategories':
        if (isPlainObject(v)) {
          const cats = { ...DEFAULT_PLANNER_SETTINGS.enabledCategories };
          for (const c of VALID_CATS) {
            if (typeof v[c] === 'boolean') cats[c] = v[c];
          }
          safe.enabledCategories = cats;
        }
        break;
      case 'returnBefore':
        if (isPlainObject(v)) {
          const rb = { ...DEFAULT_PLANNER_SETTINGS.returnBefore };
          for (const rk of ['drug', 'medical', 'booster', 'oc', 'rankedWar'] as const) {
            const rule = v[rk];
            if (isPlainObject(rule) && typeof rule.enabled === 'boolean' && typeof rule.leewayMinutes === 'number' && Number.isFinite(rule.leewayMinutes)) {
              rb[rk] = { enabled: rule.enabled, leewayMinutes: Math.max(-180, Math.min(180, Math.floor(rule.leewayMinutes))) };
            }
          }
          safe.returnBefore = rb;
        }
        break;
      case 'priceOverrides':
        if (isPlainObject(v)) {
          const out: PlannerSettings['priceOverrides'] = {};
          for (const [idStr, ov] of Object.entries(v).slice(0, 500)) {
            if (FORBIDDEN_KEYS.has(idStr) || !/^\d+$/.test(idStr) || !isPlainObject(ov)) continue;
            const id = Number(idStr);
            if (!Number.isInteger(id) || id <= 0 || id >= 100_000) continue;
            const entry: PlannerSettings['priceOverrides'][number] = {};
            if (typeof ov.cost === 'number' && Number.isFinite(ov.cost) && ov.cost >= 0) entry.cost = Math.round(ov.cost);
            if (typeof ov.sellPrice === 'number' && Number.isFinite(ov.sellPrice) && ov.sellPrice >= 0) entry.sellPrice = Math.round(ov.sellPrice);
            if (typeof ov.sellSource === 'string' && VALID_PRICE_SOURCES.has(ov.sellSource)) entry.sellSource = ov.sellSource as PlannerSettings['priceSource'];
            if (Object.keys(entry).length > 0) out[id] = entry;
          }
          safe.priceOverrides = out;
        }
        break;
      default:
        break;
    }
  }
  return safe;
}
