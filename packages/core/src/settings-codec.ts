import { COUNTRY_CODES, DEFAULT_PLANNER_SETTINGS } from './constants.js';
import type {
  CompanySpecial,
  CountryCode,
  ItemCategory,
  PlannerSettings,
  PriceOverride,
  PriceSource,
  ReturnBeforeKey,
  TravelMethod,
} from './types.js';

const MAX_CODE_LENGTH = 16_384;
const MAX_ARRAY_ITEMS = 500;
const MAX_OVERRIDES = 400;
const MAX_PARSED_CASH = 1_000_000_000_000;

const VALID_COUNTRIES = new Set<string>(COUNTRY_CODES);
const VALID_METHODS = new Set<TravelMethod>(['standard', 'airstrip', 'private', 'business']);
const VALID_SPECIALS = new Set<CompanySpecial>(['none', 'flowers', 'plushies']);
const VALID_PRICE_SOURCES = new Set<PriceSource>([
  'auto',
  'city_shop',
  'flightclub',
  'trader_price',
  'bazaar_average',
  'market_price',
  'lowest_price',
]);
const VALID_CATEGORIES: ItemCategory[] = ['plushie', 'flower', 'drug', 'contraband', 'other'];
const VALID_RETURN_KEYS: ReturnBeforeKey[] = ['drug', 'medical', 'booster', 'oc', 'rankedWar'];

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function clampInt(v: unknown, min: number, max: number): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(min, Math.min(max, Math.round(v)));
}

function cleanIdList(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: number[] = [];
  for (const el of v.slice(0, MAX_ARRAY_ITEMS)) {
    if (typeof el !== 'number' || !Number.isInteger(el) || el < 1 || el > 99_999) continue;
    if (!out.includes(el)) out.push(el);
  }
  return out;
}

/**
 * Parses user-typed Torn cash amounts like `10k`, `100k`, `1m`, `1.5m`, `2b`,
 * `100000`, `$1,500,000`, `0`, or `inf`/`∞` (unlimited = `null`).
 */
export function parseCashInput(raw: string): { ok: true; value: number | null } | { ok: false } {
  const cleaned = raw.trim().toLowerCase().replace(/[$,_\s]/g, '');
  if (
    cleaned === '' ||
    cleaned === '∞' ||
    cleaned === 'inf' ||
    cleaned === 'infinity' ||
    cleaned === 'unlimited' ||
    cleaned === 'max' ||
    cleaned === 'none'
  ) {
    return { ok: true, value: null };
  }
  const match = /^(\d+(?:\.\d+)?)([kmb])?$/.exec(cleaned);
  if (!match) return { ok: false };
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 0) return { ok: false };
  const suffix = match[2];
  const mult = suffix === 'b' ? 1_000_000_000 : suffix === 'm' ? 1_000_000 : suffix === 'k' ? 1_000 : 1;
  const value = Math.round(num * mult);
  if (!Number.isFinite(value) || value < 0 || value > MAX_PARSED_CASH) return { ok: false };
  return { ok: true, value };
}

export function formatCashInputValue(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (value === 0) return '0';
  if (value >= 1_000_000_000 && value % 100_000_000 === 0) return `${value / 1_000_000_000}b`;
  if (value >= 1_000_000 && value % 100_000 === 0) return `${value / 1_000_000}m`;
  if (value >= 1_000 && value % 1_000 === 0) return `${value / 1_000}k`;
  return String(value);
}

/** Strict prototype-pollution-safe sanitizer shared across Web, `#tt3=` hash links, and Userscript. */
function sanitizeSettingsObject(parsed: Record<string, unknown>): Partial<PlannerSettings> {
  const out: Partial<PlannerSettings> = {};
  const keys = Object.keys(parsed).filter((k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype');

  for (const k of keys) {
    const val = parsed[k];
    switch (k) {
      case 'timeDisplay':
        if (val === 'local' || val === 'tct') out.timeDisplay = val;
        break;
      case 'clockFormat':
        if (val === '12h' || val === '24h') out.clockFormat = val;
        break;
      case 'bagMode':
        if (val === 'mixed' || val === 'single') out.bagMode = val;
        break;
      case 'departureMode':
        if (val === 'now' || val === 'custom') out.departureMode = val;
        break;
      case 'startTimeIso':
      case 'endTimeIso':
        if (val === null || (typeof val === 'string' && Number.isFinite(Date.parse(val)))) {
          out[k] = val;
        }
        break;
      case 'preferredEndLocation':
        if (val === 'torn' || val === 'abroad') out.preferredEndLocation = val;
        break;
      case 'travelMethod':
        if (typeof val === 'string' && VALID_METHODS.has(val as TravelMethod)) out.travelMethod = val as TravelMethod;
        break;
      case 'companySpecial':
        if (typeof val === 'string' && VALID_SPECIALS.has(val as CompanySpecial)) out.companySpecial = val as CompanySpecial;
        break;
      case 'priceSource':
        if (typeof val === 'string' && VALID_PRICE_SOURCES.has(val as PriceSource)) out.priceSource = val as PriceSource;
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
        if (typeof val === 'boolean') out[k] = val;
        break;
      case 'capacity': {
        const n = clampInt(val, 1, 100);
        if (n !== null) out.capacity = n;
        break;
      }
      case 'transferMinutes': {
        const n = clampInt(val, 0, 60);
        if (n !== null) out.transferMinutes = n;
        break;
      }
      case 'autoShiftHours': {
        const n = clampInt(val, 1, 72);
        if (n !== null) out.autoShiftHours = n;
        break;
      }
      case 'minStockOnLanding': {
        const n = clampInt(val, 0, 50_000);
        if (n !== null) out.minStockOnLanding = n;
        break;
      }
      case 'wasteEnergyLimit':
      case 'wasteNerveLimit': {
        if (val === null) out[k] = null;
        else {
          const n = clampInt(val, 0, 1000);
          if (n !== null) out[k] = n;
        }
        break;
      }
      case 'maxCashPerTrip':
      case 'maxCarryFlightCash': {
        if (val === null) out[k] = null;
        else {
          const n = clampInt(val, 0, MAX_PARSED_CASH);
          if (n !== null) out[k] = n;
        }
        break;
      }
      case 'enabledCountries': {
        if (Array.isArray(val)) {
          const list = val
            .slice(0, 20)
            .filter((c): c is CountryCode => typeof c === 'string' && VALID_COUNTRIES.has(c));
          out.enabledCountries = [...new Set(list)];
        }
        break;
      }
      case 'blacklistedItemIds':
      case 'blacklistedOutboundItemIds':
      case 'disabledItemIds': {
        const list = cleanIdList(val);
        if (list) out[k] = list;
        break;
      }
      case 'enabledCategories': {
        if (isPlainObject(val)) {
          const catOut = { ...DEFAULT_PLANNER_SETTINGS.enabledCategories };
          for (const cat of VALID_CATEGORIES) {
            if (typeof val[cat] === 'boolean') catOut[cat] = val[cat] as boolean;
          }
          out.enabledCategories = catOut;
        }
        break;
      }
      case 'returnBefore': {
        if (isPlainObject(val)) {
          const rbOut = { ...DEFAULT_PLANNER_SETTINGS.returnBefore };
          for (const rk of VALID_RETURN_KEYS) {
            const entry = val[rk];
            if (isPlainObject(entry) && typeof entry.enabled === 'boolean') {
              const leeway = clampInt(entry.leewayMinutes, -180, 180) ?? 0;
              rbOut[rk] = { enabled: entry.enabled, leewayMinutes: leeway };
            }
          }
          out.returnBefore = rbOut;
        }
        break;
      }
      case 'priceOverrides': {
        if (isPlainObject(val)) {
          const ovOut: Record<number, PriceOverride> = {};
          let count = 0;
          for (const [idStr, ov] of Object.entries(val)) {
            if (count >= MAX_OVERRIDES) break;
            if (!/^\d{1,6}$/.test(idStr) || !isPlainObject(ov)) continue;
            const id = Number(idStr);
            if (!Number.isInteger(id) || id <= 0) continue;
            const entry: PriceOverride = {};
            if (typeof ov.cost === 'number' && Number.isFinite(ov.cost) && ov.cost >= 0) {
              entry.cost = Math.round(ov.cost);
            }
            if (typeof ov.sellPrice === 'number' && Number.isFinite(ov.sellPrice) && ov.sellPrice >= 0) {
              entry.sellPrice = Math.round(ov.sellPrice);
            }
            if (typeof ov.sellSource === 'string' && VALID_PRICE_SOURCES.has(ov.sellSource as PriceSource)) {
              entry.sellSource = ov.sellSource as PriceSource;
            }
            if (Object.keys(entry).length > 0) {
              ovOut[id] = entry;
              count += 1;
            }
          }
          out.priceOverrides = ovOut;
        }
        break;
      }
      default:
        // Strictly ignore cashOnHand, API keys, and any unknown fields.
        break;
    }
  }
  return out;
}

/** Browser/Node safe base64url encoder for UTF-8 JSON payloads. */
function utf8ToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64u: string): string {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  const bin = atob(padded + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Encodes only diffs from defaults as a compact `tt3:...` portable string (zero keys/cashOnHand). */
export function encodeSettingsCode(settings: PlannerSettings, version: 'tt2' | 'tt3' = 'tt3'): string {
  const diff: Record<string, unknown> = {};
  const defaults = DEFAULT_PLANNER_SETTINGS as unknown as Record<string, unknown>;
  const current = settings as unknown as Record<string, unknown>;
  for (const key of Object.keys(defaults)) {
    if (key === 'cashOnHand' || key === 'startTimeIso' || key === 'endTimeIso') continue;
    const curVal = current[key];
    const defVal = defaults[key];
    if (JSON.stringify(curVal) !== JSON.stringify(defVal)) {
      diff[key] = curVal;
    }
  }
  return `${version}:${utf8ToBase64Url(JSON.stringify(diff))}`;
}

/** Decodes `tt3:...`, `tt2:...`, or raw JSON into strictly validated partial `PlannerSettings`. */
export function decodeSettingsCode(raw: string): Partial<PlannerSettings> {
  if (typeof raw !== 'string') throw new Error('Settings code must be text.');
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Paste a settings code first.');
  if (trimmed.length > MAX_CODE_LENGTH) throw new Error('Settings code is too large.');
  let jsonText = trimmed;
  if (trimmed.startsWith('tt3:') || trimmed.startsWith('tt2:')) {
    try {
      jsonText = base64UrlToUtf8(trimmed.slice(4));
    } catch {
      throw new Error('Invalid settings code encoding.');
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid settings JSON.');
  }
  if (!isPlainObject(parsed)) throw new Error('Settings code must decode to an object.');
  return sanitizeSettingsObject(parsed);
}
