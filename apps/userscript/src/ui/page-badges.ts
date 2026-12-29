import type { OutboundBagItem, PlannedTrip, TravelPlanResult } from '@torn-travel/core';
import { formatDuration, formatMoney } from '../platform';

const BADGE_ATTR = 'data-ttf-badge';
const HIGHLIGHT_ATTR = 'data-ttf-highlight';

/**
 * Sets an input value in a React-safe manner without submitting forms or clicking buttons.
 * Compliant with Torn scripting rules (pre-fill only; player manually taps Buy/Submit).
 */
function setReactInputValue(input: HTMLInputElement, value: number): void {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const text = String(Math.max(1, Math.floor(value)));
  if (nativeSetter) {
    nativeSetter.call(input, text);
  } else {
    input.value = text;
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.focus();
}

function clearOldBadges(): void {
  document.querySelectorAll(`[${BADGE_ATTR}]`).forEach((el) => el.remove());
  document.querySelectorAll(`[${HIGHLIGHT_ATTR}]`).forEach((el) => {
    (el as HTMLElement).style.removeProperty('outline');
    (el as HTMLElement).style.removeProperty('outline-offset');
    el.removeAttribute(HIGHLIGHT_ATTR);
  });
}

function makeBadge(kind: string, text: string, bg: string, fg: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.setAttribute(BADGE_ATTR, kind);
  span.textContent = text;
  span.style.cssText = [
    'display:inline-flex',
    'align-items:center',
    'gap:4px',
    'margin-left:6px',
    'padding:2px 6px',
    'border-radius:999px',
    `background:${bg}`,
    `color:${fg}`,
    'font-size:10px',
    'font-weight:600',
    'line-height:1.2',
    'font-family:ui-monospace,SFMono-Regular,Menlo,monospace',
    'white-space:nowrap',
    'vertical-align:middle',
    'border:1px solid rgba(255,255,255,0.08)',
  ].join(';');
  return span;
}

function makeFillButton(qty: number, findInput: () => HTMLInputElement | null): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute(BADGE_ATTR, 'fill');
  btn.textContent = `Fill ${qty}`;
  btn.title = 'Pre-fills quantity input only (you manually click Buy)';
  btn.style.cssText = [
    'display:inline-flex',
    'align-items:center',
    'margin-left:5px',
    'padding:2px 7px',
    'border-radius:4px',
    'background:#1e3a5f',
    'color:#93c5fd',
    'border:1px solid rgba(147,197,253,0.35)',
    'font-size:10px',
    'font-weight:600',
    'line-height:1.2',
    'cursor:pointer',
    'vertical-align:middle',
  ].join(';');
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const input = findInput();
    if (!input) return;
    setReactInputValue(input, qty);
    btn.textContent = `Filled ${qty}`;
    setTimeout(() => {
      if (btn.isConnected) btn.textContent = `Fill ${qty}`;
    }, 1200);
  });
  return btn;
}

function isInsideTornTools(el: Element): boolean {
  return Boolean(el.closest('[class^="tt-"], [class*=" tt-"], [id^="tt-"], #ttf-hud-host'));
}

function extractItemIdFromImg(root: Element): number | null {
  const img = root.querySelector('img[src*="/images/items/"]');
  if (!img) return null;
  const src = img.getAttribute('src') ?? '';
  const m = src.match(/\/images\/items\/(\d+)\//);
  return m ? Number(m[1]) : null;
}

function applyTravelAgencyBadges(trip: PlannedTrip | undefined): void {
  if (!trip || !trip.countryName || trip.isCurrentTrip) return;
  const targetName = trip.countryName.toLowerCase();
  const shortAlias =
    trip.countryCode === 'uni'
      ? 'uk'
      : trip.countryCode === 'uae'
        ? 'uae'
        : trip.countryCode === 'cay'
          ? 'cayman'
          : targetName;

  // Match country buttons / headings defensively without relying on hashed Travel 2.0 class names.
  const candidates = document.querySelectorAll('h1, h2, h3, h4, button, [role="button"], span, div');
  let marked = 0;
  for (const el of candidates) {
    if (marked >= 2 || isInsideTornTools(el)) continue;
    if (el.children.length > 2) continue;
    const text = (el.textContent ?? '').trim().toLowerCase();
    if (!text || text.length > 28) continue;
    if (text === targetName || text === shortAlias) {
      const card =
        el.closest('li, [role="option"], [data-destination], [class*="country"], [class*="destination"]') ??
        el.parentElement;
      if (card && !isInsideTornTools(card) && !card.hasAttribute(HIGHLIGHT_ATTR)) {
        (card as HTMLElement).style.outline = '1px solid rgba(74,222,128,0.55)';
        (card as HTMLElement).style.outlineOffset = '-1px';
        card.setAttribute(HIGHLIGHT_ATTR, 'country');
      }
      const waitTxt = trip.waitMinutes && trip.waitMinutes > 0 ? ` · Wait ${formatDuration(trip.waitMinutes)}` : '';
      const badge = makeBadge(
        'country',
        `★ +${formatMoney(trip.profitPerHour)}/hr${waitTxt}`,
        'rgba(20,83,45,0.92)',
        '#86efac',
      );
      el.appendChild(badge);
      marked += 1;
    }
  }
}

function applyAbroadShopBadges(trip: PlannedTrip | undefined): void {
  if (!trip) return;
  const buyMap = new Map(trip.items.map((i) => [i.itemId, i]));
  const sellMap = new Map((trip.currentCarryItems ?? []).filter((c) => c.sellableHere).map((c) => [c.itemId, c]));
  if (buyMap.size === 0 && sellMap.size === 0) return;

  const rows = document.querySelectorAll('li, tr, [class*="row"], [class*="item"]');
  const seen = new Set<string>();
  for (const row of rows) {
    if (isInsideTornTools(row)) continue;
    if (row.querySelectorAll('img[src*="/images/items/"]').length !== 1) continue;
    const itemId = extractItemIdFromImg(row);
    if (!itemId) continue;
    const buyItem = buyMap.get(itemId);
    const sellItem = sellMap.get(itemId);
    if (!buyItem && !sellItem) continue;
    const key = `${itemId}:${row.tagName}`;
    if (seen.has(key) || row.querySelector(`[${BADGE_ATTR}]`)) continue;
    seen.add(key);

    (row as HTMLElement).style.outline = buyItem
      ? '1px solid rgba(74,222,128,0.5)'
      : '1px solid rgba(251,191,36,0.55)';
    (row as HTMLElement).style.outlineOffset = '-1px';
    row.setAttribute(HIGHLIGHT_ATTR, buyItem ? 'buy' : 'sell');

    const anchor = row.querySelector('[class*="name"], [class*="title"], strong, b') ?? row;
    if (buyItem) {
      anchor.appendChild(
        makeBadge(
          'buy',
          `Buy ${buyItem.qty} · +${formatMoney(buyItem.profit)}`,
          'rgba(20,83,45,0.92)',
          '#86efac',
        ),
      );
      const qtyInput = row.querySelector<HTMLInputElement>('input[type="text"], input[type="number"]');
      if (qtyInput && !qtyInput.disabled) {
        anchor.appendChild(
          makeFillButton(buyItem.qty, () =>
            row.querySelector<HTMLInputElement>('input[type="text"], input[type="number"]'),
          ),
        );
      }
    } else if (sellItem) {
      anchor.appendChild(
        makeBadge(
          'sell',
          `Sell ${sellItem.qty} · ${formatMoney(sellItem.revenue)}`,
          'rgba(120,53,15,0.92)',
          '#fcd34d',
        ),
      );
    }
  }
}

function applyOutboundShopBadges(outbound: OutboundBagItem[]): void {
  if (outbound.length === 0) return;
  const byId = new Map(outbound.map((o) => [o.itemId, o]));

  const rows = document.querySelectorAll('li, tr, [class*="row"], [class*="item"]');
  const seen = new Set<number>();
  for (const row of rows) {
    if (isInsideTornTools(row)) continue;
    if (row.querySelectorAll('img[src*="/images/items/"]').length !== 1) continue;
    const itemId = extractItemIdFromImg(row);
    if (!itemId || seen.has(itemId)) continue;
    const item = byId.get(itemId);
    if (!item) continue;
    seen.add(itemId);

    (row as HTMLElement).style.outline = '1px solid rgba(251,191,36,0.5)';
    (row as HTMLElement).style.outlineOffset = '-1px';
    row.setAttribute(HIGHLIGHT_ATTR, 'outbound');
    const anchor = row.querySelector('[class*="name"], [class*="title"], strong, b') ?? row;
    anchor.appendChild(
      makeBadge(
        'outbound',
        `Out: ${item.qty}× ≤ ${formatMoney(item.buyPrice)}`,
        'rgba(120,53,15,0.92)',
        '#fcd34d',
      ),
    );
    const qtyInput = row.querySelector<HTMLInputElement>('input[type="text"], input[type="number"]');
    if (qtyInput && !qtyInput.disabled) {
      anchor.appendChild(
        makeFillButton(item.qty, () =>
          row.querySelector<HTMLInputElement>('input[type="text"], input[type="number"]'),
        ),
      );
    }
  }
}

/**
 * Safely applies non-destructive TornTools-compatible highlight badges and single-click
 * quantity pre-fill helpers (never submits forms or triggers game actions).
 */
export function syncPageBadges(
  plan: TravelPlanResult | null,
  betaMode: boolean,
  enabled: boolean,
): void {
  clearOldBadges();
  if (!enabled || !plan || plan.trips.length === 0) return;

  const url = window.location.href;
  const firstTrip = plan.trips[0];

  if (url.includes('sid=travel')) {
    if (firstTrip.currentPhase === 'in_abroad') {
      applyAbroadShopBadges(firstTrip);
    } else if (!firstTrip.isCurrentTrip) {
      applyTravelAgencyBadges(firstTrip);
    }
  } else if (betaMode && (url.includes('shops.php') || url.includes('sid=ItemMarket'))) {
    const nextOutbound = plan.trips.find((t) => !t.isCurrentTrip && (t.outboundItems?.length ?? 0) > 0);
    if (nextOutbound?.outboundItems) {
      applyOutboundShopBadges(nextOutbound.outboundItems);
    }
  }
}
