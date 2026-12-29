import {
  formatCashInputValue,
  parseCashInput,
  type OutboundBuySource,
  type PlannerSettings,
  type PriceSource,
  type StockLiquidity,
  type TravelMethod,
  type TravelPlanResult,
  type UserTravelStatus,
} from '@torn-travel/core';
import {
  formatClock,
  formatDuration,
  formatMoney,
  safeProfileImageUrl,
  storageGet,
  storageSet,
  triggerOptInAlert,
} from '../platform';
import { encodeSettingsCode } from '../settings-codec';

export interface AlertPrefs {
  landing: boolean;
  barsFull: boolean;
  restockReady: boolean;
  sound: boolean;
  vibrate: boolean;
  notify: boolean;
}

export interface HudState {
  plan: TravelPlanResult | null;
  settings: PlannerSettings;
  user: UserTravelStatus | null;
  keySource: 'pda' | 'local' | 'none';
  betaMode: boolean;
  badgesEnabled: boolean;
  liquidityFilter: 'all' | StockLiquidity;
  alerts: AlertPrefs;
  marketAgeMin: number | null;
  etagHit: boolean;
  errorMessage: string | null;
  loading: boolean;
}

export interface HudActions {
  onUpdateSettings: (patch: Partial<PlannerSettings>) => void;
  onToggleBeta: () => void;
  onToggleBadges: () => void;
  onSetLiquidityFilter: (filter: 'all' | StockLiquidity) => void;
  onUpdateAlerts: (patch: Partial<AlertPrefs>) => void;
  onSaveApiKey: (rawKey: string) => void;
  onRemoveApiKey: () => void;
  onImportCode: (code: string) => string | null;
  onRefresh: () => void;
}

const STYLES = `
  :host {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 12px;
    color: #eceef2;
  }
  * { box-sizing: border-box; }
  .ttf-pill {
    position: fixed;
    right: 12px;
    z-index: 9990;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 999px;
    border: 1px solid #2b313d;
    background: #0b0c0e;
    color: #eceef2;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
    touch-action: none;
    user-select: none;
    font-size: 12px;
    font-weight: 600;
  }
  .ttf-pill:hover { border-color: #4c5463; }
  .ttf-dot { width: 7px; height: 7px; border-radius: 50%; background: #4ade80; flex-shrink: 0; }
  .ttf-dot.amber { background: #fbbf24; }
  .ttf-dot.red { background: #f87171; }
  .ttf-dot.low { background: #a78bfa; }
  .ttf-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .ttf-green { color: #4ade80; }
  .ttf-amber { color: #fbbf24; }
  .ttf-muted { color: #838c9d; }
  .ttf-red { color: #f87171; }
  .ttf-drawer {
    position: fixed;
    right: 12px;
    z-index: 9995;
    width: min(376px, calc(100vw - 24px));
    max-height: min(76vh, 650px);
    display: flex;
    flex-direction: column;
    border-radius: 12px;
    border: 1px solid #262b35;
    background: #0b0c0e;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.68);
    overflow: hidden;
  }
  .ttf-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 12px;
    border-bottom: 1px solid #20242c;
    background: #0b0c0e;
  }
  .ttf-brand { font-size: 13px; font-weight: 700; letter-spacing: -0.02em; }
  .ttf-brand span { color: #555d6e; }
  .ttf-tabs {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
    padding: 6px 12px;
    border-bottom: 1px solid #20242c;
    background: #0b0c0e;
  }
  .ttf-body { overflow-y: auto; padding: 11px; display: flex; flex-direction: column; gap: 9px; background: #0f1115; }
  .ttf-card { border: 1px solid #20242c; background: #111317; border-radius: 8px; padding: 9px 10px; }
  .ttf-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .ttf-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
  .ttf-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 600;
    background: #1a1e26;
    color: #9aa3b2;
    border: 1px solid #252a34;
  }
  .ttf-chip.wait, .ttf-chip.beta { background: rgba(251, 191, 36, 0.14); color: #fbbf24; border-color: rgba(251, 191, 36, 0.3); }
  .ttf-chip.safe { background: rgba(74, 222, 128, 0.14); color: #86efac; border-color: rgba(74, 222, 128, 0.28); }
  .ttf-chip.live { background: rgba(59, 130, 246, 0.16); color: #93c5fd; border-color: rgba(59, 130, 246, 0.3); }
  .ttf-chip.high { background: rgba(248, 113, 113, 0.14); color: #fca5a5; border-color: rgba(248, 113, 113, 0.3); }
  .ttf-btn {
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid #262b35;
    background: #161a22;
    color: #eceef2;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    min-height: 28px;
  }
  .ttf-btn:hover { border-color: #4c5463; }
  .ttf-btn.primary { background: #eceef2; color: #0b0c0e; border-color: #eceef2; font-weight: 600; }
  .ttf-btn.danger { color: #fca5a5; border-color: #4a2020; background: #1a0f0f; }
  .ttf-btn.sm { padding: 2px 6px; font-size: 10px; min-height: 22px; }
  .ttf-input, .ttf-select {
    width: 100%;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid #262b35;
    background: #0b0c0e;
    color: #eceef2;
    font-size: 12px;
  }
  .ttf-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .ttf-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 0;
    font-size: 11px;
    color: #c9d0dc;
    cursor: pointer;
  }
  .ttf-link { color: #93c5fd; text-decoration: none; font-size: 11px; }
  .ttf-link:hover { text-decoration: underline; }
  .ttf-trip-list { display: flex; flex-direction: column; gap: 5px; }
  .ttf-trip-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 6px;
    background: #0b0c0e;
    border: 1px solid #1e222a;
    font-size: 11px;
  }
  .ttf-notice {
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 11px;
    line-height: 1.35;
    border: 1px solid #3d3320;
    background: #17140d;
    color: #fcd34d;
  }
  .ttf-err {
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 11px;
    border: 1px solid #4a2020;
    background: #1a0f0f;
    color: #fca5a5;
  }
  .ttf-hr { height: 1px; background: #20242c; margin: 5px 0; }
  .ttf-avatar { width: 22px; height: 22px; border-radius: 999px; object-fit: cover; border: 1px solid #2b313d; }
`;

const PRICE_SOURCE_OPTIONS: Array<[PriceSource, string]> = [
  ['auto', 'Best assured'],
  ['city_shop', 'City Shop'],
  ['flightclub', 'Flight Club'],
  ['trader_price', 'Traders avg'],
  ['bazaar_average', 'Bazaar avg'],
  ['market_price', 'Item Market'],
  ['lowest_price', 'Lowest listing'],
];

function tornBuyUrl(itemId: number, itemName: string, buySource: OutboundBuySource): string {
  if (buySource === 'city_buy') return 'https://www.torn.com/shops.php';
  return `https://www.torn.com/page.php?sid=ItemMarket#/market/view=search&itemID=${itemId}&itemName=${encodeURIComponent(itemName)}`;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class TornTravelHud {
  private readonly host: HTMLDivElement;
  private readonly shadow: ShadowRoot;
  private readonly actions: HudActions;
  private open = false;
  private editingKey = false;
  private bottomOffsetPx = 56;
  private activeTab: 'plan' | 'prices' | 'alerts' | 'settings' = 'plan';
  private lastState: HudState | null = null;
  private feedbackMsg: string | null = null;

  constructor(actions: HudActions) {
    this.actions = actions;
    const savedOffset = Number(storageGet('hudBottomPx') ?? 56);
    if (Number.isFinite(savedOffset) && savedOffset >= 12 && savedOffset <= 420) {
      this.bottomOffsetPx = Math.round(savedOffset);
    }

    const existing = document.getElementById('ttf-hud-host');
    if (existing) existing.remove();

    this.host = document.createElement('div');
    this.host.id = 'ttf-hud-host';
    this.shadow = this.host.attachShadow({ mode: 'open' });
    document.body.appendChild(this.host);
  }

  public render(state: HudState): void {
    this.lastState = state;
    this.shadow.replaceChildren();

    const style = document.createElement('style');
    style.textContent = STYLES;
    this.shadow.appendChild(style);

    if (!this.open) {
      this.shadow.appendChild(this.buildPill(state));
    } else {
      this.shadow.appendChild(this.buildDrawer(state));
    }
  }

  private buildPill(state: HudState): HTMLButtonElement {
    const pill = el('button', 'ttf-pill');
    pill.type = 'button';
    pill.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;

    const first = state.plan?.trips[0];
    const isLowLevel = typeof state.user?.level === 'number' && state.user.level < 15;
    const dotCls = state.errorMessage
      ? 'red'
      : isLowLevel
        ? 'low'
        : first?.stockDotColor === 'red'
          ? 'red'
          : first?.stockDotColor === 'amber' || state.betaMode
            ? 'amber'
            : '';
    pill.appendChild(el('span', `ttf-dot${dotCls ? ` ${dotCls}` : ''}`));

    if (state.loading && !first) {
      pill.appendChild(el('span', 'ttf-muted', 'torn.travel…'));
    } else if (first) {
      pill.appendChild(el('span', '', first.countryName));
      if (first.waitMinutes && first.waitMinutes > 0) {
        pill.appendChild(el('span', 'ttf-chip wait ttf-mono', `Wait ${formatDuration(first.waitMinutes)}`));
      }
      if (first.profit > 0) {
        pill.appendChild(el('span', 'ttf-mono ttf-green', `+${formatMoney(first.profit)}`));
      }
    } else {
      pill.appendChild(el('span', '', 'torn.travel'));
    }

    let startY = 0;
    let startBottom = this.bottomOffsetPx;
    let dragged = false;
    pill.addEventListener('pointerdown', (e) => {
      startY = e.clientY;
      startBottom = this.bottomOffsetPx;
      dragged = false;
      pill.setPointerCapture(e.pointerId);
    });
    pill.addEventListener('pointermove', (e) => {
      if (!pill.hasPointerCapture(e.pointerId)) return;
      const dy = startY - e.clientY;
      if (Math.abs(dy) > 6) {
        dragged = true;
        const maxBottom = Math.max(120, window.innerHeight - 80);
        this.bottomOffsetPx = Math.max(12, Math.min(maxBottom, Math.round(startBottom + dy)));
        pill.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;
      }
    });
    pill.addEventListener('pointerup', (e) => {
      if (pill.hasPointerCapture(e.pointerId)) pill.releasePointerCapture(e.pointerId);
      if (dragged) storageSet('hudBottomPx', String(this.bottomOffsetPx));
      else {
        this.open = true;
        if (this.lastState) this.render(this.lastState);
      }
    });
    return pill;
  }

  private buildDrawer(state: HudState): HTMLDivElement {
    const drawer = el('div', 'ttf-drawer');
    drawer.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;

    const head = el('div', 'ttf-head');
    const brandWrap = el('div', 'ttf-wrap');
    const brand = el('div', 'ttf-brand');
    brand.append('torn', el('span', '', '.'), 'travel');
    brandWrap.appendChild(brand);
    if (state.betaMode) brandWrap.appendChild(el('span', 'ttf-chip beta', 'BETA'));
    brandWrap.appendChild(el('span', 'ttf-chip', 'v3'));
    head.appendChild(brandWrap);

    const headRight = el('div', 'ttf-wrap');
    const safeAvatar = safeProfileImageUrl(state.user?.profileImageUrl);
    if (safeAvatar) {
      const img = document.createElement('img');
      img.className = 'ttf-avatar';
      img.src = safeAvatar;
      img.alt = state.user?.name ?? 'Torn avatar';
      img.referrerPolicy = 'no-referrer';
      headRight.appendChild(img);
    }
    const betaBtn = el('button', `ttf-btn sm${state.betaMode ? ' primary' : ''}`, 'BETA');
    betaBtn.type = 'button';
    betaBtn.addEventListener('click', () => this.actions.onToggleBeta());
    const refreshBtn = el('button', 'ttf-btn sm', state.loading ? '…' : '↻');
    refreshBtn.type = 'button';
    refreshBtn.title = 'Refresh feed & profile';
    refreshBtn.addEventListener('click', () => this.actions.onRefresh());
    const closeBtn = el('button', 'ttf-btn sm', '×');
    closeBtn.type = 'button';
    closeBtn.title = 'Collapse';
    closeBtn.addEventListener('click', () => {
      this.open = false;
      if (this.lastState) this.render(this.lastState);
    });
    headRight.append(betaBtn, refreshBtn, closeBtn);
    head.appendChild(headRight);
    drawer.appendChild(head);

    const tabs = el('div', 'ttf-tabs');
    for (const [key, label] of [
      ['plan', 'Plan'],
      ['prices', 'Prices'],
      ['alerts', 'Alerts'],
      ['settings', 'Settings'],
    ] as const) {
      const b = el('button', `ttf-btn sm${this.activeTab === key ? ' primary' : ''}`, label);
      b.type = 'button';
      b.addEventListener('click', () => {
        this.activeTab = key;
        this.feedbackMsg = null;
        if (this.lastState) this.render(this.lastState);
      });
      tabs.appendChild(b);
    }
    drawer.appendChild(tabs);

    const body = el('div', 'ttf-body');
    if (state.errorMessage) body.appendChild(el('div', 'ttf-err', state.errorMessage));
    if (state.plan?.eventNotice) {
      body.appendChild(
        el('div', 'ttf-notice', `${state.plan.eventNotice.name}: ${state.plan.eventNotice.note}`),
      );
    }
    if (typeof state.user?.level === 'number' && state.user.level < 15) {
      body.appendChild(
        el(
          'div',
          'ttf-notice',
          `Level ${state.user.level}: overseas travel unlocks at Level 15. Feel free to explore routes ahead of time.`,
        ),
      );
    }
    if (this.feedbackMsg) body.appendChild(el('div', 'ttf-card ttf-green', this.feedbackMsg));

    if (this.activeTab === 'plan') this.buildPlanBody(body, state);
    else if (this.activeTab === 'prices') this.buildPricesBody(body, state);
    else if (this.activeTab === 'alerts') this.buildAlertsBody(body, state);
    else this.buildSettingsBody(body, state);

    drawer.appendChild(body);
    return drawer;
  }

  private buildPlanBody(body: HTMLDivElement, state: HudState): void {
    const trips = (state.plan?.trips ?? []).filter((t) =>
      state.liquidityFilter === 'all' ? true : !t.primaryLiquidity || t.primaryLiquidity === state.liquidityFilter,
    );
    const first = trips[0];

    // 15s Landing Companion checklist when flying <= 15m or already abroad
    if (
      first &&
      first.isCurrentTrip &&
      (first.currentPhase === 'in_abroad' ||
        (first.currentPhase === 'flying_to' && first.landAbroadAt && (Date.parse(first.landAbroadAt) - Date.now()) / 60_000 <= 15))
    ) {
      const comp = el('div', 'ttf-card');
      comp.style.borderColor = '#4d3b17';
      const head = el('div', 'ttf-row');
      head.appendChild(el('strong', 'ttf-amber', '15s Landing Companion'));
      head.appendChild(
        el(
          'span',
          'ttf-chip wait ttf-mono',
          first.currentPhase === 'in_abroad'
            ? 'Abroad now'
            : `ETA ${formatDuration(Math.max(1, Math.ceil((Date.parse(first.landAbroadAt!) - Date.now()) / 60_000)))}`,
        ),
      );
      comp.appendChild(head);
      const sellList = (first.currentCarryItems ?? []).filter((c) => c.sellableHere);
      if (sellList.length > 0) {
        comp.appendChild(
          el(
            'div',
            'ttf-muted',
            `1. Sell ${sellList.map((s) => `${s.qty}× ${s.itemName}`).join(', ')} (+${formatMoney(first.currentCarryRevenue ?? 0)})`,
          ),
        );
      }
      if (first.items.length > 0) {
        comp.appendChild(
          el(
            'div',
            'ttf-green',
            `${sellList.length > 0 ? '2' : '1'}. Buy ${first.items.map((b) => `${b.qty}× ${b.itemName}`).join(', ')}`,
          ),
        );
      }
      comp.appendChild(el('div', 'ttf-muted', '3. Board return flight immediately after buying.'));
      body.appendChild(comp);
    }

    if (!first) {
      body.appendChild(
        el('div', 'ttf-card ttf-muted', 'No trips match your current settings, liquidity filter, or window.'),
      );
    } else {
      const card = el('div', 'ttf-card');
      const top = el('div', 'ttf-row');
      const titleWrap = el('div', 'ttf-wrap');
      const dot = el(
        'span',
        `ttf-dot${first.stockDotColor === 'red' ? ' red' : first.stockDotColor === 'amber' ? ' amber' : ''}`,
      );
      titleWrap.appendChild(dot);
      titleWrap.appendChild(el('strong', '', first.countryName));
      if (first.isCurrentTrip) {
        titleWrap.appendChild(
          el(
            'span',
            'ttf-chip live',
            first.currentPhase === 'in_abroad' ? 'Abroad' : first.currentPhase === 'returning' ? 'Returning' : 'In flight',
          ),
        );
      }
      if (first.waitMinutes && first.waitMinutes > 0) {
        titleWrap.appendChild(el('span', 'ttf-chip wait ttf-mono', `Wait ${formatDuration(first.waitMinutes)}`));
      }
      if (state.betaMode && first.carryFlightCash === 0) {
        titleWrap.appendChild(el('span', 'ttf-chip safe ttf-mono', 'Fly $0'));
      }
      top.append(titleWrap, el('span', 'ttf-mono ttf-green', first.profit > 0 ? `+${formatMoney(first.profit)}` : '—'));
      card.appendChild(top);

      const metaParts = [
        `${formatClock(first.departAt, state.settings.timeDisplay, state.settings.clockFormat)} → ${formatClock(first.returnAt ?? first.landAbroadAt, state.settings.timeDisplay, state.settings.clockFormat)}`,
        formatDuration(first.durationMinutes),
        state.betaMode && first.buyHereCash !== undefined
          ? `Here ${formatMoney(first.buyHereCash)} · Fly ${formatMoney(first.carryFlightCash ?? 0)}`
          : `Carry ${formatMoney(first.totalCashNeeded)}`,
      ];
      const meta = el('div', 'ttf-mono ttf-muted', metaParts.join(' · '));
      meta.style.cssText = 'margin-top:4px;font-size:10px;';
      card.appendChild(meta);

      if (first.mugRiskNote && (first.mugRiskLevel === 'high' || first.mugRiskLevel === 'elevated')) {
        const mug = el('div', first.mugRiskLevel === 'high' ? 'ttf-err' : 'ttf-notice', first.mugRiskNote);
        mug.style.marginTop = '6px';
        card.appendChild(mug);
      }

      if (first.items.length > 0) {
        const box = el('div');
        box.style.cssText = 'margin-top:6px;display:flex;flex-direction:column;gap:3px;';
        for (const bi of first.items) {
          const line = el('div', 'ttf-row');
          line.append(
            el('span', '', `${bi.qty}× ${bi.itemName}`),
            el('span', 'ttf-mono ttf-green', `+${formatMoney(bi.profit)}`),
          );
          box.appendChild(line);
        }
        card.appendChild(box);
      }

      if (state.betaMode && (!first.outboundItems || first.outboundItems.length === 0) && first.noOutboundReason) {
        card.appendChild(el('div', 'ttf-hr'));
        const reasonEl = el('div', 'ttf-muted', `Out: ${first.noOutboundReason}`);
        reasonEl.style.fontSize = '10px';
        card.appendChild(reasonEl);
      } else if (state.betaMode && first.outboundItems && first.outboundItems.length > 0) {
        card.appendChild(el('div', 'ttf-hr'));
        const lbl = el('div', 'ttf-amber', 'Pack outbound (sell)');
        lbl.style.fontSize = '10px';
        card.appendChild(lbl);
        for (const oi of first.outboundItems) {
          const wrap = el('div');
          wrap.style.marginTop = '3px';
          const row = el('div', 'ttf-row');
          const a = el('a', 'ttf-link', `${oi.qty}× ${oi.itemName} ↗`);
          a.href = tornBuyUrl(oi.itemId, oi.itemName, oi.buySource);
          a.target = '_blank';
          a.rel = 'noreferrer noopener';
          const badges = el('div', 'ttf-wrap');
          if (oi.cityStockVerified && oi.cityInStock !== undefined) {
            badges.appendChild(el('span', 'ttf-chip safe', `${oi.cityInStock} in shop`));
          }
          if (oi.listingVerified !== undefined) {
            badges.appendChild(
              el('span', `ttf-chip ${oi.listingVerified ? 'safe' : 'wait'}`, oi.listingVerified ? 'live mkt' : oi.isUniqueEquip ? '1× uniq' : '1× est'),
            );
          }
          row.append(a, badges);
          const sub = el(
            'div',
            'ttf-mono ttf-muted',
            `${formatMoney(oi.buyPrice)} → ${formatMoney(oi.sellPrice)} (+${formatMoney(oi.profit)})`,
          );
          sub.style.fontSize = '10px';
          wrap.append(row, sub);
          card.appendChild(wrap);
        }
      }

      if (first.predictedStockOnLanding !== null && first.predictedStockOnLanding !== undefined) {
        const band =
          first.conformalLowMin !== null && first.conformalLowMin !== undefined && first.conformalHighMin !== null && first.conformalHighMin !== undefined
            ? ` · Band ${first.conformalLowMin}–${first.conformalHighMin}m`
            : '';
        const liq = first.primaryLiquidity ? ` · ${first.primaryLiquidity}` : '';
        const stockText = first.isLiveSnapshot
          ? `Live stock: ${first.predictedStockOnLanding.toLocaleString()}${liq}`
          : `Est. on landing: ~${first.predictedStockOnLanding.toLocaleString()}${band}${liq}`;
        const stockLine = el('div', 'ttf-mono ttf-muted', stockText);
        stockLine.style.cssText = 'margin-top:6px;font-size:10px;';
        card.appendChild(stockLine);
      }

      body.appendChild(card);

      if (trips.length > 1) {
        const listLabel = el('div', 'ttf-muted', `Next trips (${trips.length - 1})`);
        listLabel.style.fontSize = '10px';
        body.appendChild(listLabel);
        const list = el('div', 'ttf-trip-list');
        for (const t of trips.slice(1, 7)) {
          const item = el('div', 'ttf-trip-item');
          const left = el('div');
          const labelRow = el('div', 'ttf-wrap');
          const d = el(
            'span',
            `ttf-dot${t.stockDotColor === 'red' ? ' red' : t.stockDotColor === 'amber' ? ' amber' : ''}`,
          );
          labelRow.append(d, el('span', '', t.items[0] ? `${t.countryName} · ${t.items[0].qty}× ${t.items[0].itemName}` : t.countryName));
          left.appendChild(labelRow);
          const sub = el(
            'div',
            'ttf-mono ttf-muted',
            `${formatClock(t.departAt, state.settings.timeDisplay, state.settings.clockFormat)}${t.waitMinutes ? ` · wait ${formatDuration(t.waitMinutes)}` : ''}${state.betaMode && t.carryFlightCash === 0 ? ' · Fly $0' : ''}`,
          );
          sub.style.fontSize = '10px';
          left.appendChild(sub);
          item.append(left, el('span', 'ttf-mono ttf-green', `+${formatMoney(t.profit)}`));
          list.appendChild(item);
        }
        body.appendChild(list);
      }
    }

    const foot = el('div', 'ttf-row');
    const age = state.marketAgeMin !== null ? `Feed ${state.marketAgeMin}m ago${state.etagHit ? ' (304)' : ''}` : 'Feed ready';
    foot.appendChild(el('span', 'ttf-mono ttf-muted', age));
    const link = el('a', 'ttf-link', 'Full web planner ↗');
    link.href = 'https://torn-travel-free.vercel.app';
    link.target = '_blank';
    link.rel = 'noreferrer noopener';
    foot.appendChild(link);
    body.appendChild(foot);
  }

  private buildPricesBody(body: HTMLDivElement, state: HudState): void {
    const card = el('div', 'ttf-card');
    card.appendChild(el('div', 'ttf-muted', 'Sell price source'));
    const sel = el('select', 'ttf-select');
    sel.style.marginTop = '5px';
    for (const [val, label] of PRICE_SOURCE_OPTIONS) {
      const opt = el('option', '', label);
      opt.value = val;
      opt.selected = state.settings.priceSource === val;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => {
      this.actions.onUpdateSettings({ priceSource: sel.value as PriceSource });
    });
    card.appendChild(sel);

    const taxRow = el('label', 'ttf-toggle');
    taxRow.style.marginTop = '6px';
    taxRow.appendChild(el('span', '', 'Market tax (−5% on Item Market only)'));
    const taxCb = document.createElement('input');
    taxCb.type = 'checkbox';
    taxCb.checked = state.settings.applyMarketTax;
    taxCb.addEventListener('change', () => this.actions.onUpdateSettings({ applyMarketTax: taxCb.checked }));
    taxRow.appendChild(taxCb);
    card.appendChild(taxRow);

    card.appendChild(el('div', 'ttf-hr'));
    card.appendChild(el('div', 'ttf-muted', 'Liquidity filter'));
    const liqWrap = el('div', 'ttf-wrap');
    liqWrap.style.marginTop = '5px';
    for (const [val, label] of [
      ['all', 'All'],
      ['instant', 'Instant'],
      ['fast', 'Fast'],
      ['moderate', 'Moderate'],
    ] as const) {
      const btn = el('button', `ttf-btn sm${state.liquidityFilter === val ? ' primary' : ''}`, label);
      btn.type = 'button';
      btn.addEventListener('click', () => this.actions.onSetLiquidityFilter(val));
      liqWrap.appendChild(btn);
    }
    card.appendChild(liqWrap);
    body.appendChild(card);

    // Quick blacklist toggles for currently suggested inbound & outbound items
    const blCard = el('div', 'ttf-card');
    blCard.appendChild(el('div', 'ttf-muted', 'Quick blacklist (current plan)'));
    const blCount = state.settings.blacklistedItemIds.length + (state.settings.blacklistedOutboundItemIds?.length ?? 0);
    const first = state.plan?.trips[0];
    const itemsWrap = el('div', 'ttf-wrap');
    itemsWrap.style.marginTop = '6px';
    if (first?.items[0]) {
      const bi = first.items[0];
      const b = el('button', 'ttf-btn sm danger', `Hide in: ${bi.itemName}`);
      b.type = 'button';
      b.addEventListener('click', () => {
        const next = [...new Set([...state.settings.blacklistedItemIds, bi.itemId])];
        this.actions.onUpdateSettings({ blacklistedItemIds: next });
      });
      itemsWrap.appendChild(b);
    }
    if (state.betaMode && first?.outboundItems?.[0]) {
      const oi = first.outboundItems[0];
      const b = el('button', 'ttf-btn sm danger', `Hide out: ${oi.itemName}`);
      b.type = 'button';
      b.addEventListener('click', () => {
        const cur = state.settings.blacklistedOutboundItemIds ?? [];
        this.actions.onUpdateSettings({ blacklistedOutboundItemIds: [...new Set([...cur, oi.itemId])] });
      });
      itemsWrap.appendChild(b);
    }
    if (itemsWrap.children.length === 0) {
      itemsWrap.appendChild(el('span', 'ttf-muted', 'No items to hide from current plan.'));
    }
    blCard.appendChild(itemsWrap);
    if (blCount > 0) {
      const clr = el('button', 'ttf-btn sm', `Reset blacklists (${blCount})`);
      clr.type = 'button';
      clr.style.marginTop = '6px';
      clr.addEventListener('click', () => {
        this.actions.onUpdateSettings({ blacklistedItemIds: [], blacklistedOutboundItemIds: [] });
      });
      blCard.appendChild(clr);
    }
    body.appendChild(blCard);
  }

  private buildAlertsBody(body: HTMLDivElement, state: HudState): void {
    const card = el('div', 'ttf-card');
    card.appendChild(el('div', 'ttf-muted', 'Opt-in alerts (active tab only)'));
    const addAlertToggle = (label: string, key: keyof AlertPrefs) => {
      const row = el('label', 'ttf-toggle');
      row.appendChild(el('span', '', label));
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.alerts[key];
      cb.addEventListener('change', async () => {
        if (key === 'notify' && cb.checked && typeof Notification !== 'undefined' && Notification.permission === 'default') {
          try {
            await Notification.requestPermission();
          } catch {
            // ignore
          }
        }
        this.actions.onUpdateAlerts({ [key]: cb.checked });
      });
      row.appendChild(cb);
      card.appendChild(row);
    };

    addAlertToggle('Landing soon (≤ 2m left)', 'landing');
    addAlertToggle('Energy / Nerve full', 'barsFull');
    addAlertToggle('Next trip restock window ready', 'restockReady');
    card.appendChild(el('div', 'ttf-hr'));
    addAlertToggle('Browser Notification', 'notify');
    addAlertToggle('Soft chime sound', 'sound');
    addAlertToggle('Mobile vibration (PDA)', 'vibrate');

    const testBtn = el('button', 'ttf-btn', 'Test alert');
    testBtn.type = 'button';
    testBtn.style.cssText = 'margin-top:8px;width:100%;';
    testBtn.addEventListener('click', () => {
      triggerOptInAlert('torn.travel Free', 'Alerts are working on this tab.', {
        notify: state.alerts.notify,
        sound: state.alerts.sound,
        vibrate: state.alerts.vibrate,
      });
      this.feedbackMsg = 'Test alert triggered.';
      if (this.lastState) this.render(this.lastState);
    });
    card.appendChild(testBtn);
    body.appendChild(card);
  }

  private buildSettingsBody(body: HTMLDivElement, state: HudState): void {
    const card = el('div', 'ttf-card');
    const grid = el('div', 'ttf-grid2');

    const capWrap = el('label');
    capWrap.appendChild(el('div', 'ttf-muted', 'Capacity'));
    const capInput = el('input', 'ttf-input ttf-mono');
    capInput.type = 'number';
    capInput.min = '1';
    capInput.max = '100';
    capInput.value = String(state.settings.capacity);
    capInput.addEventListener('change', () => {
      const v = Math.max(1, Math.min(100, Math.floor(Number(capInput.value) || 10)));
      this.actions.onUpdateSettings({ capacity: v });
    });
    capWrap.appendChild(capInput);

    const methodWrap = el('label');
    methodWrap.appendChild(el('div', 'ttf-muted', 'Travel method'));
    const sel = el('select', 'ttf-select');
    for (const [val, label] of [
      ['standard', 'Standard'],
      ['airstrip', 'Airstrip'],
      ['private', 'WLT Private'],
      ['business', 'BCT Business'],
    ] as Array<[TravelMethod, string]>) {
      const opt = el('option', '', label);
      opt.value = val;
      opt.selected = state.settings.travelMethod === val;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => {
      this.actions.onUpdateSettings({ travelMethod: sel.value as TravelMethod });
    });
    methodWrap.appendChild(sel);
    grid.append(capWrap, methodWrap);
    card.appendChild(grid);

    // Typeable shorthand cash fields (10k, 1.5m, 0, blank/∞)
    const cashGrid = el('div', 'ttf-grid2');
    cashGrid.style.marginTop = '6px';
    const makeCashField = (label: string, val: number | null | undefined, onCommit: (n: number | null) => void) => {
      const wrap = el('label');
      wrap.appendChild(el('div', 'ttf-muted', label));
      const inp = el('input', 'ttf-input ttf-mono');
      inp.placeholder = '∞ (e.g. 1.5m)';
      inp.value = formatCashInputValue(val);
      inp.addEventListener('change', () => {
        const res = parseCashInput(inp.value);
        if (res.ok) onCommit(res.value);
        else {
          this.feedbackMsg = 'Use formats like 10k, 1.5m, 0, or blank for ∞.';
          if (this.lastState) this.render(this.lastState);
        }
      });
      wrap.appendChild(inp);
      return wrap;
    };
    cashGrid.appendChild(
      makeCashField('Fly with cash', state.settings.maxCarryFlightCash, (n) =>
        this.actions.onUpdateSettings({ maxCarryFlightCash: n }),
      ),
    );
    if (state.betaMode) {
      cashGrid.appendChild(
        makeCashField('Torn buy budget', state.settings.maxCashPerTrip, (n) =>
          this.actions.onUpdateSettings({ maxCashPerTrip: n }),
        ),
      );
    }
    card.appendChild(cashGrid);

    const addToggle = (label: string, checked: boolean, onToggle: (next: boolean) => void, disabled = false) => {
      const row = el('label', 'ttf-toggle');
      if (disabled) row.style.opacity = '0.45';
      row.appendChild(el('span', '', label));
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = checked;
      cb.disabled = disabled;
      cb.addEventListener('change', () => onToggle(cb.checked));
      row.appendChild(cb);
      card.appendChild(row);
    };

    card.appendChild(el('div', 'ttf-hr'));
    addToggle('Respect abroad stock (≥75% only)', state.settings.respectAbroadStock, (v) =>
      this.actions.onUpdateSettings({ respectAbroadStock: v }),
    );
    if (state.betaMode) {
      addToggle('Buy in Torn City shops only', state.settings.outboundCityOnly ?? true, (v) =>
        this.actions.onUpdateSettings({ outboundCityOnly: v }),
      );
      addToggle('Include weapons & armor (outbound)', state.settings.outboundIncludeWeapons ?? false, (v) =>
        this.actions.onUpdateSettings({ outboundIncludeWeapons: v }),
      );
    }
    if (state.settings.respectAbroadStock) {
      const floorRow = el('div', 'ttf-row');
      floorRow.appendChild(el('span', 'ttf-muted', 'Min stock on landing'));
      const floorInp = el('input', 'ttf-input ttf-mono');
      floorInp.type = 'number';
      floorInp.min = '0';
      floorInp.max = '50000';
      floorInp.style.width = '90px';
      floorInp.value = String(state.settings.minStockOnLanding ?? 1000);
      floorInp.addEventListener('change', () => {
        const v = Math.max(0, Math.min(50_000, Math.floor(Number(floorInp.value) || 0)));
        this.actions.onUpdateSettings({ minStockOnLanding: v });
      });
      floorRow.appendChild(floorInp);
      card.appendChild(floorRow);
    }
    addToggle(
      'Pause for next trip restock',
      state.settings.allowPausesForRestock,
      (v) => this.actions.onUpdateSettings({ allowPausesForRestock: v }),
      !state.settings.respectAbroadStock,
    );
    addToggle('Mailing book (−25% flight time)', state.settings.mailingBook, (v) =>
      this.actions.onUpdateSettings({ mailingBook: v }),
    );
    addToggle('Page highlights & Fill buttons', state.badgesEnabled, () => this.actions.onToggleBadges());
    body.appendChild(card);

    // Sync settings via tt3: / tt2:
    const syncCard = el('div', 'ttf-card');
    syncCard.appendChild(el('div', 'ttf-muted', 'Sync settings (tt3: / tt2: code)'));
    const codeInput = el('input', 'ttf-input ttf-mono');
    codeInput.placeholder = 'Paste tt3:... or tt2:... code';
    codeInput.style.marginTop = '5px';
    syncCard.appendChild(codeInput);
    const btnRow = el('div', 'ttf-grid2');
    btnRow.style.marginTop = '6px';
    const expBtn = el('button', 'ttf-btn sm', 'Copy tt3 code');
    expBtn.type = 'button';
    expBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(encodeSettingsCode(state.settings));
        this.feedbackMsg = 'tt3 settings code copied.';
      } catch {
        this.feedbackMsg = 'Clipboard blocked — use web Export.';
      }
      if (this.lastState) this.render(this.lastState);
    });
    const impBtn = el('button', 'ttf-btn sm primary', 'Import code');
    impBtn.type = 'button';
    impBtn.addEventListener('click', () => {
      const err = this.actions.onImportCode(codeInput.value);
      this.feedbackMsg = err ?? 'Settings imported.';
      if (this.lastState) this.render(this.lastState);
    });
    btnRow.append(expBtn, impBtn);
    syncCard.appendChild(btnRow);
    body.appendChild(syncCard);

    // API key manager (swap/edit/remove without exposing key text!)
    const keyCard = el('div', 'ttf-card');
    if (state.keySource === 'pda') {
      keyCard.appendChild(el('div', 'ttf-green', 'API key synced from Torn PDA'));
      keyCard.appendChild(el('div', 'ttf-muted', 'Injected locally by PDA; sent only to api.torn.com.'));
    } else if (state.keySource === 'local' && !this.editingKey) {
      const top = el('div', 'ttf-row');
      top.appendChild(el('div', 'ttf-green', state.user ? state.user.name : 'Local API key connected'));
      const btns = el('div', 'ttf-wrap');
      const swap = el('button', 'ttf-btn sm', 'Edit');
      swap.type = 'button';
      swap.addEventListener('click', () => {
        this.editingKey = true;
        if (this.lastState) this.render(this.lastState);
      });
      const rm = el('button', 'ttf-btn sm danger', 'Remove');
      rm.type = 'button';
      rm.addEventListener('click', () => {
        this.actions.onRemoveApiKey();
        this.feedbackMsg = 'API key removed.';
      });
      btns.append(swap, rm);
      top.appendChild(btns);
      keyCard.appendChild(top);
      if (state.user?.moneyOnHand !== undefined) {
        keyCard.appendChild(el('div', 'ttf-mono ttf-muted', `Wallet: ${formatMoney(state.user.moneyOnHand)}`));
      }
    } else {
      keyCard.appendChild(el('div', 'ttf-muted', this.editingKey ? 'Replace local Torn API key' : 'Optional Torn API key (Limited recommended)'));
      const keyInput = el('input', 'ttf-input');
      keyInput.type = 'password';
      keyInput.placeholder = 'Paste Torn API key';
      keyInput.autocomplete = 'off';
      keyInput.style.marginTop = '5px';
      keyCard.appendChild(keyInput);
      const row = el('div', 'ttf-grid2');
      row.style.marginTop = '6px';
      const saveBtn = el('button', 'ttf-btn sm primary', 'Save key');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', () => {
        if (!keyInput.value.trim()) return;
        this.editingKey = false;
        this.actions.onSaveApiKey(keyInput.value.trim());
        keyInput.value = '';
      });
      row.appendChild(saveBtn);
      if (this.editingKey) {
        const cancel = el('button', 'ttf-btn sm', 'Cancel');
        cancel.type = 'button';
        cancel.addEventListener('click', () => {
          this.editingKey = false;
          if (this.lastState) this.render(this.lastState);
        });
        row.appendChild(cancel);
      }
      keyCard.appendChild(row);
    }
    body.appendChild(keyCard);
  }
}
