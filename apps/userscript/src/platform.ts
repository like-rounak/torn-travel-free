/**
 * Cross-environment adapter for Torn Web (Tampermonkey / Violentmonkey / Greasemonkey)
 * and Torn PDA (iOS / Android WebView).
 *
 * Uses `torntravelFree.us.v1.*` storage keys so we never clash with TornTools (`tt_*`),
 * YATA, or Torn PDA settings.
 */

declare function PDA_httpGet(
  url: string,
  headers?: Record<string, string>,
): Promise<{ status: number; responseText: string }>;

declare function GM_xmlhttpRequest(details: {
  method: 'GET';
  url: string;
  timeout?: number;
  onload: (res: { status: number; responseText: string }) => void;
  onerror: () => void;
  ontimeout: () => void;
}): void;

declare function GM_getValue(key: string, defaultValue?: string): string | undefined;
declare function GM_setValue(key: string, value: string): void;

// Torn PDA automatically replaces this exact string with the user's configured API key at injection.
// Desktop userscript managers leave it untouched; we detect that and fall back to local storage.
const PDA_INJECTED_KEY = '###PDA-APIKEY###';
const STORAGE_PREFIX = 'torntravelFree.us.v1.';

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

export function storageGet(key: string): string | null {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  try {
    if (typeof GM_getValue === 'function') {
      const val = GM_getValue(fullKey);
      if (typeof val === 'string' && val.length > 0) return val;
    }
  } catch {
    // fall through to localStorage
  }
  try {
    return window.localStorage.getItem(fullKey);
  } catch {
    return null;
  }
}

export function storageSet(key: string, value: string): void {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(fullKey, value);
    }
  } catch {
    // fall through to localStorage
  }
  try {
    window.localStorage.setItem(fullKey, value);
  } catch {
    // ignore storage quota errors
  }
}

export function storageRemove(key: string): void {
  const fullKey = `${STORAGE_PREFIX}${key}`;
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

export function getActiveApiKey(): { key: string | null; source: 'pda' | 'local' | 'none' } {
  const pdaKey = getInjectedPdaApiKey();
  if (pdaKey) return { key: pdaKey, source: 'pda' };
  const localKey = storageGet('apiKey')?.trim();
  if (localKey && localKey.length >= 8) return { key: localKey, source: 'local' };
  return { key: null, source: 'none' };
}

export async function httpGetJson<T>(url: string): Promise<T> {
  if (typeof PDA_httpGet === 'function') {
    const res = await PDA_httpGet(url, {});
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

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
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

export function formatClock(iso: string | null | undefined, timeDisplay: 'local' | 'tct', clockFormat: '12h' | '24h'): string {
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
