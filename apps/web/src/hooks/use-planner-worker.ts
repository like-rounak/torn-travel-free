'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  generateTravelPlan,
  type PlannerOptions,
  type PlannerSettings,
  type TravelMarketItem,
  type TravelPlanResult,
} from '@torn-travel/core';
import type { PlannerWorkerRequest, PlannerWorkerResponse } from '@/workers/planner.worker';

/**
 * Runs `generateTravelPlan` off the main thread in a dedicated Web Worker so
 * timeline drags, slider commits, and modal typing stay jank-free at 60 FPS.
 * Falls back transparently to synchronous calculation for SSR and tests.
 */
export function usePlannerWorker(
  items: TravelMarketItem[],
  settings: PlannerSettings,
  nowMs: number,
  options: PlannerOptions,
): { plan: TravelPlanResult; computing: boolean } {
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const latestAppliedRef = useRef(0);
  const [workerPlan, setWorkerPlan] = useState<TravelPlanResult | null>(null);
  const [computing, setComputing] = useState(false);

  // Instant initial synchronous baseline so first SSR/hydrated paint never flashes empty.
  const initialPlan = useMemo(
    () => generateTravelPlan(items, settings, nowMs, options),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [workerReady, setWorkerReady] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') return;
    try {
      const worker = new Worker(new URL('../workers/planner.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;
      setWorkerReady(true);
      worker.onmessage = (event: MessageEvent<PlannerWorkerResponse>) => {
        if (event.data.id >= latestAppliedRef.current) {
          latestAppliedRef.current = event.data.id;
          setWorkerPlan(event.data.result);
          if (event.data.id === reqIdRef.current) {
            setComputing(false);
          }
        }
      };
      worker.onerror = () => {
        worker.terminate();
        workerRef.current = null;
        setWorkerReady(false);
        setComputing(false);
      };
      return () => {
        worker.terminate();
        workerRef.current = null;
      };
    } catch {
      setWorkerReady(false);
    }
  }, []);

  // Synchronous fallback only when Worker API is unavailable (SSR / older webviews / tests).
  const syncFallback = useMemo(() => {
    if (workerReady) return null;
    return generateTravelPlan(items, settings, nowMs, options);
  }, [workerReady, items, settings, nowMs, options]);

  useEffect(() => {
    const worker = workerRef.current;
    if (!worker || !workerReady) return;
    const id = (reqIdRef.current += 1);
    setComputing(true);
    const payload: PlannerWorkerRequest = { id, items, settings, nowMs, options };
    worker.postMessage(payload);
  }, [workerReady, items, settings, nowMs, options]);

  return {
    plan: workerReady ? (workerPlan ?? initialPlan) : (syncFallback ?? initialPlan),
    computing: workerReady ? computing : false,
  };
}
