import type {
  OutboundBuySource,
  PlannerSettings,
  TravelMethod,
  TravelPlanResult,
  UserTravelStatus,
} from '@torn-travel/core';
import { formatClock, formatDuration, formatMoney, storageGet, storageSet } from '../platform';
import { encodeSettingsCode } from '../settings-codec';

export interface HudState {
  plan: TravelPlanResult | null;
  settings: PlannerSettings;
  user: UserTravelStatus | null;
  keySource: 'pda' | 'local' | 'none';
  betaMode: boolean;
  badgesEnabled: boolean;
  marketAgeMin: number | null;
  statusMessage: string | null;
  errorMessage: string | null;
  loading: boolean;
}

export interface HudActions {
  onUpdateSettings: (patch: Partial<PlannerSettings>) => void;
  onToggleBeta: () => void;
  onToggleBadges: () => void;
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
    background: rgba(11, 12, 14, 0.94);
    color: #eceef2;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(8px);
    touch-action: none;
    user-select: none;
    font-size: 12px;
    font-weight: 600;
  }
  .ttf-pill:hover { border-color: #4c5463; }
  .ttf-dot { width: 7px; height: 7px; border-radius: 50%; background: #4ade80; flex-shrink: 0; }
  .ttf-dot.warn { background: #fbbf24; }
  .ttf-dot.low { background: #a78bfa; }
  .ttf-dot.err { background: #f87171; }
  .ttf-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .ttf-green { color: #4ade80; }
  .ttf-amber { color: #fbbf24; }
  .ttf-muted { color: #7c8596; }
  .ttf-red { color: #f87171; }
  .ttf-purple { color: #c4b5fd; }
  .ttf-drawer {
    position: fixed;
    right: 12px;
    z-index: 9995;
    width: min(360px, calc(100vw - 24px));
    max-height: min(74vh, 620px);
    display: flex;
    flex-direction: column;
    border-radius: 12px;
    border: 1px solid #282d38;
    background: #0f1115;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
    overflow: hidden;
  }
  .ttf-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-bottom: 1px solid #20242c;
    background: #0b0c0e;
  }
  .ttf-brand { font-size: 13px; font-weight: 700; letter-spacing: -0.02em; }
  .ttf-brand span { color: #555d6e; }
  .ttf-body { overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  .ttf-card { border: 1px solid #20242c; background: #14171d; border-radius: 8px; padding: 10px; }
  .ttf-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .ttf-chip {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 600;
    background: #1f2430;
    color: #9aa3b2;
  }
  .ttf-chip.wait { background: rgba(251, 191, 36, 0.16); color: #fbbf24; }
  .ttf-chip.beta { background: rgba(251, 191, 36, 0.16); color: #fbbf24; }
  .ttf-chip.live { background: rgba(59, 130, 246, 0.18); color: #93c5fd; }
  .ttf-btn {
    padding: 6px 10px;
    border-radius: 6px;
    border: 1px solid #282d38;
    background: #191d25;
    color: #eceef2;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    min-height: 30px;
  }
  .ttf-btn:hover { border-color: #4c5463; }
  .ttf-btn.primary { background: #eceef2; color: #0b0c0e; border-color: #eceef2; font-weight: 600; }
  .ttf-btn.danger { color: #f87171; border-color: #4a2020; background: #1a0f0f; }
  .ttf-input, .ttf-select {
    width: 100%;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid #282d38;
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
    padding: 5px 7px;
    border-radius: 6px;
    background: #0e1014;
    border: 1px solid #1c2027;
    font-size: 11px;
  }
  .ttf-notice {
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 11px;
    line-height: 1.35;
    border: 1px solid #3b3355;
    background: #161424;
    color: #c4b5fd;
  }
  .ttf-err {
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 11px;
    border: 1px solid #4a2020;
    background: #1a0f0f;
    color: #fca5a5;
  }
  .ttf-hr { height: 1px; background: #1d2129; margin: 2px 0; }
`;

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
  private bottomOffsetPx = 56;
  private activeTab: 'plan' | 'settings' | 'key' = 'plan';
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

  public destroy(): void {
    this.host.remove();
  }

  private buildPill(state: HudState): HTMLButtonElement {
    const pill = el('button', 'ttf-pill');
    pill.type = 'button';
    pill.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;

    const isLowLevel = typeof state.user?.level === 'number' && state.user.level < 15;
    const dot = el(
      'span',
      `ttf-dot${state.errorMessage ? ' err' : isLowLevel ? ' low' : state.betaMode ? ' warn' : ''}`,
    );
    pill.appendChild(dot);

    const first = state.plan?.trips[0];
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

    // Allow dragging vertically so players can dodge TornTools / PDA overlays cleanly.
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
      if (dragged) {
        storageSet('hudBottomPx', String(this.bottomOffsetPx));
      } else {
        this.open = true;
        if (this.lastState) this.render(this.lastState);
      }
    });

    return pill;
  }

  private buildDrawer(state: HudState): HTMLDivElement {
    const drawer = el('div', 'ttf-drawer');
    drawer.style.bottom = `calc(${this.bottomOffsetPx}px + env(safe-area-inset-bottom, 0px))`;

    // Header
    const head = el('div', 'ttf-head');
    const brandWrap = el('div');
    brandWrap.style.cssText = 'display:flex;align-items:center;gap:6px;';
    const brand = el('div', 'ttf-brand');
    brand.append('torn', el('span', '', '.'), 'travel');
    brandWrap.appendChild(brand);
    if (state.betaMode) {
      brandWrap.appendChild(el('span', 'ttf-chip beta', 'BETA'));
    }
    head.appendChild(brandWrap);

    const headRight = el('div');
    headRight.style.cssText = 'display:flex;align-items:center;gap:6px;';
    const refreshBtn = el('button', 'ttf-btn', state.loading ? '…' : '↻');
    refreshBtn.type = 'button';
    refreshBtn.title = 'Refresh market feed & profile';
    refreshBtn.addEventListener('click', () => this.actions.onRefresh());
    const closeBtn = el('button', 'ttf-btn', '×');
    closeBtn.type = 'button';
    closeBtn.title = 'Collapse';
    closeBtn.addEventListener('click', () => {
      this.open = false;
      if (this.lastState) this.render(this.lastState);
    });
    headRight.append(refreshBtn, closeBtn);
    head.appendChild(headRight);
    drawer.appendChild(head);

    // Tabs
    const tabs = el('div');
    tabs.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;padding:6px 12px;border-bottom:1px solid #1d2129;background:#0b0c0e;';
    for (const [key, label] of [
      ['plan', 'Plan'],
      ['settings', 'Settings'],
      ['key', state.keySource === 'none' ? 'API key' : 'Profile'],
    ] as const) {
      const b = el('button', `ttf-btn${this.activeTab === key ? ' primary' : ''}`, label);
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

    if (state.errorMessage) {
      body.appendChild(el('div', 'ttf-err', state.errorMessage));
    }
    if (typeof state.user?.level === 'number' && state.user.level < 15) {
      body.appendChild(
        el(
          'div',
          'ttf-notice',
          `You're level ${state.user.level} — traveling unlocks at Level 15. Feel free to explore routes and plan ahead.`,
        ),
      );
    }
    if (this.feedbackMsg) {
      body.appendChild(el('div', 'ttf-card ttf-green', this.feedbackMsg));
    }

    if (this.activeTab === 'plan') {
      this.buildPlanBody(body, state);
    } else if (this.activeTab === 'settings') {
      this.buildSettingsBody(body, state);
    } else {
      this.buildKeyBody(body, state);
    }

    drawer.appendChild(body);
    return drawer;
  }

  private buildPlanBody(body: HTMLDivElement, state: HudState): void {
    const plan = state.plan;
    if (!plan || plan.trips.length === 0) {
      body.appendChild(
        el('div', 'ttf-card ttf-muted', 'No profitable trips fit your current settings, stock, or window.'),
      );
    } else {
      const first = plan.trips[0];
      const card = el('div', 'ttf-card');
      const top = el('div', 'ttf-row');
      const titleWrap = el('div');
      titleWrap.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:5px;';
      const title = el('strong', '', first.countryName);
      title.style.fontSize = '13px';
      titleWrap.appendChild(title);
      if (first.isCurrentTrip) {
        titleWrap.appendChild(
          el('span', 'ttf-chip live', first.currentPhase === 'in_abroad' ? 'Abroad' : first.currentPhase === 'returning' ? 'Returning' : 'In flight'),
        );
      }
      if (first.waitMinutes && first.waitMinutes > 0) {
        titleWrap.appendChild(el('span', 'ttf-chip wait ttf-mono', `Wait ${formatDuration(first.waitMinutes)}`));
      }
      top.appendChild(titleWrap);
      top.appendChild(el('span', 'ttf-mono ttf-green', first.profit > 0 ? `+${formatMoney(first.profit)}` : '—'));
      card.appendChild(top);

      const meta = el(
        'div',
        'ttf-mono ttf-muted',
        `${formatClock(first.departAt, state.settings.timeDisplay, state.settings.clockFormat)} → ${formatClock(first.returnAt ?? first.landAbroadAt, state.settings.timeDisplay, state.settings.clockFormat)} · ${formatDuration(first.durationMinutes)} · carry ${formatMoney(first.totalCashNeeded)}`,
      );
      meta.style.cssText = 'margin-top:4px;font-size:10px;';
      card.appendChild(meta);

      if (first.items.length > 0) {
        const itemsBox = el('div');
        itemsBox.style.cssText = 'margin-top:6px;display:flex;flex-direction:column;gap:3px;';
        for (const bi of first.items) {
          const line = el('div', 'ttf-row');
          const left = el('span', '', `${bi.qty}× ${bi.itemName}`);
          const right = el('span', 'ttf-mono ttf-green', `+${formatMoney(bi.profit)}`);
          line.append(left, right);
          itemsBox.appendChild(line);
        }
        card.appendChild(itemsBox);
      }

      if (state.betaMode && first.currentCarryItems && first.currentCarryItems.length > 0) {
        card.appendChild(el('div', 'ttf-hr'));
        const lbl = el('div', 'ttf-amber', 'Carrying outbound');
        lbl.style.fontSize = '10px';
        card.appendChild(lbl);
        for (const ci of first.currentCarryItems) {
          const line = el('div', 'ttf-row');
          line.append(
            el('span', '', `${ci.qty}× ${ci.itemName}`),
            el('span', ci.sellableHere ? 'ttf-mono ttf-green' : 'ttf-muted', ci.sellableHere ? formatMoney(ci.revenue) : 'not sold'),
          );
          card.appendChild(line);
        }
      } else if (state.betaMode && first.outboundItems && first.outboundItems.length > 0) {
        card.appendChild(el('div', 'ttf-hr'));
        const lbl = el('div', 'ttf-amber', 'Pack outbound (sell)');
        lbl.style.fontSize = '10px';
        card.appendChild(lbl);
        for (const oi of first.outboundItems) {
          const row = el('div');
          row.style.cssText = 'display:flex;flex-direction:column;margin-top:2px;';
          const a = el('a', 'ttf-link', `${oi.qty}× ${oi.itemName} ↗`);
          a.href = tornBuyUrl(oi.itemId, oi.itemName, oi.buySource);
          a.target = '_blank';
          a.rel = 'noreferrer noopener';
          const prices = el(
            'div',
            'ttf-mono ttf-muted',
            `${formatMoney(oi.buyPrice)} → ${formatMoney(oi.sellPrice)} (+${formatMoney(oi.profit)})`,
          );
          prices.style.fontSize = '10px';
          row.append(a, prices);
          card.appendChild(row);
        }
      }

      if (first.predictedStockOnLanding !== null && first.predictedStockOnLanding !== undefined) {
        const stockLine = el(
          'div',
          'ttf-mono ttf-muted',
          first.isLiveSnapshot
            ? `Live stock: ${first.predictedStockOnLanding.toLocaleString()}`
            : `Est. stock on landing: ~${first.predictedStockOnLanding.toLocaleString()}`,
        );
        stockLine.style.cssText = 'margin-top:6px;font-size:10px;';
        card.appendChild(stockLine);
      }

      body.appendChild(card);

      if (plan.trips.length > 1) {
        const listLabel = el('div', 'ttf-muted', `Next trips (${plan.trips.length - 1})`);
        listLabel.style.fontSize = '10px';
        body.appendChild(listLabel);
        const list = el('div', 'ttf-trip-list');
        for (const t of plan.trips.slice(1, 6)) {
          const item = el('div', 'ttf-trip-item');
          const left = el('div');
          const label = t.items[0] ? `${t.countryName} · ${t.items[0].qty}× ${t.items[0].itemName}` : t.countryName;
          left.appendChild(el('div', '', label));
          const sub = el(
            'div',
            'ttf-mono ttf-muted',
            `${formatClock(t.departAt, state.settings.timeDisplay, state.settings.clockFormat)}${t.waitMinutes ? ` · wait ${formatDuration(t.waitMinutes)}` : ''}`,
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
    const age = state.marketAgeMin !== null ? `Feed ${state.marketAgeMin}m ago` : 'Feed ready';
    foot.appendChild(el('span', 'ttf-mono ttf-muted', age));
    const link = el('a', 'ttf-link', 'Full planner ↗');
    link.href = 'https://torn-travel-free.vercel.app';
    link.target = '_blank';
    link.rel = 'noreferrer noopener';
    foot.appendChild(link);
    body.appendChild(foot);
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
    addToggle('BETA two-way trading', state.betaMode, () => this.actions.onToggleBeta());
    addToggle('Respect abroad stock', state.settings.respectAbroadStock, (v) =>
      this.actions.onUpdateSettings({ respectAbroadStock: v }),
    );
    addToggle(
      'Pause for next trip restock',
      state.settings.allowPausesForRestock,
      (v) => this.actions.onUpdateSettings({ allowPausesForRestock: v }),
      !state.settings.respectAbroadStock,
    );
    addToggle('Market tax (−5%)', state.settings.applyMarketTax, (v) =>
      this.actions.onUpdateSettings({ applyMarketTax: v }),
    );
    addToggle('Page highlights & Fill buttons', state.badgesEnabled, () => this.actions.onToggleBadges());
    body.appendChild(card);

    // Cross-device settings transfer (tt2:...)
    const syncCard = el('div', 'ttf-card');
    syncCard.appendChild(el('div', 'ttf-muted', 'Sync settings with web (tt2:... code)'));
    const codeInput = el('input', 'ttf-input ttf-mono');
    codeInput.placeholder = 'Paste tt2:... code';
    codeInput.style.marginTop = '6px';
    syncCard.appendChild(codeInput);

    const btnRow = el('div', 'ttf-grid2');
    btnRow.style.marginTop = '6px';
    const expBtn = el('button', 'ttf-btn', 'Copy export code');
    expBtn.type = 'button';
    expBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(encodeSettingsCode(state.settings));
        this.feedbackMsg = 'Settings code copied.';
      } catch {
        this.feedbackMsg = 'Clipboard blocked — use web Export.';
      }
      if (this.lastState) this.render(this.lastState);
    });
    const impBtn = el('button', 'ttf-btn primary', 'Import code');
    impBtn.type = 'button';
    impBtn.addEventListener('click', () => {
      const err = this.actions.onImportCode(codeInput.value);
      this.feedbackMsg = err ?? 'Settings imported.';
      if (this.lastState) this.render(this.lastState);
    });
    btnRow.append(expBtn, impBtn);
    syncCard.appendChild(btnRow);
    body.appendChild(syncCard);
  }

  private buildKeyBody(body: HTMLDivElement, state: HudState): void {
    const card = el('div', 'ttf-card');
    if (state.keySource === 'pda') {
      card.appendChild(el('div', 'ttf-green', 'Synced from Torn PDA'));
      const sub = el('div', 'ttf-muted', 'PDA injected your key locally. It is sent only to api.torn.com.');
      sub.style.marginTop = '4px';
      card.appendChild(sub);
    } else if (state.keySource === 'local') {
      card.appendChild(el('div', 'ttf-green', 'Local API key connected'));
      if (state.user) {
        const who = el('div', '', `${state.user.name} · ${state.user.accessType ?? state.user.accessLevel ?? ''}`);
        who.style.marginTop = '4px';
        card.appendChild(who);
        if (state.user.moneyOnHand !== undefined) {
          card.appendChild(el('div', 'ttf-mono ttf-muted', `Cash: ${formatMoney(state.user.moneyOnHand)}`));
        }
      }
      const sub = el('div', 'ttf-muted', 'Key stays in local manager storage and only calls api.torn.com.');
      sub.style.cssText = 'margin-top:6px;font-size:10px;';
      card.appendChild(sub);

      const rmBtn = el('button', 'ttf-btn danger', 'Remove key');
      rmBtn.type = 'button';
      rmBtn.style.marginTop = '8px';
      rmBtn.addEventListener('click', () => {
        this.actions.onRemoveApiKey();
        this.feedbackMsg = 'API key removed.';
      });
      card.appendChild(rmBtn);
    } else {
      card.appendChild(el('div', '', 'Connect Torn API key (optional)'));
      const sub = el(
        'div',
        'ttf-muted',
        'Limited recommended (cash, bag slots, timers). Never leaves your browser or hits our server.',
      );
      sub.style.cssText = 'margin:4px 0 8px;font-size:11px;';
      card.appendChild(sub);

      const keyInput = el('input', 'ttf-input');
      keyInput.type = 'password';
      keyInput.placeholder = 'Paste Torn API key';
      keyInput.autocomplete = 'off';
      card.appendChild(keyInput);

      const saveBtn = el('button', 'ttf-btn primary', 'Save key');
      saveBtn.type = 'button';
      saveBtn.style.cssText = 'margin-top:8px;width:100%;';
      saveBtn.addEventListener('click', () => {
        if (!keyInput.value.trim()) return;
        this.actions.onSaveApiKey(keyInput.value.trim());
        keyInput.value = '';
      });
      card.appendChild(saveBtn);
    }
    body.appendChild(card);

    const ruleNote = el(
      'div',
      'ttf-muted',
      'Rule-safe: read-only planning + manual Fill qty buttons. Zero auto-buy, zero auto-fly, zero telemetry, polls ≤1×/min while tab is visible.',
    );
    ruleNote.style.cssText = 'font-size:10px;line-height:1.35;';
    body.appendChild(ruleNote);
  }
}
