# TornTravel Monorepo

Free, minimalist **Torn City Travel 2.0** route planner with sawtooth stock predictions, live **BETA** two-way trading, local-only API key privacy, and anonymous accuracy telemetry — built in a **pnpm monorepo**.

## Architecture

- **`packages/core` (`@torn-travel/core`)**: Shared Travel 2.0 constants, Prombot + YATA normalizer, DP + beam-search mixed/single planner, live-only two-way solver, Torn perks/status parser, PII-free telemetry outcome classifier, and unit tests.
- **`apps/worker` (`@torn-travel/worker`)**: Stateless Cloudflare Worker poller & telemetry relay:
  - Every `1m`: Prombot + YATA merged foreign stocks → `ingest_stock_snapshot` (DB-deduplicated).
  - Every `10m`: Weav3r market + bazaar averages.
  - Every `30m`: Flight Club payouts (+ Torn Exchange traders if `TORN_EXCHANGE_API_KEY` is set).
  - Daily `00:15 UTC`: Domestic City Shop & foreign shop buyback catalogs via Torn API v2 (if `TORN_PUBLIC_API_KEY` is set).
  - Daily `03:27 UTC`: Backup retention prune (`30d / 1.5M stock_events`, `30d / 50K trip_outcomes`, `365d analytics_daily_events`).
  - `POST /telemetry`: Origin-checked, rate-limited, zero-PII relay keeping `apps/web` 100% secret-free.
  - Optional email alerts via Resend (`RESEND_API_KEY` + `ALERT_EMAIL_TO`) when stocks fail 3× consecutively or DB exceeds `400 MB`.
- **`apps/web` (`@torn-travel/web`)**: Next.js 15 App Router frontend deployed on **Vercel Hobby**:
  - **Local-only API keys**: Stored solely in `localStorage`; browser calls `api.torn.com` directly over CORS (never stored in Supabase or sent to our backend).
  - **Zero-DB cross-device settings**: `Export` / `Import` (`tt2:...`) diff code (API key excluded).
  - **Strict CSP & security headers**, dynamic OG card, PWA manifest, `robots.txt` (blocking Anthropic/Claude crawlers), `sitemap.xml`, `/privacy`, `/terms`, custom `404`, and error boundaries.
  - **Mobile-first (`390×844`)** card views + desktop tables, lazy-loaded modals/views, and `137 kB` First Load JS.

## Database (`saqrjdacdiaoebcapvuq` — `torn-travel-db`)

- **No user PII or API key tables**: `private` schema removed entirely.
- **BRIN-indexed 30-day history**: `stock_events` keeps change-only events with a compact BRIN index on `recorded_at` (zero dead B-tree indexes), staying well inside the 500 MB Supabase Free Plan.
- **Multi-source in-place pricing**: `market_prices` (overwritten on update) + `foreign_shop_prices` (`233` items across `11` countries).
- **Bounded anonymous telemetry**: `analytics_daily_events` (~30 rows/day) and `trip_outcomes` (30d / 50K cap, 15-min UTC buckets, zero names/IDs/IPs) behind `service_role`-only RPCs + `v_prediction_accuracy`.
- Legacy project `torn-stock-logger` (`lyrslbwzuypvdbrbptlv`) remains paused and untouched.

## Local Development

1. Copy `apps/web/.env.example` to `apps/web/.env.local` and set:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`)
2. Run tests, build, and dev server:

```sh
pnpm install
pnpm test
pnpm typecheck
pnpm dev
```

## Branching

- `main` — production baseline deployed to Vercel Hobby.
- `develop` — active development & preview branch.
