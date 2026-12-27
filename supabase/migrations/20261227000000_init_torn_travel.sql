-- =============================================================================
-- Torn Travel Planner & Stock Logger - Initial Bounded Schema
-- Designed to stay well under Supabase Free Plan (500 MB) indefinitely.
-- =============================================================================

-- 1. Extensions & Private Schema
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

-- 2. Reference Tables (Public Read-Only)
CREATE TABLE IF NOT EXISTS public.countries (
  code text PRIMARY KEY CHECK (char_length(code) = 3),
  name text NOT NULL,
  short_name text NOT NULL,
  tier smallint NOT NULL CHECK (tier BETWEEN 1 AND 3),
  flag_emoji text NOT NULL,
  standard_min smallint NOT NULL CHECK (standard_min > 0),
  airstrip_min smallint NOT NULL CHECK (airstrip_min > 0),
  private_min smallint NOT NULL CHECK (private_min > 0),
  business_min smallint NOT NULL CHECK (business_min > 0),
  flight_fee integer NOT NULL DEFAULT 0,
  sort_order smallint NOT NULL
);

INSERT INTO public.countries (
  code, name, short_name, tier, flag_emoji,
  standard_min, airstrip_min, private_min, business_min, flight_fee, sort_order
) VALUES
  ('mex', 'Mexico',               'Mexico',      1, '🇲🇽',  24,  17,  12,  7,    100,  1),
  ('cay', 'Cayman Islands',       'Cayman',      1, '🇰🇾',  33,  23,  17, 10,    150,  2),
  ('can', 'Canada',               'Canada',      1, '🇨🇦',  39,  27,  19, 12,    200,  3),
  ('haw', 'Hawaii',               'Hawaii',      2, '🇺🇸', 127,  89,  63, 38,    300,  4),
  ('uni', 'United Kingdom',       'UK',          2, '🇬🇧', 151, 106,  76, 45,    400,  5),
  ('arg', 'Argentina',            'Argentina',   2, '🇦🇷', 158, 111,  79, 47,    450,  6),
  ('swi', 'Switzerland',          'Switzerland', 2, '🇨🇭', 166, 116,  83, 50,    500,  7),
  ('jap', 'Japan',                'Japan',       3, '🇯🇵', 213, 149, 107, 64,    650,  8),
  ('chi', 'China',                'China',       3, '🇨🇳', 229, 160, 115, 69,    750,  9),
  ('uae', 'United Arab Emirates', 'UAE',         3, '🇦🇪', 257, 180, 129, 77,    850, 10),
  ('sou', 'South Africa',         'South Africa',3, '🇿🇦', 281, 197, 141, 85,   1000, 11)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  short_name = EXCLUDED.short_name,
  tier = EXCLUDED.tier,
  flag_emoji = EXCLUDED.flag_emoji,
  standard_min = EXCLUDED.standard_min,
  airstrip_min = EXCLUDED.airstrip_min,
  private_min = EXCLUDED.private_min,
  business_min = EXCLUDED.business_min,
  flight_fee = EXCLUDED.flight_fee,
  sort_order = EXCLUDED.sort_order;

CREATE TABLE IF NOT EXISTS public.items (
  id integer PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'other'
    CHECK (category IN ('plushie', 'flower', 'drug', 'contraband', 'other')),
  is_contraband boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.market_prices (
  item_id integer PRIMARY KEY,
  item_name text NOT NULL,
  market_price bigint,
  bazaar_average bigint,
  lowest_price bigint,
  total_bazaars integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Canonical Current Stock Snapshot (~250 rows max, updated in place)
CREATE TABLE IF NOT EXISTS public.current_stocks (
  country_code text NOT NULL REFERENCES public.countries (code),
  item_id integer NOT NULL REFERENCES public.items (id),
  stock integer NOT NULL CHECK (stock >= 0),
  cost bigint NOT NULL CHECK (cost >= 0),
  source text NOT NULL DEFAULT 'merged'
    CHECK (source IN ('prombot', 'yata', 'merged')),
  source_updated_at timestamptz,
  next_restock_at timestamptz,
  last_changed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country_code, item_id)
);

CREATE INDEX IF NOT EXISTS current_stocks_item_id_idx
  ON public.current_stocks (item_id);

-- 4. Bounded Change-Only Stock History (auto-pruned hourly by pg_cron)
CREATE TABLE IF NOT EXISTS public.stock_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  country_code text NOT NULL REFERENCES public.countries (code),
  item_id integer NOT NULL REFERENCES public.items (id),
  stock integer NOT NULL CHECK (stock >= 0),
  prev_stock integer,
  cost bigint NOT NULL CHECK (cost >= 0),
  event_type text NOT NULL CHECK (event_type IN ('baseline', 'change', 'restock', 'sellout')),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stock_events_lookup_idx
  ON public.stock_events (country_code, item_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS stock_events_recorded_at_idx
  ON public.stock_events (recorded_at);

CREATE INDEX IF NOT EXISTS stock_events_item_id_idx
  ON public.stock_events (item_id);

-- 5. Compact Rolling Restock & Depletion Predictions (~250 rows forever)
CREATE TABLE IF NOT EXISTS public.stock_restock_stats (
  country_code text NOT NULL REFERENCES public.countries (code),
  item_id integer NOT NULL REFERENCES public.items (id),
  avg_drain_per_min numeric(12, 4) NOT NULL DEFAULT 0,
  avg_restock_qty integer NOT NULL DEFAULT 0,
  avg_restock_interval_min integer,
  last_restock_at timestamptz,
  last_sellout_at timestamptz,
  predicted_next_restock_at timestamptz,
  predicted_sellout_at timestamptz,
  restock_samples integer NOT NULL DEFAULT 0,
  drain_samples integer NOT NULL DEFAULT 0,
  confidence numeric(4, 3) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country_code, item_id)
);

CREATE INDEX IF NOT EXISTS stock_restock_stats_item_id_idx
  ON public.stock_restock_stats (item_id);

-- 6. Poller Telemetry (auto-pruned to 3 days)
CREATE TABLE IF NOT EXISTS public.poller_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job text NOT NULL CHECK (job IN ('stocks', 'market', 'targets', 'prune')),
  status text NOT NULL CHECK (status IN ('ok', 'partial', 'error')),
  fetched_count integer NOT NULL DEFAULT 0,
  changed_count integer NOT NULL DEFAULT 0,
  restock_count integer NOT NULL DEFAULT 0,
  duration_ms integer NOT NULL DEFAULT 0,
  error_message text,
  ran_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS poller_runs_ran_at_idx
  ON public.poller_runs (ran_at DESC);

-- 7. Combined Read View (security_invoker = true so caller RLS applies)
CREATE OR REPLACE VIEW public.v_travel_market
WITH (security_invoker = true) AS
SELECT
  cs.country_code,
  c.name AS country_name,
  c.short_name AS country_short_name,
  c.tier AS country_tier,
  c.flag_emoji,
  c.standard_min,
  c.airstrip_min,
  c.private_min,
  c.business_min,
  c.flight_fee,
  c.sort_order AS country_sort_order,
  cs.item_id,
  i.name AS item_name,
  i.category,
  i.is_contraband,
  cs.stock,
  cs.cost,
  cs.source,
  cs.source_updated_at,
  cs.next_restock_at,
  cs.last_changed_at,
  cs.updated_at AS stock_updated_at,
  mp.market_price,
  mp.bazaar_average,
  mp.lowest_price,
  mp.total_bazaars,
  mp.updated_at AS price_updated_at,
  srs.avg_drain_per_min,
  srs.avg_restock_qty,
  srs.avg_restock_interval_min,
  srs.last_restock_at,
  srs.last_sellout_at,
  COALESCE(
    CASE WHEN cs.next_restock_at IS NOT NULL AND cs.next_restock_at > now() THEN cs.next_restock_at END,
    CASE WHEN srs.predicted_next_restock_at IS NOT NULL AND srs.predicted_next_restock_at > now() THEN srs.predicted_next_restock_at END
  ) AS predicted_next_restock_at,
  srs.predicted_sellout_at,
  COALESCE(srs.restock_samples, 0) AS restock_samples,
  COALESCE(srs.drain_samples, 0) AS drain_samples,
  COALESCE(srs.confidence, 0) AS confidence
FROM public.current_stocks cs
JOIN public.countries c ON c.code = cs.country_code
JOIN public.items i ON i.id = cs.item_id
LEFT JOIN public.market_prices mp ON mp.item_id = cs.item_id
LEFT JOIN public.stock_restock_stats srs
  ON srs.country_code = cs.country_code AND srs.item_id = cs.item_id;

-- 8. Private User / Encrypted Key / Tracker Tables (Not Exposed via Data API)
CREATE TABLE IF NOT EXISTS private.app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  torn_id bigint UNIQUE NOT NULL,
  name text NOT NULL,
  last_login_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.user_api_keys (
  user_id uuid PRIMARY KEY REFERENCES private.app_users (id) ON DELETE CASCADE,
  encrypted_key text NOT NULL,
  key_iv text NOT NULL,
  key_tag text NOT NULL,
  key_access_level text NOT NULL DEFAULT 'unknown',
  key_hint text NOT NULL DEFAULT '',
  last_verified_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES private.app_users (id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS private.tracked_targets (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES private.app_users (id) ON DELETE CASCADE,
  target_torn_id bigint NOT NULL,
  name text NOT NULL DEFAULT 'Loading...',
  last_state text NOT NULL DEFAULT 'New',
  status_description text,
  destination text,
  method text NOT NULL DEFAULT 'standard'
    CHECK (method IN ('standard', 'airstrip', 'wlt', 'business')),
  has_island boolean NOT NULL DEFAULT false,
  depart_at timestamptz,
  eta_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_torn_id)
);

CREATE INDEX IF NOT EXISTS tracked_targets_user_id_idx
  ON private.tracked_targets (user_id);

-- 9. Row Level Security & Least-Privilege Grants
ALTER TABLE public.countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.current_stocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_restock_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poller_runs ENABLE ROW LEVEL SECURITY;

ALTER TABLE private.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.user_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.tracked_targets ENABLE ROW LEVEL SECURITY;

-- Revoke broad default privileges in public first
REVOKE ALL ON TABLE
  public.countries,
  public.items,
  public.market_prices,
  public.current_stocks,
  public.stock_events,
  public.stock_restock_stats,
  public.poller_runs,
  public.v_travel_market
FROM PUBLIC, anon, authenticated;

-- Public read-only grants
GRANT SELECT ON TABLE
  public.countries,
  public.items,
  public.market_prices,
  public.current_stocks,
  public.stock_events,
  public.stock_restock_stats,
  public.poller_runs,
  public.v_travel_market
TO anon, authenticated;

-- Full server-side grants
GRANT ALL ON TABLE
  public.countries,
  public.items,
  public.market_prices,
  public.current_stocks,
  public.stock_events,
  public.stock_restock_stats,
  public.poller_runs,
  public.v_travel_market
TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Read-only RLS policies for public catalog/market/stock tables
CREATE POLICY countries_select_public ON public.countries
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY items_select_public ON public.items
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY market_prices_select_public ON public.market_prices
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY current_stocks_select_public ON public.current_stocks
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY stock_events_select_public ON public.stock_events
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY stock_restock_stats_select_public ON public.stock_restock_stats
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY poller_runs_select_public ON public.poller_runs
  FOR SELECT TO anon, authenticated USING (true);

-- Explicit deny-all client posture on private tables (service_role bypasses RLS)
REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA private TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA private TO service_role;

-- 10. Atomic Stock Snapshot Ingestion RPC (Persistent Deduplication + Predictions)
CREATE OR REPLACE FUNCTION public.ingest_stock_snapshot(
  p_items jsonb,
  p_duration_ms integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_fetched integer := 0;
  v_changed integer := 0;
  v_restocks integer := 0;
  v_sellouts integer := 0;
  v_rec record;
  v_prev public.current_stocks%ROWTYPE;
  v_stat public.stock_restock_stats%ROWTYPE;
  v_found_prev boolean;
  v_found_stat boolean;
  v_event_type text;
  v_elapsed_min numeric;
  v_inst_drain numeric;
  v_alpha numeric := 0.25;
  v_new_drain numeric;
  v_new_restock_qty integer;
  v_new_interval integer;
  v_new_restock_samples integer;
  v_new_drain_samples integer;
  v_last_restock timestamptz;
  v_last_sellout timestamptz;
  v_pred_restock timestamptz;
  v_pred_sellout timestamptz;
  v_conf numeric;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array';
  END IF;

  FOR v_rec IN
    SELECT
      x.country_code,
      x.item_id,
      x.item_name,
      COALESCE(x.category, 'other') AS category,
      COALESCE(x.is_contraband, false) AS is_contraband,
      GREATEST(COALESCE(x.stock, 0), 0) AS stock,
      GREATEST(COALESCE(x.cost, 0), 0) AS cost,
      COALESCE(x.source, 'merged') AS source,
      x.source_updated_at,
      x.next_restock_at
    FROM jsonb_to_recordset(p_items) AS x(
      country_code text,
      item_id integer,
      item_name text,
      category text,
      is_contraband boolean,
      stock integer,
      cost bigint,
      source text,
      source_updated_at timestamptz,
      next_restock_at timestamptz
    )
    WHERE x.country_code IS NOT NULL
      AND x.item_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.countries c WHERE c.code = x.country_code)
  LOOP
    v_fetched := v_fetched + 1;

    -- Keep items catalog fresh automatically if new foreign items appear
    INSERT INTO public.items (id, name, category, is_contraband, updated_at)
    VALUES (
      v_rec.item_id,
      COALESCE(NULLIF(v_rec.item_name, ''), 'Item #' || v_rec.item_id),
      CASE WHEN v_rec.category IN ('plushie', 'flower', 'drug', 'contraband', 'other') THEN v_rec.category ELSE 'other' END,
      v_rec.is_contraband OR v_rec.category = 'contraband',
      v_now
    )
    ON CONFLICT (id) DO UPDATE SET
      name = CASE
        WHEN EXCLUDED.name <> '' AND EXCLUDED.name NOT LIKE 'Item #%' THEN EXCLUDED.name
        ELSE public.items.name
      END,
      updated_at = CASE
        WHEN EXCLUDED.name IS DISTINCT FROM public.items.name THEN v_now
        ELSE public.items.updated_at
      END;

    -- Compare against persistent current state (no cold-start duplicates!)
    SELECT * INTO v_prev
    FROM public.current_stocks
    WHERE country_code = v_rec.country_code AND item_id = v_rec.item_id;
    v_found_prev := FOUND;

    IF v_found_prev THEN
      -- Ignore stale payloads from an older upstream cache
      IF v_rec.source_updated_at IS NOT NULL
         AND v_prev.source_updated_at IS NOT NULL
         AND v_rec.source_updated_at < v_prev.source_updated_at THEN
        CONTINUE;
      END IF;

      -- No material change: skip history insert completely!
      IF v_prev.stock = v_rec.stock
         AND v_prev.cost = v_rec.cost
         AND (v_rec.next_restock_at IS NULL OR v_prev.next_restock_at IS NOT DISTINCT FROM v_rec.next_restock_at) THEN
        IF v_rec.source_updated_at IS DISTINCT FROM v_prev.source_updated_at THEN
          UPDATE public.current_stocks
          SET source_updated_at = v_rec.source_updated_at, updated_at = v_now
          WHERE country_code = v_rec.country_code AND item_id = v_rec.item_id;
        END IF;
        CONTINUE;
      END IF;
    END IF;

    -- Classify change event
    IF NOT v_found_prev THEN
      v_event_type := 'baseline';
    ELSIF v_prev.stock = 0 AND v_rec.stock > 0 THEN
      v_event_type := 'restock';
    ELSIF v_rec.stock > v_prev.stock + GREATEST(5, floor(v_prev.stock * 0.25)::integer) THEN
      v_event_type := 'restock';
    ELSIF v_prev.stock > 0 AND v_rec.stock = 0 THEN
      v_event_type := 'sellout';
    ELSE
      v_event_type := 'change';
    END IF;

    -- Upsert current snapshot in place
    INSERT INTO public.current_stocks (
      country_code, item_id, stock, cost, source,
      source_updated_at, next_restock_at, last_changed_at, updated_at
    ) VALUES (
      v_rec.country_code,
      v_rec.item_id,
      v_rec.stock,
      v_rec.cost,
      CASE WHEN v_rec.source IN ('prombot', 'yata', 'merged') THEN v_rec.source ELSE 'merged' END,
      COALESCE(v_rec.source_updated_at, v_now),
      v_rec.next_restock_at,
      v_now,
      v_now
    )
    ON CONFLICT (country_code, item_id) DO UPDATE SET
      stock = EXCLUDED.stock,
      cost = EXCLUDED.cost,
      source = EXCLUDED.source,
      source_updated_at = EXCLUDED.source_updated_at,
      next_restock_at = COALESCE(EXCLUDED.next_restock_at, CASE WHEN EXCLUDED.stock = 0 THEN public.current_stocks.next_restock_at ELSE NULL END),
      last_changed_at = v_now,
      updated_at = v_now;

    -- Insert compact event row only if stock/cost changed (or baseline)
    IF NOT v_found_prev OR v_prev.stock <> v_rec.stock OR v_prev.cost <> v_rec.cost THEN
      INSERT INTO public.stock_events (
        country_code, item_id, stock, prev_stock, cost, event_type, recorded_at
      ) VALUES (
        v_rec.country_code,
        v_rec.item_id,
        v_rec.stock,
        CASE WHEN v_found_prev THEN v_prev.stock ELSE NULL END,
        v_rec.cost,
        v_event_type,
        v_now
      );
      v_changed := v_changed + 1;
    END IF;

    -- Update compact rolling EWMA stats for prediction engine
    SELECT * INTO v_stat
    FROM public.stock_restock_stats
    WHERE country_code = v_rec.country_code AND item_id = v_rec.item_id;
    v_found_stat := FOUND;

    v_new_drain := CASE WHEN v_found_stat THEN v_stat.avg_drain_per_min ELSE 0 END;
    v_new_restock_qty := CASE WHEN v_found_stat THEN v_stat.avg_restock_qty ELSE GREATEST(v_rec.stock, 0) END;
    v_new_interval := CASE WHEN v_found_stat THEN v_stat.avg_restock_interval_min ELSE NULL END;
    v_new_restock_samples := CASE WHEN v_found_stat THEN v_stat.restock_samples ELSE 0 END;
    v_new_drain_samples := CASE WHEN v_found_stat THEN v_stat.drain_samples ELSE 0 END;
    v_last_restock := CASE WHEN v_found_stat THEN v_stat.last_restock_at ELSE NULL END;
    v_last_sellout := CASE WHEN v_found_stat THEN v_stat.last_sellout_at ELSE NULL END;
    v_pred_restock := CASE
      WHEN v_rec.next_restock_at IS NOT NULL AND v_rec.next_restock_at > v_now THEN v_rec.next_restock_at
      WHEN v_found_stat THEN v_stat.predicted_next_restock_at
      ELSE NULL
    END;
    v_pred_sellout := NULL;

    IF v_event_type = 'restock' THEN
      v_restocks := v_restocks + 1;
      v_new_restock_samples := v_new_restock_samples + 1;
      IF v_new_restock_samples = 1 THEN
        v_new_restock_qty := GREATEST(v_rec.stock - COALESCE(v_prev.stock, 0), v_rec.stock);
      ELSE
        v_new_restock_qty := round((1 - v_alpha) * v_new_restock_qty + v_alpha * GREATEST(v_rec.stock - COALESCE(v_prev.stock, 0), 1))::integer;
      END IF;
      IF v_last_restock IS NOT NULL THEN
        v_elapsed_min := EXTRACT(EPOCH FROM (v_now - v_last_restock)) / 60.0;
        IF v_elapsed_min BETWEEN 10 AND 10080 THEN
          IF v_new_interval IS NULL THEN
            v_new_interval := round(v_elapsed_min)::integer;
          ELSE
            v_new_interval := round((1 - v_alpha) * v_new_interval + v_alpha * v_elapsed_min)::integer;
          END IF;
        END IF;
      END IF;
      v_last_restock := v_now;
      IF v_rec.next_restock_at IS NOT NULL AND v_rec.next_restock_at > v_now THEN
        v_pred_restock := v_rec.next_restock_at;
      ELSIF v_new_interval IS NOT NULL THEN
        v_pred_restock := v_now + make_interval(mins => v_new_interval);
      END IF;
    ELSIF v_event_type = 'sellout' THEN
      v_sellouts := v_sellouts + 1;
      v_last_sellout := v_now;
      IF v_found_prev AND v_prev.stock > 0 THEN
        v_elapsed_min := EXTRACT(EPOCH FROM (v_now - v_prev.last_changed_at)) / 60.0;
        IF v_elapsed_min >= 0.5 THEN
          v_inst_drain := LEAST((v_prev.stock::numeric / v_elapsed_min), 5000);
          IF v_new_drain_samples = 0 THEN
            v_new_drain := v_inst_drain;
          ELSE
            v_new_drain := (1 - v_alpha) * v_new_drain + v_alpha * v_inst_drain;
          END IF;
          v_new_drain_samples := v_new_drain_samples + 1;
        END IF;
      END IF;
      IF v_rec.next_restock_at IS NOT NULL AND v_rec.next_restock_at > v_now THEN
        v_pred_restock := v_rec.next_restock_at;
      ELSIF v_new_interval IS NOT NULL AND v_last_restock IS NOT NULL THEN
        v_pred_restock := v_last_restock + make_interval(mins => v_new_interval);
      END IF;
    ELSIF v_event_type = 'change' AND v_found_prev AND v_prev.stock > v_rec.stock THEN
      v_elapsed_min := EXTRACT(EPOCH FROM (v_now - v_prev.last_changed_at)) / 60.0;
      IF v_elapsed_min >= 0.5 THEN
        v_inst_drain := LEAST(((v_prev.stock - v_rec.stock)::numeric / v_elapsed_min), 5000);
        IF v_new_drain_samples = 0 THEN
          v_new_drain := v_inst_drain;
        ELSE
          v_new_drain := (1 - v_alpha) * v_new_drain + v_alpha * v_inst_drain;
        END IF;
        v_new_drain_samples := v_new_drain_samples + 1;
      END IF;
    END IF;

    IF v_rec.stock > 0 AND v_new_drain > 0 THEN
      v_pred_sellout := v_now + make_interval(mins => LEAST(round(v_rec.stock / v_new_drain)::integer, 43200));
    END IF;

    v_conf := LEAST(1.0, round(((v_new_drain_samples * 0.08) + (v_new_restock_samples * 0.12) + (CASE WHEN v_rec.next_restock_at IS NOT NULL THEN 0.35 ELSE 0 END))::numeric, 3));

    INSERT INTO public.stock_restock_stats (
      country_code, item_id, avg_drain_per_min, avg_restock_qty,
      avg_restock_interval_min, last_restock_at, last_sellout_at,
      predicted_next_restock_at, predicted_sellout_at,
      restock_samples, drain_samples, confidence, updated_at
    ) VALUES (
      v_rec.country_code, v_rec.item_id, v_new_drain, v_new_restock_qty,
      v_new_interval, v_last_restock, v_last_sellout,
      v_pred_restock, v_pred_sellout,
      v_new_restock_samples, v_new_drain_samples, v_conf, v_now
    )
    ON CONFLICT (country_code, item_id) DO UPDATE SET
      avg_drain_per_min = EXCLUDED.avg_drain_per_min,
      avg_restock_qty = EXCLUDED.avg_restock_qty,
      avg_restock_interval_min = EXCLUDED.avg_restock_interval_min,
      last_restock_at = EXCLUDED.last_restock_at,
      last_sellout_at = EXCLUDED.last_sellout_at,
      predicted_next_restock_at = EXCLUDED.predicted_next_restock_at,
      predicted_sellout_at = EXCLUDED.predicted_sellout_at,
      restock_samples = EXCLUDED.restock_samples,
      drain_samples = EXCLUDED.drain_samples,
      confidence = EXCLUDED.confidence,
      updated_at = v_now;
  END LOOP;

  INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms, ran_at)
  VALUES ('stocks', 'ok', v_fetched, v_changed, v_restocks, GREATEST(COALESCE(p_duration_ms, 0), 0), v_now);

  RETURN jsonb_build_object(
    'fetched', v_fetched,
    'changed', v_changed,
    'restocks', v_restocks,
    'sellouts', v_sellouts
  );
END;
$$;

-- 11. Atomic Market Prices Upsert RPC
CREATE OR REPLACE FUNCTION public.upsert_market_prices(
  p_items jsonb,
  p_duration_ms integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := now();
  v_count integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array';
  END IF;

  INSERT INTO public.market_prices (
    item_id, item_name, market_price, bazaar_average, lowest_price, total_bazaars, updated_at
  )
  SELECT
    x.item_id,
    COALESCE(NULLIF(x.item_name, ''), 'Item #' || x.item_id),
    x.market_price,
    x.bazaar_average,
    x.lowest_price,
    COALESCE(x.total_bazaars, 0),
    v_now
  FROM jsonb_to_recordset(p_items) AS x(
    item_id integer,
    item_name text,
    market_price bigint,
    bazaar_average bigint,
    lowest_price bigint,
    total_bazaars integer
  )
  WHERE x.item_id IS NOT NULL AND x.item_id > 0
  ON CONFLICT (item_id) DO UPDATE SET
    item_name = EXCLUDED.item_name,
    market_price = EXCLUDED.market_price,
    bazaar_average = EXCLUDED.bazaar_average,
    lowest_price = EXCLUDED.lowest_price,
    total_bazaars = EXCLUDED.total_bazaars,
    updated_at = v_now;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms, ran_at)
  VALUES ('market', 'ok', v_count, v_count, 0, GREATEST(COALESCE(p_duration_ms, 0), 0), v_now);

  RETURN jsonb_build_object('upserted', v_count);
END;
$$;

-- 12. Batched Retention & Hard-Cap Pruning Function
CREATE OR REPLACE FUNCTION public.prune_stock_history(
  p_raw_days integer DEFAULT 7,
  p_max_events integer DEFAULT 300000,
  p_runs_days integer DEFAULT 3
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted_events integer := 0;
  v_deleted_cap integer := 0;
  v_deleted_runs integer := 0;
  v_batch integer := 0;
  v_total_events bigint := 0;
  v_overflow bigint := 0;
BEGIN
  -- 1. Delete stock_events older than p_raw_days in bounded batches
  LOOP
    DELETE FROM public.stock_events
    WHERE id IN (
      SELECT id FROM public.stock_events
      WHERE recorded_at < now() - make_interval(days => GREATEST(p_raw_days, 1))
      ORDER BY id
      LIMIT 5000
    );
    GET DIAGNOSTICS v_batch = ROW_COUNT;
    v_deleted_events := v_deleted_events + v_batch;
    EXIT WHEN v_batch < 5000;
  END LOOP;

  -- 2. Enforce hard row-count ceiling so bursts can NEVER fill disk
  SELECT count(*) INTO v_total_events FROM public.stock_events;
  IF v_total_events > p_max_events THEN
    v_overflow := v_total_events - p_max_events;
    LOOP
      EXIT WHEN v_overflow <= 0;
      DELETE FROM public.stock_events
      WHERE id IN (
        SELECT id FROM public.stock_events
        ORDER BY id ASC
        LIMIT LEAST(v_overflow, 5000)::integer
      );
      GET DIAGNOSTICS v_batch = ROW_COUNT;
      v_deleted_cap := v_deleted_cap + v_batch;
      v_overflow := v_overflow - v_batch;
      EXIT WHEN v_batch = 0;
    END LOOP;
  END IF;

  -- 3. Delete old poller_runs
  DELETE FROM public.poller_runs
  WHERE ran_at < now() - make_interval(days => GREATEST(p_runs_days, 1));
  GET DIAGNOSTICS v_deleted_runs = ROW_COUNT;

  -- 4. Log pruning run (only when something was pruned or daily check)
  IF (v_deleted_events + v_deleted_cap + v_deleted_runs) > 0 THEN
    INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms)
    VALUES ('prune', 'ok', v_deleted_events + v_deleted_cap + v_deleted_runs, v_deleted_events + v_deleted_cap, 0, 0);
  END IF;

  RETURN jsonb_build_object(
    'deleted_events_age', v_deleted_events,
    'deleted_events_cap', v_deleted_cap,
    'deleted_poller_runs', v_deleted_runs
  );
END;
$$;

-- 13. Database Health & Storage Telemetry RPC (service_role only)
CREATE OR REPLACE FUNCTION public.get_db_health()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_db_bytes bigint;
  v_tables jsonb;
  v_recent_runs jsonb;
  v_oldest_event timestamptz;
  v_newest_event timestamptz;
  v_cron_jobs jsonb := '[]'::jsonb;
BEGIN
  SELECT pg_database_size(current_database()) INTO v_db_bytes;

  SELECT COALESCE(jsonb_agg(t ORDER BY t.total_bytes DESC), '[]'::jsonb) INTO v_tables
  FROM (
    SELECT
      n.nspname || '.' || c.relname AS table_name,
      pg_total_relation_size(c.oid) AS total_bytes,
      GREATEST(c.reltuples::bigint, 0) AS est_rows
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'private')
      AND c.relkind = 'r'
  ) t;

  SELECT COALESCE(jsonb_agg(r), '[]'::jsonb) INTO v_recent_runs
  FROM (
    SELECT id, job, status, fetched_count, changed_count, restock_count, duration_ms, error_message, ran_at
    FROM public.poller_runs
    ORDER BY ran_at DESC
    LIMIT 20
  ) r;

  SELECT min(recorded_at), max(recorded_at)
  INTO v_oldest_event, v_newest_event
  FROM public.stock_events;

  BEGIN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('jobname', j.jobname, 'schedule', j.schedule, 'active', j.active)), '[]'::jsonb)
    INTO v_cron_jobs
    FROM cron.job j;
  EXCEPTION WHEN OTHERS THEN
    v_cron_jobs := '[]'::jsonb;
  END;

  RETURN jsonb_build_object(
    'db_bytes', v_db_bytes,
    'free_tier_limit_bytes', 524288000,
    'tables', v_tables,
    'oldest_event_at', v_oldest_event,
    'newest_event_at', v_newest_event,
    'recent_runs', v_recent_runs,
    'cron_jobs', v_cron_jobs,
    'exact_counts', jsonb_build_object(
      'countries', (SELECT count(*) FROM public.countries),
      'items', (SELECT count(*) FROM public.items),
      'market_prices', (SELECT count(*) FROM public.market_prices),
      'current_stocks', (SELECT count(*) FROM public.current_stocks),
      'stock_events', (SELECT count(*) FROM public.stock_events),
      'stock_restock_stats', (SELECT count(*) FROM public.stock_restock_stats),
      'app_users', (SELECT count(*) FROM private.app_users),
      'tracked_targets', (SELECT count(*) FROM private.tracked_targets)
    )
  );
END;
$$;

-- 14. Locked-Down RPCs for Private User Vault & Target Tracker (service_role only)
CREATE OR REPLACE FUNCTION public.upsert_app_user_with_key(
  p_torn_id bigint,
  p_name text,
  p_encrypted_key text,
  p_key_iv text,
  p_key_tag text,
  p_key_access_level text,
  p_key_hint text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_prefs jsonb;
BEGIN
  INSERT INTO private.app_users (torn_id, name, last_login_at)
  VALUES (p_torn_id, COALESCE(NULLIF(p_name, ''), 'Torn #' || p_torn_id), now())
  ON CONFLICT (torn_id) DO UPDATE SET
    name = EXCLUDED.name,
    last_login_at = now()
  RETURNING id INTO v_user_id;

  INSERT INTO private.user_api_keys (
    user_id, encrypted_key, key_iv, key_tag, key_access_level, key_hint, last_verified_at, updated_at
  ) VALUES (
    v_user_id, p_encrypted_key, p_key_iv, p_key_tag,
    COALESCE(NULLIF(p_key_access_level, ''), 'unknown'),
    COALESCE(p_key_hint, ''),
    now(), now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    encrypted_key = EXCLUDED.encrypted_key,
    key_iv = EXCLUDED.key_iv,
    key_tag = EXCLUDED.key_tag,
    key_access_level = EXCLUDED.key_access_level,
    key_hint = EXCLUDED.key_hint,
    last_verified_at = now(),
    updated_at = now();

  INSERT INTO private.user_preferences (user_id, settings)
  VALUES (v_user_id, '{}'::jsonb)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT settings INTO v_prefs
  FROM private.user_preferences
  WHERE user_id = v_user_id;

  RETURN jsonb_build_object(
    'user_id', v_user_id,
    'torn_id', p_torn_id,
    'name', COALESCE(NULLIF(p_name, ''), 'Torn #' || p_torn_id),
    'settings', COALESCE(v_prefs, '{}'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_user_session_data(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'user_id', u.id,
    'torn_id', u.torn_id,
    'name', u.name,
    'key_access_level', k.key_access_level,
    'key_hint', k.key_hint,
    'encrypted_key', k.encrypted_key,
    'key_iv', k.key_iv,
    'key_tag', k.key_tag,
    'settings', COALESCE(p.settings, '{}'::jsonb),
    'last_verified_at', k.last_verified_at
  ) INTO v_result
  FROM private.app_users u
  JOIN private.user_api_keys k ON k.user_id = u.id
  LEFT JOIN private.user_preferences p ON p.user_id = u.id
  WHERE u.id = p_user_id;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_user_preferences(
  p_user_id uuid,
  p_settings jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO private.user_preferences (user_id, settings, updated_at)
  VALUES (p_user_id, COALESCE(p_settings, '{}'::jsonb), now())
  ON CONFLICT (user_id) DO UPDATE SET
    settings = EXCLUDED.settings,
    updated_at = now();

  RETURN jsonb_build_object('saved', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_user_account(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM private.app_users WHERE id = p_user_id;
  RETURN jsonb_build_object('deleted', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_tracked_targets(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(t ORDER BY t.id ASC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT id, target_torn_id, name, last_state, status_description,
           destination, method, has_island, depart_at, eta_at, updated_at
    FROM private.tracked_targets
    WHERE user_id = p_user_id
  ) t;
  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_tracked_target(
  p_user_id uuid,
  p_target_torn_id bigint,
  p_name text DEFAULT 'Loading...',
  p_method text DEFAULT 'standard',
  p_has_island boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row private.tracked_targets%ROWTYPE;
BEGIN
  INSERT INTO private.tracked_targets (user_id, target_torn_id, name, method, has_island, last_state)
  VALUES (
    p_user_id,
    p_target_torn_id,
    COALESCE(NULLIF(p_name, ''), 'Player #' || p_target_torn_id),
    CASE WHEN p_method IN ('standard', 'airstrip', 'wlt', 'business') THEN p_method ELSE 'standard' END,
    COALESCE(p_has_island, false),
    'New'
  )
  ON CONFLICT (user_id, target_torn_id) DO UPDATE SET
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_tracked_target_state(
  p_target_id bigint,
  p_user_id uuid,
  p_name text DEFAULT NULL,
  p_last_state text DEFAULT NULL,
  p_status_description text DEFAULT NULL,
  p_destination text DEFAULT NULL,
  p_method text DEFAULT NULL,
  p_has_island boolean DEFAULT NULL,
  p_depart_at timestamptz DEFAULT NULL,
  p_eta_at timestamptz DEFAULT NULL,
  p_clear_flight boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row private.tracked_targets%ROWTYPE;
BEGIN
  UPDATE private.tracked_targets
  SET
    name = COALESCE(p_name, name),
    last_state = COALESCE(p_last_state, last_state),
    status_description = COALESCE(p_status_description, status_description),
    destination = CASE WHEN p_clear_flight THEN p_destination ELSE COALESCE(p_destination, destination) END,
    method = CASE WHEN p_method IN ('standard', 'airstrip', 'wlt', 'business') THEN p_method ELSE method END,
    has_island = COALESCE(p_has_island, has_island),
    depart_at = CASE WHEN p_clear_flight THEN NULL ELSE COALESCE(p_depart_at, depart_at) END,
    eta_at = CASE WHEN p_clear_flight THEN NULL ELSE COALESCE(p_eta_at, eta_at) END,
    updated_at = now()
  WHERE id = p_target_id AND user_id = p_user_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_tracked_target(
  p_target_id bigint,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM private.tracked_targets WHERE id = p_target_id AND user_id = p_user_id;
  RETURN jsonb_build_object('deleted', FOUND);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_all_targets_for_polling()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(t), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      tt.id,
      tt.user_id,
      tt.target_torn_id,
      tt.name,
      tt.last_state,
      tt.status_description,
      tt.destination,
      tt.method,
      tt.has_island,
      tt.depart_at,
      tt.eta_at,
      k.encrypted_key,
      k.key_iv,
      k.key_tag
    FROM private.tracked_targets tt
    JOIN private.user_api_keys k ON k.user_id = tt.user_id
    ORDER BY tt.updated_at ASC
    LIMIT 200
  ) t;
  RETURN v_rows;
END;
$$;

-- Log poller errors cleanly (service_role only)
CREATE OR REPLACE FUNCTION public.log_poller_error(
  p_job text,
  p_error_message text,
  p_duration_ms integer DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.poller_runs (job, status, error_message, duration_ms)
  VALUES (
    CASE WHEN p_job IN ('stocks', 'market', 'targets', 'prune') THEN p_job ELSE 'stocks' END,
    'error',
    LEFT(COALESCE(p_error_message, 'Unknown error'), 500),
    GREATEST(COALESCE(p_duration_ms, 0), 0)
  );
END;
$$;

-- Lock down ALL privileged functions so anon/authenticated/PUBLIC cannot call them
REVOKE ALL ON FUNCTION public.ingest_stock_snapshot(jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_market_prices(jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prune_stock_history(integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_db_health() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_app_user_with_key(bigint, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_user_session_data(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_user_preferences(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_user_account(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_tracked_targets(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_tracked_target(uuid, bigint, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_tracked_target_state(bigint, uuid, text, text, text, text, text, boolean, timestamptz, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_tracked_target(bigint, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_all_targets_for_polling() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_poller_error(text, text, integer) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.ingest_stock_snapshot(jsonb, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.upsert_market_prices(jsonb, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.prune_stock_history(integer, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_db_health() TO service_role;
GRANT EXECUTE ON FUNCTION public.upsert_app_user_with_key(bigint, text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_user_session_data(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_user_preferences(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_user_account(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_tracked_targets(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.upsert_tracked_target(uuid, bigint, text, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_tracked_target_state(bigint, uuid, text, text, text, text, text, boolean, timestamptz, timestamptz, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_tracked_target(bigint, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.list_all_targets_for_polling() TO service_role;
GRANT EXECUTE ON FUNCTION public.log_poller_error(text, text, integer) TO service_role;

-- 15. Automatic Retention via pg_cron (keeps DB < 40 MB forever!)
DO $$
BEGIN
  PERFORM cron.unschedule('prune-stock-history-hourly');
EXCEPTION WHEN OTHERS THEN NULL;
END;
$$;

SELECT cron.schedule(
  'prune-stock-history-hourly',
  '17 * * * *',
  $$SELECT public.prune_stock_history(7, 300000, 3);$$
);

DO $$
BEGIN
  PERFORM cron.unschedule('prune-cron-log-daily');
EXCEPTION WHEN OTHERS THEN NULL;
END;
$$;

SELECT cron.schedule(
  'prune-cron-log-daily',
  '23 3 * * *',
  $$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '3 days';$$
);
