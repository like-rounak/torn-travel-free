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
