# torn.travel Free — Userscript (Torn Web & Torn PDA)

Standalone, zero-dependency userscript (`torn-travel-free.user.js`) powered by `@torn-travel/core`.

## Features
- Works on **Torn Web** (Tampermonkey / Violentmonkey / Greasemonkey) and **Torn PDA** (iOS / Android).
- **Isolated Shadow DOM pill & drawer** (`#ttf-hud-host`, `z-index: 9990`, vertically draggable) — zero CSS or `tt-` class conflicts with **TornTools**, YATA, or Torn PDA.
- **Defensive inline highlights + single-click `Fill X` pre-fill** on Travel Agency, Abroad Shop, City Shop, and Item Market (never clicks Buy/Travel or submits requests).
- **BETA two-way trading** (`Pack outbound` manual links with inline `buy → sell (+profit)`), **Pause for next trip restock**, **Level 15 defaults** (`10` / `Standard`), and a friendly `< Level 15` notice.
- **`tt2:...` settings sync** compatible with https://torn-travel-free.vercel.app Export/Import.

## Installation
### Torn Web (Desktop)
1. Install [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Open `torn-travel-free.user.js` and click **Install**.
3. Visit `https://www.torn.com/page.php?sid=travel` — tap the bottom-right `torn.travel` pill.
4. *(Optional)* Open **API key** tab and paste a **Limited** key (stays locally in manager storage and calls `api.torn.com` directly).

### Torn PDA (iOS / Android)
1. Open **Settings → Advanced Browser Settings → Manage Scripts → +**.
2. Paste the contents (or raw install URL) of `torn-travel-free.user.js`.
3. Save — Torn PDA automatically replaces `###PDA-APIKEY###` with your configured PDA key (never sent to our servers).

## Torn Rules & Privacy
- **Read-only planning & pre-fill only**: zero auto-buying, zero auto-flying, zero chained requests.
- **Zero telemetry, zero ads, zero external CDNs**.
- **Active-tab polling ≤ 1×/min** (~4 calls/min vs Torn's 100 req/min limit); stops immediately on error codes `#1, #2, #10, #13, #18` and backs off 2m on `#5, #8, #9, #14`.
- Public market feed fetched from `https://torn-travel-free.vercel.app/api/market` with no API key attached.

## Build from source
```bash
pnpm --filter @torn-travel/core build
pnpm --filter @torn-travel/userscript typecheck
pnpm --filter @torn-travel/userscript build
```
