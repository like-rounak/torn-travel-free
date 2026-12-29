/**
 * Cross-environment adapter for Torn Web (Tampermonkey / Violentmonkey / Greasemonkey)
 * and Torn PDA (iOS / Android WebView).
 *
 * Uses `torntravelFree.us.v3.*` storage keys (with one-time read fallback from `v1`)
 * so we never clash with TornTools (`tt_*`), YATA, or Torn PDA settings.
 */

declare function PDA_httpGet(
  url: string,
  headers?: Record<string, string>,
): Promise<{ status: number; responseText: string; responseHeaders?: string }>;

declare function GM_xmlhttpRequest(details: {
  method: 'GET';
  url: string;
  headers?: Record<string, string>;
  timeout?: number;
  onload: (res: { status: number; responseText: string; responseHeaders?: string }) => void;
  onerror: () => void;
  ontimeout: () => void;
}): void;

declare function GM_getValue(key: string, defaultValue?: string): string | undefined;
declare function GM_setValue(key: string, value: string): void;

// Torn PDA automatically replaces this exact literal with the user's configured API key at injection.
// Desktop userscript managers leave it untouched; we detect that and fall back to local storage.
const PDA_INJECTED_KEY = '###PDA-APIKEY###';
const STORAGE_PREFIX = 'torntravelFree.us.v3.';
const LEGACY_PREFIX = 'torntravelFree.us.v1.';

export function isPdaEnvironment(): boolean {
  return typeof PDA_httpGet === 'function';
}

export function getInjectedPdaApiKey(): string | null {
  const candidate = PDA_INJECTED_KEY.trim();
  if (!candidate || candidate.includes('PDA-APIKEY') || candidate.length < 8) {
    return null;
  }
  return candidate;
}

function readRaw(fullKey: string): string | null {
  try {
    if (typeof GM_getValue === 'function') {
      const val = GM_getValue(fullKey);
      if (typeof val === 'string' && val.length > 0) return val;
    }
  } catch {
    // fall through
  }
  try {
    const ls = window.localStorage.getItem(fullKey);
    if (ls && ls.length > 0) return ls;
  } catch {
    // ignore
  }
  return null;
}

export function storageGet(key: string): string | null {
  const v3 = readRaw(`${STORAGE_PREFIX}${key}`);
  if (v3 !== null) return v3;
  // One-time seamless read fallback from v1 keys for upgrading userscript users.
  const legacy = readRaw(`${LEGACY_PREFIX}${key}`);
  if (legacy !== null) {
    storageSet(key, legacy);
    return legacy;
  }
  return null;
}

export function storageSet(key: string, value: string): void {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(fullKey, value);
    }
  } catch {
    // fall through
  }
  try {
    window.localStorage.setItem(fullKey, value);
  } catch {
    // ignore quota errors
  }
}

export function storageRemove(key: string): void {
  for (const prefix of [STORAGE_PREFIX, LEGACY_PREFIX]) {
    const fullKey = `${prefix}${key}`;
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(fullKey, '');
      }
    } catch {
      // ignore
    }
    try {
      window.localStorage.removeItem(fullKey);
    } catch {
      // ignore
    }
  }
}

export function getActiveApiKey(): { key: string | null; source: 'pda' | 'local' | 'none' } {
  const pdaKey = getInjectedPdaApiKey();
  if (pdaKey) return { key: pdaKey, source: 'pda' };
  const localKey = storageGet('apiKey')?.trim();
  if (localKey && localKey.length >= 8) return { key: localKey, source: 'local' };
  return { key: null, source: 'none' };
}

function parseHeaderEtag(rawHeaders?: string): string | null {
  if (!rawHeaders) return null;
  const lines = rawHeaders.split(/\r?\n/);
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    if (line.slice(0, idx).trim().toLowerCase() === 'etag') {
      return line.slice(idx + 1).trim() || null;
    }
  }
  return null;
}

export async function httpGetJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  if (typeof PDA_httpGet === 'function') {
    const res = await PDA_httpGet(url, headers);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}`);
    }
    return JSON.parse(res.responseText) as T;
  }

  if (typeof GM_xmlhttpRequest === 'function') {
    return new Promise<T>((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        headers,
        timeout: 15_000,
        onload: (res) => {
          if (res.status < 200 || res.status >= 300) {
            reject(new Error(`HTTP ${res.status}`));
            return;
          }
          try {
            resolve(JSON.parse(res.responseText) as T);
          } catch {
            reject(new Error('Invalid JSON response'));
          }
        },
        onerror: () => reject(new Error('Network error')),
        ontimeout: () => reject(new Error('Request timed out')),
      });
    });
  }

  const res = await fetch(url, { cache: 'no-store', headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function httpGetJsonWithEtag<T>(
  url: string,
  prevEtag: string | null,
): Promise<{ status: 304 } | { status: 200; data: T; etag: string | null }> {
  const headers: Record<string, string> = {};
  if (prevEtag) headers['If-None-Match'] = prevEtag;

  if (typeof PDA_httpGet === 'function') {
    const res = await PDA_httpGet(url, headers);
    if (res.status === 304) return { status: 304 };
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
    return { status: 200, data: JSON.parse(res.responseText) as T, etag: parseHeaderEtag(res.responseHeaders) };
  }

  if (typeof GM_xmlhttpRequest === 'function') {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        headers,
        timeout: 15_000,
        onload: (res) => {
          if (res.status === 304) {
            resolve({ status: 304 });
            return;
          }
          if (res.status < 200 || res.status >= 300) {
            reject(new Error(`HTTP ${res.status}`));
            return;
          }
          try {
            resolve({
              status: 200,
              data: JSON.parse(res.responseText) as T,
              etag: parseHeaderEtag(res.responseHeaders),
            });
          } catch {
            reject(new Error('Invalid JSON response'));
          }
        },
        onerror: () => reject(new Error('Network error')),
        ontimeout: () => reject(new Error('Request timed out')),
      });
    });
  }

  const res = await fetch(url, { cache: 'no-store', headers });
  if (res.status === 304) return { status: 304 };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return { status: 200, data: (await res.json()) as T, etag: res.headers.get('etag') };
}

export function playSoftChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.34);
  } catch {
    // autoplay blocked or unavailable
  }
}

export function triggerOptInAlert(
  title: string,
  body: string,
  opts: { notify: boolean; sound: boolean; vibrate: boolean },
): void {
  if (opts.sound) playSoftChime();
  if (opts.vibrate && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(120);
    } catch {
      // ignore
    }
  }
  if (opts.notify && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
    } catch {
      // ignore
    }
  }
}

export function safeProfileImageUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    if (u.hostname !== 'profileimages.torn.com' && u.hostname !== 'www.torn.com') return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function formatMoney(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  return `${sign}$${Math.round(abs).toLocaleString()}`;
}

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

export function formatClock(
  iso: string | null | undefined,
  timeDisplay: 'local' | 'tct',
  clockFormat: '12h' | '24h',
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: clockFormat === '12h',
    timeZone: timeDisplay === 'tct' ? 'UTC' : undefined,
  });
}
