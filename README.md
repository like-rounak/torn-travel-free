# TornTravel Monorepo

Minimalist Torn City travel planner backed by an optimized foreign stock logger, EWMA restock predictor, and encrypted API key vault — built in a **pnpm monorepo**.

## Why the old backend filled up (2.0 GB)

The original `torn-poller-cloudflare` worker (`torn-stock-logger`, project `lyrslbwzuypvdbrbptlv` — kept paused & untouched) grew to **2.0 GB**, exceeding Supabase's 500 MB Free Plan restore limit:

1. **In-memory deduplication (`lastKnownState = {}`)** wiped on every Cloudflare Worker cold start, re-inserting ~400 rows/minute.
2. **Double storage across Prombot + YATA** (storing every item twice under `api_source`).
3. **No retention policy** — infinite growth in `foreign_stocks`.

## New bounded architecture (< 40 MB forever)

- **Stateless Worker + Atomic DB RPC (`public.ingest_stock_snapshot`)**: deduplicates directly against `public.current_stocks` in Postgres — zero cold-start duplicates and zero Cloudflare KV cost.
- **Canonical Prombot + YATA merge**: 1 row per `(country_code, item_id)`, preferring the fresher timestamp and preserving Prombot's `nextRestock` prediction. Resilient when either API is down.
- **Two-tier history**:
  - `public.current_stocks` (~250 rows updated in place)
  - `public.stock_events` (change-only history, **pruned hourly by `pg_cron`** to 7 days and hard-capped at 300,000 rows)
  - `public.stock_restock_stats` (~250 rows storing EWMA drain rate, restock interval, and confidence forever)
  - `public.poller_runs` (pruned to 3 days) + daily `cron.job_run_details` cleanup
- **Encrypted API key vault (`private` schema)**: user Torn API keys are encrypted with **AES-256-GCM** using `ENCRYPTION_SECRET` and stored in `private.user_api_keys` (unreachable via Supabase Data API). All user preference operations go through `service_role`-only RPCs.

## Planner Features & Torn Mechanics

- **Optimal Travel Plan first**: hero KPI strip, proportional timeline bar, and trip ledger on top; settings, destination/category filters, and ranked items workbench below.
- **Mixed-bag & single-item optimization**: packs multiple item types into one trip when cash or stock binds (comparing profit-greedy, ROI-greedy, and anchored mixed searches) or locks to single-item loads.
- **Active flight & cash on hand**: factors in current `flying_to`, `in_abroad`, or `returning` state (auto-synced via Torn API or set manually), capping Trip #1 to your carried cash and charging `$0` extra BCT for flights already underway.
- **Post-Traveling 2.0 accuracy**:
  - Suitcases: **Small +1, Medium +2, Large +3** (non-stacking).
  - **7★+ Flower Shop / Toy Shop**: `+5` slots exclusively for flowers or plushies.
  - **Lingerie Store**: `+2` at 3★, `+4` at 10★ (plus free BCT at 10★).
  - **Business Class Ticket (item #396)**: optional live market-price deduction per round trip.
  - **Item market tax**: optional `-5%` deduction (`bazaar` sales remain `0%`).
  - **Switzerland rehab**: optional forced first rehab trip (`$250k+`/session base).
- **Minimalist obsidian UI**: crisp inline SVG country flags (cross-platform on Windows/macOS/Linux), zero extra tabs, and **no manual refresh button** — auto-refreshes only while the browser tab is active and focused.

## Workspace Layout

```text
packages/core/    @torn-travel/core — shared constants, normalizer, DP + stock-aware mixed-bag planner, perks parser, crypto, tests, seed script
apps/worker/      @torn-travel/worker — Cloudflare Worker poller (stocks/1m, Weav3r market/15m, backup prune/day)
apps/web/         @torn-travel/web — Next.js 15 App Router frontend (Planner-only UI, stock history modal, encrypted key sync)
supabase/         SQL migration with tables, view, RPCs, RLS, grants, and pg_cron retention jobs
```

## Quick Start

1. **Apply the database migration** on `torn-travel-db` (`saqrjdacdiaoebcapvuq`):
   Run `supabase/migrations/20261227000000_init_torn_travel.sql` via Supabase Studio SQL Editor (or `supabase db push` / MCP `apply_migration`).

2. **Configure `apps/web/.env.local`** (copied from `apps/web/.env.example`):
   - `NEXT_PUBLIC_SUPABASE_URL` — `https://saqrjdacdiaoebcapvuq.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — opaque `sb_publishable_...` key
   - `SUPABASE_SECRET_KEY` — opaque `sb_secret_...` key (legacy `service_role` retires early 2027)
   - `ENCRYPTION_SECRET` & `SESSION_SECRET` — web-app secrets for AES-256-GCM key vault and signed session cookies

3. **Install, test, seed, and run**:

   ```sh
   pnpm install
   pnpm test
   SUPABASE_URL=... SUPABASE_SECRET_KEY=... pnpm seed
   pnpm dev
   ```

4. **Deploy Cloudflare Worker (`apps/worker`)**:

   The Worker only needs Supabase credentials (no `ENCRYPTION_SECRET`):

   ```sh
   cd apps/worker
   wrangler login
   wrangler secret put SUPABASE_URL
   wrangler secret put SUPABASE_SECRET_KEY
   wrangler secret put ADMIN_SECRET   # optional, enables /trigger
   wrangler deploy
   ```

## Old Project Status

`torn-stock-logger` (`lyrslbwzuypvdbrbptlv`) remains paused and completely untouched in Supabase so you can inspect it or temporarily upgrade to export historical data if ever needed.
