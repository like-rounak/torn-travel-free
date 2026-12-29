import type { ClockFormat, TimeDisplay } from '@torn-travel/core';

export function formatMoney(value: number | null | undefined, compact = true): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const neg = value < 0;
  const abs = Math.abs(value);
  let out: string;
  if (compact) {
    if (abs >= 1_000_000_000) out = `${(abs / 1_000_000_000).toFixed(2)}B`;
    else if (abs >= 1_000_000) out = `${(abs / 1_000_000).toFixed(abs >= 100_000_000 ? 1 : 2)}M`;
    else if (abs >= 1_000) out = `${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
    else out = Math.round(abs).toLocaleString('en-US');
  } else {
    out = Math.round(abs).toLocaleString('en-US');
  }
  return `${neg ? '-' : ''}$${out}`;
}

export function formatFlightHHMM(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDurationShort(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatCountdown(targetIso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!targetIso) return '—';
  const diffSec = Math.floor((Date.parse(targetIso) - nowMs) / 1000);
  if (diffSec <= 0) return 'Now';
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function formatClock(
  iso: string | null | undefined,
  timeDisplay: TimeDisplay,
  clockFormat: ClockFormat,
): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-US', {
    timeZone: timeDisplay === 'tct' ? 'UTC' : undefined,
    hour: '2-digit',
    minute: '2-digit',
    hour12: clockFormat === '12h',
  });
}

export function toLocalDateTimeInput(iso: string | null | undefined, fallbackMs: number): string {
  const d = iso ? new Date(iso) : new Date(fallbackMs);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function toLocalTimeInput(iso: string | null | undefined, fallbackMs: number): string {
  const d = iso ? new Date(iso) : new Date(fallbackMs);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Resolves a time-only window (`HH:mm` → `HH:mm`) anchored to `baseMs`'s local date.
 * Automatically rolls `end` to the next day when `end <= start` (e.g. 22:00 → 06:00).
 */
export function resolveTimeOnlyWindow(
  startHHMM: string,
  endHHMM: string,
  baseMs: number,
): { startTimeIso: string; endTimeIso: string; isOvernight: boolean } | null {
  const sm = /^(\d{2}):(\d{2})$/.exec(startHHMM);
  const em = /^(\d{2}):(\d{2})$/.exec(endHHMM);
  if (!sm || !em) return null;
  const sh = Number(sm[1]);
  const smin = Number(sm[2]);
  const eh = Number(em[1]);
  const emin = Number(em[2]);
  if (sh > 23 || smin > 59 || eh > 23 || emin > 59) return null;

  const base = new Date(baseMs);
  const startDate = new Date(base.getFullYear(), base.getMonth(), base.getDate(), sh, smin, 0, 0);
  const endDate = new Date(base.getFullYear(), base.getMonth(), base.getDate(), eh, emin, 0, 0);
  let isOvernight = false;
  if (endDate.getTime() <= startDate.getTime()) {
    endDate.setDate(endDate.getDate() + 1);
    isOvernight = true;
  }
  return {
    startTimeIso: startDate.toISOString(),
    endTimeIso: endDate.toISOString(),
    isOvernight,
  };
}

const MAX_PARSED_CASH = 1_000_000_000_000;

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
