/// <reference lib="webworker" />
import {
  generateTravelPlan,
  type PlannerOptions,
  type PlannerSettings,
  type TravelMarketItem,
  type TravelPlanResult,
} from '@torn-travel/core';

export interface PlannerWorkerRequest {
  id: number;
  items: TravelMarketItem[];
  settings: PlannerSettings;
  nowMs: number;
  options: PlannerOptions;
}

export interface PlannerWorkerResponse {
  id: number;
  result: TravelPlanResult;
  elapsedMs: number;
}

self.addEventListener('message', (event: MessageEvent<PlannerWorkerRequest>) => {
  const { id, items, settings, nowMs, options } = event.data;
  const t0 = performance.now();
  const result = generateTravelPlan(items, settings, nowMs, options);
  const msg: PlannerWorkerResponse = {
    id,
    result,
    elapsedMs: Math.round(performance.now() - t0),
  };
  self.postMessage(msg);
});
