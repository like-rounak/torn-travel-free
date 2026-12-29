'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, ShieldAlert } from 'lucide-react';
import type { PlannedTrip } from '@torn-travel/core';
import { formatMoney } from '@/lib/format';
import { CountryFlag } from './CountryFlag';

interface LandingCompanionCardProps {
  trip: PlannedTrip;
  arrivesAtIso?: string | null;
}

/**
 * Auto-surfaces when the player is <= 15 minutes from landing abroad or already abroad.
 * Gives an ordered Sell -> Buy -> Board checklist to beat Torn's 15-second mug-protection window.
 */
export function LandingCompanionCard({ trip, arrivesAtIso }: LandingCompanionCardProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!trip.isCurrentTrip) return null;
  const targetIso = arrivesAtIso ?? trip.landAbroadAt;
  const targetMs = targetIso ? Date.parse(targetIso) : NaN;
  const secsLeft = Number.isFinite(targetMs) ? Math.max(0, Math.floor((targetMs - nowMs) / 1000)) : 0;
  const isAbroad = trip.currentPhase === 'in_abroad' || (trip.currentPhase === 'flying_to' && secsLeft === 0);

  if (trip.currentPhase === 'returning') return null;
  if (!isAbroad && secsLeft > 15 * 60) return null;

  const mins = Math.floor(secsLeft / 60);
  const secs = secsLeft % 60;
  const sellItems = (trip.currentCarryItems ?? []).filter((c) => c.sellableHere);

  return (
    <section className="rounded-lg border border-[#4d3b17] bg-[#14110b] px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 text-[#fbbf24]" />
          <span className="flex h-5 w-5 shrink-0 overflow-hidden rounded-full border border-[#4d3b17] bg-[#111317]">
            <CountryFlag code={trip.countryCode} variant="circle" />
          </span>
          <h2 className="text-[14px] font-semibold text-[#fcd34d]">
            15s Landing Companion · {trip.countryName}
          </h2>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="font-mono-num rounded-full border border-[#4d3b17] bg-[#1d170d] px-2.5 py-0.5 text-[12px] font-medium text-[#fbbf24]">
            {isAbroad ? 'Abroad now' : `Lands in ${mins}m ${String(secs).padStart(2, '0')}s`}
          </span>
          <a
            href="https://www.torn.com/page.php?sid=travel"
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 rounded bg-[#fbbf24] px-2.5 py-1 text-[12px] font-semibold text-[#0b0c0e] transition hover:bg-[#fcd34d]"
          >
            <span>Open shop</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      <ol className="mt-2.5 grid grid-cols-1 gap-2 text-[12px] sm:grid-cols-3">
        <li className="rounded border border-[#2a2417] bg-[#0e0c08] px-3 py-2">
          <span className="font-semibold text-[#fbbf24]">1. Sell outbound</span>
          <div className="mt-0.5 text-[#c9d0dc]">
            {sellItems.length > 0
              ? `${sellItems.map((s) => `${s.qty}× ${s.itemName}`).join(', ')} (+${formatMoney(trip.currentCarryRevenue ?? 0)})`
              : 'Nothing queued to sell'}
          </div>
        </li>
        <li className="rounded border border-[#2a2417] bg-[#0e0c08] px-3 py-2">
          <span className="font-semibold text-[#4ade80]">2. Buy return load</span>
          <div className="mt-0.5 text-[#c9d0dc]">
            {trip.items.length > 0
              ? trip.items.map((b) => `${b.qty}× ${b.itemName}`).join(', ')
              : 'Check live abroad stock'}
          </div>
        </li>
        <li className="rounded border border-[#2a2417] bg-[#0e0c08] px-3 py-2">
          <span className="font-semibold text-[#93c5fd]">3. Board flight back</span>
          <div className="mt-0.5 text-[#c9d0dc]">
            Beat the 15s mug-protection window after landing.
          </div>
        </li>
      </ol>
    </section>
  );
}
