import { DEFAULT_PLANNER_SETTINGS, type PlannerSettings } from '@torn-travel/core';

const PREFIX = 'tt2:';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes only settings that differ from defaults into a compact copy/paste code.
 * Never includes the user's Torn API key or transient wallet cash.
 */
export function encodeSettingsCode(settings: PlannerSettings): string {
  const diff: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_PLANNER_SETTINGS) as Array<keyof PlannerSettings>) {
    if (key === 'cashOnHand') continue;
    const cur = settings[key];
    const def = DEFAULT_PLANNER_SETTINGS[key];
    if (JSON.stringify(cur) !== JSON.stringify(def)) {
      diff[key] = cur;
    }
  }
  return `${PREFIX}${toBase64Url(JSON.stringify(diff))}`;
}

export function decodeSettingsCode(input: string): Partial<PlannerSettings> {
  const trimmed = input.trim();
  const payload = trimmed.startsWith(PREFIX) ? trimmed.slice(PREFIX.length) : trimmed;
  if (!payload) throw new Error('Paste a settings code first.');
  const raw = trimmed.startsWith('{') ? trimmed : fromBase64Url(payload);
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid settings code.');
  }
  const src = parsed as Record<string, unknown>;
  const safe: Partial<PlannerSettings> = {};
  const allowed = new Set<string>(Object.keys(DEFAULT_PLANNER_SETTINGS));
  for (const [k, v] of Object.entries(src)) {
    if (k === 'cashOnHand' || !allowed.has(k)) continue;
    (safe as Record<string, unknown>)[k] = v;
  }
  return safe;
}
