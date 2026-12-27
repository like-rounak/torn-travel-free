'use client';

import { useEffect, useState } from 'react';
import type { ClockFormat, TimeDisplay, UserTravelStatus } from '@torn-travel/core';
import { formatClock, formatCountdown, formatMoney } from '@/lib/format';
import { CountryFlag } from './CountryFlag';

export function LiveAge({
  fetchedAtIso,
  feedSource,
}: {
  fetchedAtIso: string;
  feedSource: 'supabase' | 'live-fallback';
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.parse(fetchedAtIso));

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(id);
  }, [fetchedAtIso]);

  const secsAgo = Math.max(0, Math.floor((nowMs - Date.parse(fetchedAtIso)) / 1000));
  const ageLabel =
    secsAgo < 5 ? 'just now' : secsAgo < 60 ? `${secsAgo}s ago` : `${Math.floor(secsAgo / 60)}m ago`;

  return (
    <span className="flex items-center gap-1.5 text-[12px] text-[#7c8596]" suppressHydrationWarning>
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          feedSource === 'supabase' ? 'bg-[#4ade80]' : 'bg-[#fbbf24]'
        }`}
      />
      <span>{ageLabel}</span>
    </span>
  );
}

export function LiveClock({
  timeDisplay,
  clockFormat,
  fallbackIso,
}: {
  timeDisplay: TimeDisplay;
  clockFormat: ClockFormat;
  fallbackIso: string;
}) {
  const [nowIso, setNowIso] = useState<string>(fallbackIso);

  useEffect(() => {
    const tick = () => setNowIso(new Date().toISOString());
    tick();
    const id = setInterval(tick, 10_000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="font-mono-num hidden text-[#677080] sm:inline" suppressHydrationWarning>
      {formatClock(nowIso, timeDisplay, clockFormat)} {timeDisplay === 'tct' ? 'TCT' : ''}
    </span>
  );
}

export function LiveUserStatus({
  user,
  publicEtaMinutes,
  compact = false,
}: {
  user: UserTravelStatus;
  publicEtaMinutes: number;
  compact?: boolean;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!user.isTraveling || !user.arrivesAtIso) return;
    const id = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(id);
  }, [user.isTraveling, user.arrivesAtIso]);

  return (
    <div
      className={
        compact
          ? 'flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#9aa3b2]'
          : 'hidden items-center gap-2 text-[12px] text-[#9aa3b2] md:flex'
      }
    >
      <CountryFlag code={user.destinationCode} size="sm" />
      <span className="font-medium text-[#eceef2]">{user.name}</span>
      <span className="text-[#4c5463]">·</span>
      {user.isTraveling && user.arrivesAtIso ? (
        <span className="font-mono-num text-[#93c5fd]" suppressHydrationWarning>
          {user.currentTravel.status === 'returning' ? 'Returning' : user.destination} (
          {formatCountdown(user.arrivesAtIso, nowMs)})
        </span>
      ) : user.isTraveling && user.destination ? (
        <span className="font-mono-num text-[#93c5fd]">
          {user.currentTravel.status === 'returning' ? 'Returning' : `To ${user.destination}`}{' '}
          <span className="text-[#677080]">(~{publicEtaMinutes}m)</span>
        </span>
      ) : user.isAbroad ? (
        <span className="text-[#fbbf24]">In {user.destination}</span>
      ) : (
        <span>In Torn</span>
      )}
      {user.moneyOnHand !== undefined && (
        <>
          <span className="text-[#4c5463]">·</span>
          <span className="font-mono-num text-[#eceef2]">{formatMoney(user.moneyOnHand)}</span>
        </>
      )}
      {user.bagFreeSlots !== undefined && (user.bagUsedSlots ?? 0) > 0 && (
        <>
          <span className="text-[#4c5463]">·</span>
          <span className="font-mono-num text-[#9aa3b2]">
            {user.bagFreeSlots}/{(user.bagUsedSlots ?? 0) + user.bagFreeSlots} free
          </span>
        </>
      )}
    </div>
  );
}
