import type { CountryCode, TravelMethod } from './types.js';

export const ALLOWED_ANALYTICS_EVENTS = [
  'page_view',
  'beta_toggle',
  'plan_copy',
  'plan_csv',
  'edit_prices_open',
  'capacity_calc_apply',
  'settings_export',
  'settings_import',
  'key_connected',
  'key_removed',
  'travel_link_click',
  'item_blacklist',
  'telemetry_toggle',
  'privacy_banner_dismiss',
  'client_error',
] as const;

export type AnalyticsEventName = (typeof ALLOWED_ANALYTICS_EVENTS)[number];

export type TripOutcomeKind = 'hit' | 'miss_replaced' | 'miss_empty' | 'partial_split';
export type StockBucket = 'unknown' | '0' | '1-25' | '26-100' | '101-500' | '500+';
export type DataAgeBucket = 'unknown' | '0-2m' | '3-5m' | '6-15m' | '16m+';
export type PlannerMode = 'classic' | 'beta';

export interface AnonymousTripOutcomePayload {
  kind: 'trip_outcome';
  countryCode: CountryCode;
  suggestedItemId: number;
  actualItemId: number | null;
  outcome: TripOutcomeKind;
  predictedStockBucket: StockBucket;
  dataAgeBucket: DataAgeBucket;
  plannerMode: PlannerMode;
  travelMethod: TravelMethod;
  timeBucketIso: string;
}

export interface AnonymousEventPayload {
  kind: 'event';
  eventName: AnalyticsEventName;
  variant?: string;
}

export type TelemetryPayload = AnonymousEventPayload | AnonymousTripOutcomePayload;

export interface PendingTripIntent {
  countryCode: CountryCode;
  suggestedItemId: number;
  predictedStock: number | null;
  dataAgeMin: number | null;
  plannerMode: PlannerMode;
  travelMethod: TravelMethod;
  preTripItemIds: number[];
  startedAtMs: number;
}

export function bucketPredictedStock(stock: number | null | undefined): StockBucket {
  if (stock === null || stock === undefined || !Number.isFinite(stock) || stock < 0) {
    return 'unknown';
  }
  if (stock === 0) return '0';
  if (stock <= 25) return '1-25';
  if (stock <= 100) return '26-100';
  if (stock <= 500) return '101-500';
  return '500+';
}

export function bucketDataAgeMinutes(ageMin: number | null | undefined): DataAgeBucket {
  if (ageMin === null || ageMin === undefined || !Number.isFinite(ageMin) || ageMin < 0) {
    return 'unknown';
  }
  if (ageMin <= 2) return '0-2m';
  if (ageMin <= 5) return '3-5m';
  if (ageMin <= 15) return '6-15m';
  return '16m+';
}

export function floorTo15MinUtcIso(nowMs: number): string {
  const bucketMs = Math.floor(nowMs / 900_000) * 900_000;
  return new Date(bucketMs).toISOString();
}

/**
 * Compares the user's pre-trip travel inventory IDs against post-shopping IDs
 * strictly in the browser and emits a PII-free trip outcome summary.
 */
export function classifyTripOutcome(
  intent: PendingTripIntent,
  currentItemIds: number[],
  nowMs: number = Date.now(),
): AnonymousTripOutcomePayload {
  // Multiset diff handles buying additional units of an item already carried outbound (e.g. Xanax).
  const baselineCounts = new Map<number, number>();
  for (const id of intent.preTripItemIds) {
    if (id > 0) baselineCounts.set(id, (baselineCounts.get(id) ?? 0) + 1);
  }
  const newlyAcquired: number[] = [];
  for (const id of currentItemIds) {
    if (id <= 0) continue;
    const rem = baselineCounts.get(id) ?? 0;
    if (rem > 0) baselineCounts.set(id, rem - 1);
    else newlyAcquired.push(id);
  }
  const boughtSuggested = newlyAcquired.includes(intent.suggestedItemId);
  const boughtOther = newlyAcquired.find((id) => id !== intent.suggestedItemId) ?? null;

  let outcome: TripOutcomeKind;
  let actualItemId: number | null = null;
  if (boughtSuggested && boughtOther !== null) {
    outcome = 'partial_split';
    actualItemId = boughtOther;
  } else if (boughtSuggested) {
    outcome = 'hit';
    actualItemId = intent.suggestedItemId;
  } else if (boughtOther !== null) {
    outcome = 'miss_replaced';
    actualItemId = boughtOther;
  } else {
    outcome = 'miss_empty';
    actualItemId = null;
  }

  return {
    kind: 'trip_outcome',
    countryCode: intent.countryCode,
    suggestedItemId: intent.suggestedItemId,
    actualItemId,
    outcome,
    predictedStockBucket: bucketPredictedStock(intent.predictedStock),
    dataAgeBucket: bucketDataAgeMinutes(intent.dataAgeMin),
    plannerMode: intent.plannerMode,
    travelMethod: intent.travelMethod,
    timeBucketIso: floorTo15MinUtcIso(nowMs),
  };
}
