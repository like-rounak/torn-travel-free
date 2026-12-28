# torn.travel

A free, minimalist **Torn City Travel 2.0** route planner. Pick your capacity, travel method, and horizon — it finds the most profitable multi-trip plan across all 11 destinations using live stock, restock predictions, and optional two-way selling (`BETA`).

- **100% Free & No Ads**: No subscriptions, no paywalls, no tracking cookies.
- **Local-Only Privacy**: Your Torn API key stays strictly inside your browser's `localStorage` and calls `api.torn.com` directly over CORS — it never touches our backend or database.
- **Mobile-First**: Clean card views on phones, compact planner tables on desktop.
- **Decoupled & Resilient**: Public market/prediction engine runs independently from user planning and the frontend.

---

## Architecture (Separated Layers)

Each layer fails independently so one issue never takes down the others:

1. **Prediction & Data Engine (`apps/worker` — Cloudflare Worker)**:
   - Runs every minute independently of web traffic.
   - Polls Prombot + YATA (stocks every `1m`), Weav3r (market + bazaar avg every `10m`), Flight Club (`30m`), Torn Exchange top-20 trader avg (`30m`, when `TORN_EXCHANGE_API_KEY` is set), and Torn API v2 City/foreign shop catalogs (daily `00:15 UTC`, when `TORN_PUBLIC_API_KEY` is set).
   - Serves `POST /telemetry` (anonymous click/outcome relay) and `GET /admin/summary` (server-verified strictly for player ID `3815420`).
   - Optional email alerts via Resend (`RESEND_API_KEY` + `ALERT_EMAIL_TO`) on `3×` stock failures or DB > `400 MB`.
2. **Database (`saqrjdacdiaoebcapvuq` — Supabase Postgres)**:
   - Stores **zero** user API keys, names, player IDs, or preferences.
   - Holds current stocks (~250 rows), BRIN-indexed change-only `stock_events` (30d / 1.5M cap), lifetime `stock_restock_stats`, in-place multi-source `market_prices`, `foreign_shop_prices`, and bounded anonymous telemetry.
   - Legacy `torn-stock-logger` (`lyrslbwzuypvdbrbptlv`) remains paused and untouched.
3. **Planner Logic (`packages/core` — `@torn-travel/core`)**:
   - Pure TypeScript library executed inside each user's browser CPU (zero per-user DB load!).
   - Travel 2.0 base `10` capacity (+`5` PI/WLT/BCT, +`1/+2/+3` suitcases, +`5` flower/toy slots), quarter-hour UTC restock snapping, sawtooth multi-cycle forecasts, `±3%` variance buffer, and live outbound + predictive return `BETA` solver.
4. **Frontend (`apps/web` — Next.js 15 on Vercel Hobby)**:
   - Zero server secrets required. Single cached read endpoint (`/api/market`, `s-maxage=20`, `~19.5 KB` Brotli) with direct live fallback if DB is unreachable.
   - Strict CSP locking `connect-src` to `'self'`, `api.torn.com`, Worker origin, and Cloudflare Web Analytics.
   - Includes `/privacy`, `/terms`, PWA manifest, OG preview, custom `404`, error boundaries, and Claude-blocking `robots.txt`.

## Quick Start

```sh
pnpm install
cp apps/web/.env.example apps/web/.env.local
# Fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
pnpm test
pnpm typecheck
pnpm dev
```

## Branching & Contributing

- `main` — production baseline deployed to Vercel Hobby.
- `develop` — active development & preview branch.

Contributions welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR.
