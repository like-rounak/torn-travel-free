# torn.travel Free — Userscript V3 (Torn Web & Torn PDA)

Standalone, zero-dependency userscript (`torn-travel-free.user.js`) powered directly by `@torn-travel/core` V3.

## What's New in V3
- **4-tab minimalist Shadow DOM drawer** (`Plan`, `Prices`, `Alerts`, `Settings`) — `#0b0c0e` / `#111317`, vertically draggable pill, zero `innerHTML`, zero CSS or `tt-` class conflicts with **TornTools**, YATA, or Torn PDA.
- **V3 predictions**: Empirical-Bayes Weibull hazard, split-conformal bands, 168h UTC seasonality, live 15m EWMA rush clamping, **honest green/amber/red stock dots**, and **mug-risk advisories** when carrying `>$1M`. (Always Conservative `>= 75%`.)
- **15s Landing Companion**: auto-surfaces when `flying_to <= 15m` or `in_abroad`, listing exact Sell → Buy order and countdown.
- **BETA two-way trading**: `1× uniq` safety cap + live `/v2/market/{id}/itemmarket` verification (strictly `BETA` + API key + `in_torn` + active tab, max 12 items / 3 min), `Fly $0` mug-safe indicators, manual `Buy → Sell` links.
- **Opt-in alerts**: Notification, gentle Web Audio chime, and optional vibration for landing (`≤ 2m`), Energy/Nerve full, and restock ready.
- **`ETag` / `304` polling** (`torntravelFree.us.v3.*` storage with automatic one-time `v1` fallback) + **`tt3:` / `tt2:` settings sync** compatible with the web app.
- **Safe page highlights**: Travel Agency (`+$X/hr` + bag sell value), Abroad Shop (sell-first + `Fill X` + 15s mug-guard badge), City Shop (`Out +$X` + `100/d` hint + `Fill X`), and Item Market cheap unique weapon/armor `+$profit` pills.

## Installation

### 1. Torn Web (Tampermonkey / Violentmonkey / Greasemonkey)
Install directly from Vercel (supports auto-updates via `@updateURL` / `@downloadURL`):
- https://torn-travel-free.vercel.app/userscript/torn-travel-free.user.js
- Verify SHA-256 on https://torn-travel-free.vercel.app/userscript

### 2. Torn PDA (iOS / Android)
1. Open **Settings → Advanced Browser Settings → Manage Scripts → +**.
2. Paste the URL above (or copy the full source from `/userscript/torn-travel-free.user.js`).
3. Save — Torn PDA automatically replaces `###PDA-APIKEY###` with your configured PDA key (never sent to our servers).

### 3. Greasy Fork Publishing (Optional)
1. Sign in to [Greasy Fork](https://greasyfork.org) → **Post a script**.
2. Paste `apps/userscript/torn-travel-free.user.js` or link **Import from GitHub** (pointing to `apps/userscript/torn-travel-free.user.js` on branch `v3` or `main` once released) and enable Greasy Fork's GitHub webhook for automatic version updates.
3. Keep the code unminified (as built by `build.mjs`) — required by Greasy Fork review guidelines.

## Torn Rules & Privacy
- **Read-only planning & single-click `Fill X` pre-fill only** — zero auto-buying, zero auto-flying, zero auto-selling, zero `.click()`/`.submit()`, zero `window.location` redirects.
- **Zero `innerHTML`/`outerHTML`/`eval()`/`new Function()`**, enforced by `build.mjs`.
- **Zero telemetry, zero ads, zero external CDNs**.
- **Active-tab polling ≤ 1×/min** (`ETag`/`304`); stops immediately on Torn API fatal errors `#1, #2, #10, #13, #18` and backs off 2m on `#5, #8, #9, #14`.

## Build from source
```bash
pnpm --filter @torn-travel/core build
pnpm --filter @torn-travel/userscript typecheck
pnpm --filter @torn-travel/userscript build
```
