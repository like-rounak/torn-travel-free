-- Applied cleanly to saqrjdacdiaoebcapvuq as 08_multi_source_prices.
-- Adds in-place (no history kept) multi-source sell prices to public.market_prices:
--   - market_price / market_updated_at (Weav3r, 10m)
--   - bazaar_average / bazaar_updated_at (Weav3r, 10m)
--   - trader_price / trader_updated_at (Torn Exchange, 30m, requires TORN_EXCHANGE_API_KEY)
--   - flightclub_price / flightclub_updated_at (tornflight.club/api/items/, 30m, public)
--   - city_shop_price / city_shop_name / city_shop_updated_at (Torn API v2 torn/items, daily, requires TORN_PUBLIC_API_KEY)
-- Plus service_role-only upsert RPCs and appended columns on public.v_travel_market (security_invoker = true).

ALTER TABLE public.market_prices
  ADD COLUMN IF NOT EXISTS trader_price bigint,
  ADD COLUMN IF NOT EXISTS trader_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS flightclub_price bigint,
  ADD COLUMN IF NOT EXISTS flightclub_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS city_shop_price bigint,
  ADD COLUMN IF NOT EXISTS city_shop_name text,
  ADD COLUMN IF NOT EXISTS city_shop_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS market_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS bazaar_updated_at timestamptz;
