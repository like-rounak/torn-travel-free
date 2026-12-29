import { COUNTRY_MAP, resolveCountryCode } from './constants.js';
import type {
  CompanySpecial,
  CountryCode,
  CurrentTravelState,
  TravelMethod,
  UserTravelStatus,
} from './types.js';

export function getOneWayFlightMinutes(
  countryCode: CountryCode,
  method: TravelMethod,
  mailingBook: boolean,
): number {
  const country = COUNTRY_MAP.get(countryCode);
  if (!country) throw new Error(`Unknown country code: ${countryCode}`);
  const base = country.flightMinutes[method];
  if (!mailingBook) return base;
  return Math.max(1, Math.round(base * 0.75));
}

export function extractDestinationFromStatus(description: string | null | undefined): string | null {
  if (!description) return null;
  const returningMatch = description.match(/Returning to Torn from\s+(.+)$/i);
  if (returningMatch) return returningMatch[1].trim();
  const fromToTornMatch = description.match(/Traveling from\s+(.+?)\s+to\s+Torn$/i);
  if (fromToTornMatch) return fromToTornMatch[1].trim();
  const toMatch = description.match(/Traveling(?:\s+from\s+.+?)?\s+to\s+(.+)$/i);
  if (toMatch) {
    const dest = toMatch[1].trim();
    return dest.toLowerCase() === 'torn' ? null : dest;
  }
  const inMatch = description.match(/^In\s+(.+?)(?:\s+(?:hospital|jail)|$)/i);
  if (inMatch) {
    const candidate = inMatch[1].trim();
    if (
      candidate.toLowerCase() !== 'torn' &&
      candidate.toLowerCase() !== 'hospital' &&
      candidate.toLowerCase() !== 'jail'
    ) {
      return candidate;
    }
  }
  return null;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((v) => String(v)) : [];
}

const METHOD_RANK: Record<TravelMethod, number> = {
  standard: 0,
  airstrip: 1,
  private: 2,
  business: 3,
};

function upgradeMethod(current: TravelMethod | undefined, next: TravelMethod): TravelMethod {
  if (!current || METHOD_RANK[next] > METHOD_RANK[current]) return next;
  return current;
}

function detectPerks(raw: Record<string, unknown>): {
  capacityHint?: number;
  companySpecialHint?: CompanySpecial;
  travelMethodHint?: TravelMethod;
  mailingBookHint?: boolean;
  freeBctHint?: boolean;
} {
  const factionPerks = asStringArray(raw.faction_perks);
  const jobPerks = asStringArray(raw.job_perks);
  const bookPerks = asStringArray(raw.book_perks);
  const propertyPerks = asStringArray(raw.property_perks);
  const stockPerks = asStringArray(raw.stock_perks);
  const enhancerPerks = asStringArray(raw.enhancer_perks);

  const hasPerks =
    factionPerks.length +
      jobPerks.length +
      bookPerks.length +
      propertyPerks.length +
      stockPerks.length +
      enhancerPerks.length >
    0;

  if (!hasPerks) return {};

  let bonusCap = 0;
  let hasAirstripCapBonus = false;
  let companySpecialHint: CompanySpecial = 'none';
  let travelMethodHint: TravelMethod | undefined;
  let mailingBookHint = false;
  let freeBctHint = false;

  // Matches "+ 9 travel item capacity", "+ 2 travel item capacity", "+ 3 travel items (Large Suitcase)",
  // and legacy "+ 10 maximum traveling capacity" phrasings returned by Torn API.
  const capRegex = /\+\s*(\d+)\s+(?:maximum\s+)?travel(?:ing|ling)?\s+(?:item\s+)?(?:capacity|items?)/i;

  for (const p of propertyPerks) {
    const m = p.match(capRegex);
    if (m) {
      bonusCap += Number(m[1]);
      if (Number(m[1]) >= 10) hasAirstripCapBonus = true;
    }
    if (/airstrip|private island/i.test(p)) {
      travelMethodHint = upgradeMethod(travelMethodHint, 'airstrip');
      if (!m && !hasAirstripCapBonus) {
        // Travel 2.0: base capacity is 10; PI Airstrip sets it to 15 (+5 bonus).
        bonusCap += 5;
        hasAirstripCapBonus = true;
      }
    }
  }
  for (const p of enhancerPerks) {
    const m = p.match(capRegex);
    if (m) bonusCap += Number(m[1]);
  }
  for (const p of factionPerks) {
    const m = p.match(capRegex);
    if (m) bonusCap += Number(m[1]);
  }
  for (const p of jobPerks) {
    if (/plushie/i.test(p) && /\+\s*5/.test(p)) {
      companySpecialHint = 'plushies';
      continue;
    }
    if (/flower/i.test(p) && /\+\s*5/.test(p)) {
      companySpecialHint = 'flowers';
      continue;
    }
    const m = p.match(capRegex);
    if (m) bonusCap += Number(m[1]);
    if (/free business class/i.test(p)) {
      freeBctHint = true;
      travelMethodHint = upgradeMethod(travelMethodHint, 'business');
    }
  }
  for (const p of stockPerks) {
    if (/wind lines travel|wlt|free private jet/i.test(p)) {
      travelMethodHint = upgradeMethod(travelMethodHint, 'private');
      if (!hasAirstripCapBonus) {
        // Travel 2.0: WLT shares PI Airstrip's +5 cap tier (10 base -> 15).
        bonusCap += 5;
        hasAirstripCapBonus = true;
      }
    } else if (/business class/i.test(p)) {
      travelMethodHint = upgradeMethod(travelMethodHint, 'business');
    }
  }
  for (const p of bookPerks) {
    if (/travel time|25%.*travel|mailing yourself abroad/i.test(p)) mailingBookHint = true;
    if (/smuggling for beginners/i.test(p) && !capRegex.test(p)) bonusCap += 10;
  }

  return {
    capacityHint: 10 + bonusCap,
    companySpecialHint,
    travelMethodHint: travelMethodHint ?? 'standard',
    mailingBookHint,
    freeBctHint,
  };
}

export function parseTornProfileStatus(raw: Record<string, unknown>): UserTravelStatus {
  const now = Date.now();
  const statusObj = (raw.status as Record<string, unknown> | undefined) ?? {};
  const hasTravelObj = typeof raw.travel === 'object' && raw.travel !== null;
  const travelObj = (raw.travel as Record<string, unknown> | undefined) ?? {};

  const state = String(statusObj.state ?? 'Okay');
  const description = String(statusObj.description ?? state);
  const travelDest = typeof travelObj.destination === 'string' ? travelObj.destination : null;
  const isReturning = /returning to torn|traveling from .+ to torn/i.test(description);
  const destination =
    travelDest && travelDest !== 'Torn'
      ? travelDest
      : extractDestinationFromStatus(description);
  const destinationCode = resolveCountryCode(destination);

  const timeLeftSeconds = Math.max(0, Number(travelObj.time_left ?? 0) || 0);
  const timestamp = Number(travelObj.timestamp ?? 0) || 0;
  const departed = Number(travelObj.departed ?? 0) || 0;
  const hasExactTimer = hasTravelObj && (timestamp > 0 || timeLeftSeconds > 0 || travelDest !== null);

  const isTraveling = state === 'Traveling' || timeLeftSeconds > 0;
  const isAbroad = state === 'Abroad' || (!!destination && destination !== 'Torn' && !isTraveling);

  const arrivesAtIso =
    timestamp > 0
      ? new Date(timestamp * 1000).toISOString()
      : timeLeftSeconds > 0
        ? new Date(now + timeLeftSeconds * 1000).toISOString()
        : null;

  const departedAtIso = departed > 0 ? new Date(departed * 1000).toISOString() : null;
  const property = String(raw.property ?? '');
  const hasPrivateIsland = property.toLowerCase().includes('private island');

  const timeLeftMinutes = timeLeftSeconds > 0 ? Math.max(1, Math.ceil(timeLeftSeconds / 60)) : 0;
  let currentTravel: CurrentTravelState = {
    status: 'in_torn',
    countryCode: null,
    countryName: null,
    timeLeftMinutes: 0,
    arrivesAtIso: null,
  };

  if (isTraveling && isReturning) {
    currentTravel = {
      status: 'returning',
      countryCode: destinationCode,
      countryName: destination,
      timeLeftMinutes,
      arrivesAtIso,
    };
  } else if (isTraveling && destinationCode) {
    currentTravel = {
      status: 'flying_to',
      countryCode: destinationCode,
      countryName: COUNTRY_MAP.get(destinationCode)?.name ?? destination,
      timeLeftMinutes,
      arrivesAtIso,
    };
  } else if (isAbroad && destinationCode) {
    currentTravel = {
      status: 'in_abroad',
      countryCode: destinationCode,
      countryName: COUNTRY_MAP.get(destinationCode)?.name ?? destination,
      timeLeftMinutes: 0,
      arrivesAtIso: null,
    };
  }

  const perks = detectPerks(raw);
  const cooldownsObj = (raw.cooldowns as Record<string, unknown> | undefined) ?? undefined;
  const energyObj = (raw.energy as Record<string, unknown> | undefined) ?? undefined;
  const nerveObj = (raw.nerve as Record<string, unknown> | undefined) ?? undefined;
  const hasTiming = Boolean(cooldownsObj || energyObj || nerveObj);
  const timing = hasTiming
    ? {
        drugCooldownSec: typeof cooldownsObj?.drug === 'number' ? cooldownsObj.drug : undefined,
        medicalCooldownSec: typeof cooldownsObj?.medical === 'number' ? cooldownsObj.medical : undefined,
        boosterCooldownSec: typeof cooldownsObj?.booster === 'number' ? cooldownsObj.booster : undefined,
        energyMax: typeof energyObj?.maximum === 'number' ? energyObj.maximum : undefined,
        energyCurrent: typeof energyObj?.current === 'number' ? energyObj.current : undefined,
        energyIncrement: typeof energyObj?.increment === 'number' ? energyObj.increment : undefined,
        energyIntervalSec: typeof energyObj?.interval === 'number' ? energyObj.interval : undefined,
        nerveMax: typeof nerveObj?.maximum === 'number' ? nerveObj.maximum : undefined,
        nerveCurrent: typeof nerveObj?.current === 'number' ? nerveObj.current : undefined,
        nerveIncrement: typeof nerveObj?.increment === 'number' ? nerveObj.increment : undefined,
        nerveIntervalSec: typeof nerveObj?.interval === 'number' ? nerveObj.interval : undefined,
        isDonator: Boolean(raw.donator),
      }
    : undefined;
  const rawMethod = typeof travelObj.method === 'string' ? travelObj.method.toLowerCase() : '';
  const activeMethod: TravelMethod | undefined = rawMethod.includes('business')
    ? 'business'
    : rawMethod.includes('private') || rawMethod.includes('wlt')
      ? 'private'
      : rawMethod.includes('airstrip')
        ? 'airstrip'
        : undefined;
  const methodHint: TravelMethod | undefined = activeMethod
    ? upgradeMethod(perks.travelMethodHint, activeMethod)
    : perks.travelMethodHint ?? (hasPrivateIsland ? 'airstrip' : undefined);

  const level =
    typeof raw.level === 'number' && Number.isFinite(raw.level) ? Math.floor(raw.level) : undefined;

  let profileImageUrl: string | null = null;
  if (typeof raw.profile_image === 'string' && raw.profile_image.trim()) {
    try {
      const parsed = new URL(raw.profile_image.trim());
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'profileimages.torn.com' || parsed.hostname === 'www.torn.com')
      ) {
        profileImageUrl = parsed.toString();
      }
    } catch {
      profileImageUrl = null;
    }
  }

  return {
    tornId: Number(raw.player_id ?? raw.id ?? 0),
    name: String(raw.name ?? 'Unknown'),
    level,
    profileImageUrl,
    state,
    description,
    destination: destination === 'Torn' ? null : destination,
    destinationCode,
    currentTravel,
    timeLeftSeconds,
    hasExactTimer,
    arrivesAtIso,
    departedAtIso,
    methodType: typeof travelObj.method === 'string' ? travelObj.method : null,
    isTraveling,
    isAbroad,
    hasPrivateIsland,
    moneyOnHand: typeof raw.money_onhand === 'number' ? raw.money_onhand : undefined,
    capacityHint: perks.capacityHint,
    companySpecialHint: perks.companySpecialHint,
    travelMethodHint: methodHint,
    mailingBookHint: perks.mailingBookHint,
    freeBctHint: perks.freeBctHint,
    timing,
    checkedAtIso: new Date(now).toISOString(),
  };
}
