import {
  classifyTripOutcome,
  type AnalyticsEventName,
  type PendingTripIntent,
  type TelemetryPayload,
  type UserTravelStatus,
} from '@torn-travel/core';

export const TELEMETRY_OPT_KEY = 'torntravel.telemetry.v1';
export const PRIVACY_BANNER_KEY = 'torntravel.privacyBanner.v1';
const PENDING_TRIP_KEY = 'torntravel.pendingTrip.v1';

const DEFAULT_WORKER_TELEMETRY_URL =
  'https://torn-poller-cloudflare.rounaksaha13.workers.dev/telemetry';

export function getTelemetryEndpoint(): string {
  return process.env.NEXT_PUBLIC_WORKER_TELEMETRY_URL || DEFAULT_WORKER_TELEMETRY_URL;
}

/** Default ON with explicit opt-out toggle stored locally in this browser. */
export function isTelemetryEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(TELEMETRY_OPT_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setTelemetryEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(TELEMETRY_OPT_KEY, enabled ? '1' : '0');
    if (!enabled) localStorage.removeItem(PENDING_TRIP_KEY);
  } catch {
    // ignore storage quota errors
  }
}

function sendPayload(payload: TelemetryPayload, bypassOptCheck = false): void {
  if (typeof window === 'undefined') return;
  if (!bypassOptCheck && !isTelemetryEnabled()) return;
  // Avoid polluting production analytics from dev builds unless explicitly enabled
  const url = getTelemetryEndpoint();
  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'text/plain' });
      const sent = navigator.sendBeacon(url, blob);
      if (sent) return;
    }
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
      mode: 'cors',
    }).catch(() => {});
  } catch {
    // telemetry must never break UX
  }
}

export function trackEvent(
  eventName: AnalyticsEventName,
  variant?: string,
  bypassOptCheck = false,
): void {
  sendPayload({ kind: 'event', eventName, variant }, bypassOptCheck);
}

export function savePendingTripIntent(intent: PendingTripIntent): void {
  if (!isTelemetryEnabled()) return;
  try {
    localStorage.setItem(PENDING_TRIP_KEY, JSON.stringify(intent));
  } catch {
    // ignore
  }
}

export function loadPendingTripIntent(): PendingTripIntent | null {
  try {
    const raw = localStorage.getItem(PENDING_TRIP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingTripIntent;
    if (!parsed.countryCode || !parsed.suggestedItemId) return null;
    // Expire stale intents after 12 hours
    if (Date.now() - (parsed.startedAtMs || 0) > 12 * 3600_000) {
      localStorage.removeItem(PENDING_TRIP_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingTripIntent(): void {
  try {
    localStorage.removeItem(PENDING_TRIP_KEY);
  } catch {
    // ignore
  }
}

/**
 * When a user transitions from `in_abroad` -> `returning` or `in_torn`
 * with a Limited+ key (`bagItemIds` available), diffs locally and sends
 * one anonymous outcome event. Zero names, IDs, or API keys are transmitted.
 */
export function maybeFlushTripOutcome(
  prevStatus: UserTravelStatus['currentTravel']['status'] | null,
  nextUser: UserTravelStatus,
): void {
  if (!isTelemetryEnabled()) return;
  if (!Array.isArray(nextUser.bagItemIds)) return;
  const nextStatus = nextUser.currentTravel.status;
  const finishedShopping =
    (prevStatus === 'in_abroad' || prevStatus === 'flying_to') &&
    (nextStatus === 'returning' || nextStatus === 'in_torn');
  if (!finishedShopping) return;

  const intent = loadPendingTripIntent();
  if (!intent) return;
  if (
    prevStatus === 'in_abroad' &&
    nextUser.currentTravel.countryCode &&
    nextUser.currentTravel.countryCode !== intent.countryCode
  ) {
    clearPendingTripIntent();
    return;
  }

  const outcome = classifyTripOutcome(intent, nextUser.bagItemIds, Date.now());
  clearPendingTripIntent();
  sendPayload(outcome);
}
