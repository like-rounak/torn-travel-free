-- Prediction Engine v2: Semi-Markov OOS Cooldown, Diurnal Demand Profile,
-- Set-Based Low-Latency Ingestion, Zero Cost-Only Event Bloat, Shadow Backtester,
-- and 60-Day Raw Retention.

-- 1. Extend stock_restock_stats with robust Semi-Markov quantile & accuracy columns
ALTER TABLE public.stock_restock_stats
  ADD COLUMN IF NOT EXISTS oos_cooldown_p20_min numeric(6,1),
  ADD COLUMN IF NOT EXISTS oos_cooldown_p50_min numeric(6,1),
  ADD COLUMN IF NOT EXISTS oos_cooldown_p80_min numeric(6,1),
  ADD COLUMN IF NOT EXISTS oos_cooldown_mad_min numeric(6,1),
  ADD COLUMN IF NOT EXISTS oos_samples integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS peak_p90_qty integer,
  ADD COLUMN IF NOT EXISTS restock_qty_censored boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS model_mae_min numeric(5,2),
  ADD COLUMN IF NOT EXISTS interval_mae_min numeric(5,2),
  ADD COLUMN IF NOT EXISTS prombot_mae_min numeric(5,2),
  ADD COLUMN IF NOT EXISTS prombot_blend_weight numeric(3,2) NOT NULL DEFAULT 0;

-- 2. Compact 24-hour UTC diurnal demand multipliers (~400 KB; public read, zero PII)
CREATE TABLE IF NOT EXISTS public.demand_hour_profile (
  scope text NOT NULL CHECK (scope IN ('global', 'item', 'country')),
  scope_key text NOT NULL,
  utc_hour smallint NOT NULL CHECK (utc_hour BETWEEN 0 AND 23),
  drain_multiplier numeric(5,3) NOT NULL DEFAULT 1.000,
  sample_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, scope_key, utc_hour)
);

ALTER TABLE public.demand_hour_profile ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demand_hour_profile FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.demand_hour_profile TO anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON public.demand_hour_profile TO service_role;

DROP POLICY IF EXISTS "public_read_demand_hour_profile" ON public.demand_hour_profile;
CREATE POLICY "public_read_demand_hour_profile" ON public.demand_hour_profile
  FOR SELECT TO anon, authenticated USING (true);

-- 3. Self-graded shadow backtest scores (~1-2 MB capped at 30d; service_role only)
CREATE TABLE IF NOT EXISTS public.prediction_shadow_scores (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  country_code text NOT NULL,
  item_id integer NOT NULL,
  sellout_at timestamptz,
  actual_restock_at timestamptz NOT NULL,
  actual_oos_min numeric(6,1),
  v2_pred_restock_at timestamptz,
  v2_err_min numeric(6,1),
  v1_pred_restock_at timestamptz,
  v1_err_min numeric(6,1),
  prombot_pred_restock_at timestamptz,
  prombot_err_min numeric(6,1),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS prediction_shadow_scores_recorded_at_brin_idx
  ON public.prediction_shadow_scores USING brin (recorded_at)
  WITH (pages_per_range = 64);

ALTER TABLE public.prediction_shadow_scores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prediction_shadow_scores FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.prediction_shadow_scores TO service_role;

-- 4. Allow 'flicker' event tagging without breaking any existing checks
DO $$
DECLARE
  v_con text;
BEGIN
  SELECT conname INTO v_con
  FROM pg_constraint
  WHERE conrelid = 'public.stock_events'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%event_type%';
  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.stock_events DROP CONSTRAINT %I', v_con);
  END IF;
END $$;

ALTER TABLE public.stock_events
  ADD CONSTRAINT stock_events_event_type_check
  CHECK (event_type IN ('baseline', 'change', 'restock', 'sellout', 'flicker')) NOT VALID;
ALTER TABLE public.stock_events VALIDATE CONSTRAINT stock_events_event_type_check;

-- 4b. Allow 'recalibrate' job tag in poller_runs
DO $$
DECLARE
  v_con text;
BEGIN
  SELECT conname INTO v_con
  FROM pg_constraint
  WHERE conrelid = 'public.poller_runs'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%job%';
  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.poller_runs DROP CONSTRAINT %I', v_con);
  END IF;
END $$;

ALTER TABLE public.poller_runs
  ADD CONSTRAINT poller_runs_job_check
  CHECK (job IN ('stocks', 'market', 'flightclub', 'traders', 'cityshop', 'prune', 'recalibrate')) NOT VALID;
ALTER TABLE public.poller_runs VALIDATE CONSTRAINT poller_runs_job_check;

-- 5. Diff-only price upserts (stop rewriting unchanged rows every 10m/30m)
CREATE OR REPLACE FUNCTION public.upsert_market_prices(p_items jsonb, p_duration_ms integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := now();
  v_fetched integer := 0;
  v_changed integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array';
  END IF;

  SELECT count(*) INTO v_fetched
  FROM jsonb_to_recordset(p_items) AS x(item_id integer)
  WHERE x.item_id IS NOT NULL AND x.item_id > 0;

  INSERT INTO public.market_prices (
    item_id, item_name, market_price, bazaar_average, lowest_price, total_bazaars,
    market_updated_at, bazaar_updated_at, updated_at
  )
  SELECT
    x.item_id,
    COALESCE(NULLIF(x.item_name, ''), 'Item #' || x.item_id),
    x.market_price,
    x.bazaar_average,
    x.lowest_price,
    COALESCE(x.total_bazaars, 0),
    CASE WHEN x.market_price IS NOT NULL THEN v_now ELSE NULL END,
    CASE WHEN x.bazaar_average IS NOT NULL THEN v_now ELSE NULL END,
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
    item_name = COALESCE(NULLIF(EXCLUDED.item_name, ''), public.market_prices.item_name),
    market_price = COALESCE(EXCLUDED.market_price, public.market_prices.market_price),
    bazaar_average = COALESCE(EXCLUDED.bazaar_average, public.market_prices.bazaar_average),
    lowest_price = COALESCE(EXCLUDED.lowest_price, public.market_prices.lowest_price),
    total_bazaars = EXCLUDED.total_bazaars,
    market_updated_at = COALESCE(EXCLUDED.market_updated_at, public.market_prices.market_updated_at),
    bazaar_updated_at = COALESCE(EXCLUDED.bazaar_updated_at, public.market_prices.bazaar_updated_at),
    updated_at = v_now
  WHERE
    public.market_prices.market_price IS DISTINCT FROM COALESCE(EXCLUDED.market_price, public.market_prices.market_price)
    OR public.market_prices.bazaar_average IS DISTINCT FROM COALESCE(EXCLUDED.bazaar_average, public.market_prices.bazaar_average)
    OR public.market_prices.lowest_price IS DISTINCT FROM COALESCE(EXCLUDED.lowest_price, public.market_prices.lowest_price)
    OR public.market_prices.total_bazaars IS DISTINCT FROM EXCLUDED.total_bazaars;

  GET DIAGNOSTICS v_changed = ROW_COUNT;

  INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms, ran_at)
  VALUES ('market', 'ok', v_fetched, v_changed, 0, GREATEST(COALESCE(p_duration_ms, 0), 0), v_now);

  RETURN jsonb_build_object('fetched', v_fetched, 'upserted', v_changed);
END;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_flightclub_prices(p_items jsonb, p_duration_ms integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := now();
  v_fetched integer := 0;
  v_changed integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array';
  END IF;

  SELECT count(*) INTO v_fetched
  FROM jsonb_to_recordset(p_items) AS x(item_id integer, flightclub_price bigint)
  WHERE x.item_id IS NOT NULL AND x.item_id > 0 AND x.flightclub_price IS NOT NULL AND x.flightclub_price > 0;

  INSERT INTO public.market_prices (item_id, item_name, flightclub_price, flightclub_updated_at, updated_at)
  SELECT x.item_id, COALESCE(NULLIF(x.item_name, ''), 'Item #' || x.item_id), x.flightclub_price, v_now, v_now
  FROM jsonb_to_recordset(p_items) AS x(item_id integer, item_name text, flightclub_price bigint)
  WHERE x.item_id IS NOT NULL AND x.item_id > 0 AND x.flightclub_price IS NOT NULL AND x.flightclub_price > 0
  ON CONFLICT (item_id) DO UPDATE SET
    flightclub_price = EXCLUDED.flightclub_price,
    flightclub_updated_at = v_now,
    updated_at = v_now
  WHERE public.market_prices.flightclub_price IS DISTINCT FROM EXCLUDED.flightclub_price;

  GET DIAGNOSTICS v_changed = ROW_COUNT;
  INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms, ran_at)
  VALUES ('flightclub', 'ok', v_fetched, v_changed, 0, GREATEST(COALESCE(p_duration_ms, 0), 0), v_now);
  RETURN jsonb_build_object('fetched', v_fetched, 'upserted', v_changed);
END;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_trader_prices(p_items jsonb, p_duration_ms integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := now();
  v_fetched integer := 0;
  v_changed integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array';
  END IF;

  SELECT count(*) INTO v_fetched
  FROM jsonb_to_recordset(p_items) AS x(item_id integer, trader_price bigint)
  WHERE x.item_id IS NOT NULL AND x.item_id > 0 AND x.trader_price IS NOT NULL AND x.trader_price > 0;

  INSERT INTO public.market_prices (item_id, item_name, trader_price, trader_updated_at, updated_at)
  SELECT x.item_id, COALESCE(NULLIF(x.item_name, ''), 'Item #' || x.item_id), x.trader_price, v_now, v_now
  FROM jsonb_to_recordset(p_items) AS x(item_id integer, item_name text, trader_price bigint)
  WHERE x.item_id IS NOT NULL AND x.item_id > 0 AND x.trader_price IS NOT NULL AND x.trader_price > 0
  ON CONFLICT (item_id) DO UPDATE SET
    trader_price = EXCLUDED.trader_price,
    trader_updated_at = v_now,
    updated_at = v_now
  WHERE public.market_prices.trader_price IS DISTINCT FROM EXCLUDED.trader_price;

  GET DIAGNOSTICS v_changed = ROW_COUNT;
  INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms, ran_at)
  VALUES ('traders', 'ok', v_fetched, v_changed, 0, GREATEST(COALESCE(p_duration_ms, 0), 0), v_now);
  RETURN jsonb_build_object('fetched', v_fetched, 'upserted', v_changed);
END;
$function$;

-- 6. Modular set-based ingest_stock_snapshot() — zero cost-only stock_events bloat,
--    anti-flicker <7m filter, automatic shadow grading, OOS-anchored predictions.
CREATE OR REPLACE FUNCTION public._record_shadow_restock(
  p_cc text,
  p_item_id integer,
  p_now timestamptz,
  p_last_sellout timestamptz,
  p_last_restock timestamptz,
  p_oos_p50 numeric,
  p_avg_int integer,
  p_prombot_eta timestamptz
)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  INSERT INTO public.prediction_shadow_scores (
    country_code, item_id, sellout_at, actual_restock_at, actual_oos_min,
    v2_pred_restock_at, v2_err_min, v1_pred_restock_at, v1_err_min,
    prombot_pred_restock_at, prombot_err_min, recorded_at
  ) VALUES (
    p_cc, p_item_id, p_last_sellout, p_now,
    CASE WHEN p_last_sellout IS NOT NULL THEN round((EXTRACT(EPOCH FROM (p_now - p_last_sellout)) / 60.0)::numeric, 1) END,
    CASE WHEN p_last_sellout IS NOT NULL AND p_oos_p50 IS NOT NULL THEN p_last_sellout + make_interval(secs => round(p_oos_p50 * 60)::int) END,
    CASE WHEN p_last_sellout IS NOT NULL AND p_oos_p50 IS NOT NULL THEN round((abs(EXTRACT(EPOCH FROM (p_now - (p_last_sellout + make_interval(secs => round(p_oos_p50 * 60)::int))))) / 60.0)::numeric, 1) END,
    CASE WHEN p_last_restock IS NOT NULL AND p_avg_int IS NOT NULL THEN p_last_restock + make_interval(mins => p_avg_int) END,
    CASE WHEN p_last_restock IS NOT NULL AND p_avg_int IS NOT NULL THEN round((abs(EXTRACT(EPOCH FROM (p_now - (p_last_restock + make_interval(mins => p_avg_int))))) / 60.0)::numeric, 1) END,
    CASE WHEN p_prombot_eta IS NOT NULL AND p_last_sellout IS NOT NULL AND p_prombot_eta > p_last_sellout THEN p_prombot_eta END,
    CASE WHEN p_prombot_eta IS NOT NULL AND p_last_sellout IS NOT NULL AND p_prombot_eta > p_last_sellout THEN round((abs(EXTRACT(EPOCH FROM (p_now - p_prombot_eta))) / 60.0)::numeric, 1) END,
    p_now
  );
$function$;

CREATE OR REPLACE FUNCTION public._ingest_stage_and_items(p_items jsonb, p_now timestamptz)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_fetched int := 0;
BEGIN
  DROP TABLE IF EXISTS pg_temp._inc;
  CREATE TEMP TABLE _inc ON COMMIT DROP AS
  SELECT
    x.country_code,
    x.item_id,
    COALESCE(NULLIF(trim(x.item_name), ''), 'Item #' || x.item_id) AS item_name,
    CASE WHEN x.category IN ('plushie', 'flower', 'drug', 'contraband', 'other') THEN x.category ELSE 'other' END AS category,
    (COALESCE(x.is_contraband, false) OR x.category = 'contraband') AS is_contraband,
    GREATEST(COALESCE(x.stock, 0), 0) AS stock,
    GREATEST(COALESCE(x.cost, 0), 0) AS cost,
    CASE WHEN x.source IN ('prombot', 'yata', 'merged') THEN x.source ELSE 'merged' END AS source,
    COALESCE(x.source_updated_at, p_now) AS source_updated_at,
    CASE WHEN x.next_restock_at > p_now THEN x.next_restock_at ELSE NULL END AS next_restock_at
  FROM jsonb_to_recordset(p_items) AS x(
    country_code text, item_id int, item_name text, category text, is_contraband bool,
    stock int, cost bigint, source text, source_updated_at timestamptz, next_restock_at timestamptz
  )
  JOIN public.countries c ON c.code = x.country_code
  WHERE x.item_id > 0;

  SELECT count(*) INTO v_fetched FROM _inc;

  INSERT INTO public.items (id, name, category, is_contraband, updated_at)
  SELECT DISTINCT ON (item_id) item_id, item_name, category, is_contraband, p_now
  FROM _inc
  ORDER BY item_id, (item_name NOT LIKE 'Item #%') DESC
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    updated_at = p_now
  WHERE EXCLUDED.name <> ''
    AND EXCLUDED.name NOT LIKE 'Item #%'
    AND public.items.name IS DISTINCT FROM EXCLUDED.name;

  RETURN v_fetched;
END;
$function$;

CREATE OR REPLACE FUNCTION public._ingest_build_delta_and_events(p_now timestamptz)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_changed int := 0;
  v_restocks int := 0;
  v_sellouts int := 0;
  v_flickers int := 0;
BEGIN
  DROP TABLE IF EXISTS pg_temp._d;
  CREATE TEMP TABLE _d ON COMMIT DROP AS
  SELECT
    inc.*,
    (cs.country_code IS NOT NULL) AS fp,
    cs.stock AS ps,
    cs.next_restock_at AS pnr,
    cs.last_changed_at AS plc,
    rs.last_restock_at AS slr,
    rs.last_sellout_at AS sls,
    rs.avg_restock_qty AS sarq,
    rs.peak_p90_qty AS sp90,
    rs.avg_restock_interval_min AS sair,
    rs.oos_cooldown_p50_min AS soos,
    rs.avg_drain_per_min AS sadr,
    rs.drain_samples AS sds,
    rs.restock_samples AS srs,
    rs.cycle_samples AS scs,
    rs.avg_stock_duration_min AS sasd,
    rs.predicted_next_restock_at AS spnr,
    (cs.country_code IS NULL OR cs.stock <> inc.stock) AS sc,
    CASE
      WHEN cs.country_code IS NULL THEN 'baseline'
      WHEN cs.stock = 0 AND inc.stock > 0 THEN
        CASE
          WHEN rs.last_sellout_at IS NOT NULL
            AND EXTRACT(EPOCH FROM (p_now - rs.last_sellout_at)) < 420
            AND inc.stock < GREATEST(50, floor(COALESCE(rs.peak_p90_qty, rs.avg_restock_qty, 500) * 0.5)::int)
          THEN 'flicker'
          ELSE 'restock'
        END
      WHEN inc.stock > cs.stock + GREATEST(10, floor(cs.stock * 0.25)::int) THEN 'restock'
      WHEN cs.stock > 0 AND inc.stock = 0 THEN 'sellout'
      ELSE 'change'
    END AS et
  FROM pg_temp._inc inc
  LEFT JOIN public.current_stocks cs ON cs.country_code = inc.country_code AND cs.item_id = inc.item_id
  LEFT JOIN public.stock_restock_stats rs ON rs.country_code = inc.country_code AND rs.item_id = inc.item_id
  WHERE cs.country_code IS NULL OR cs.source_updated_at IS NULL OR inc.source_updated_at >= cs.source_updated_at;

  INSERT INTO public.stock_events (country_code, item_id, stock, prev_stock, cost, event_type, recorded_at)
  SELECT country_code, item_id, stock, ps, cost, et, p_now
  FROM pg_temp._d
  WHERE sc;
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  SELECT
    count(*) FILTER (WHERE et = 'restock'),
    count(*) FILTER (WHERE et = 'sellout'),
    count(*) FILTER (WHERE et = 'flicker')
  INTO v_restocks, v_sellouts, v_flickers
  FROM pg_temp._d
  WHERE sc;

  PERFORM public._record_shadow_restock(d.country_code, d.item_id, p_now, d.sls, d.slr, d.soos, d.sair, d.pnr)
  FROM pg_temp._d d
  WHERE d.ps = 0 AND d.et = 'restock';

  INSERT INTO public.current_stocks (
    country_code, item_id, stock, cost, source, source_updated_at, next_restock_at, last_changed_at, updated_at
  )
  SELECT country_code, item_id, stock, cost, source, source_updated_at, next_restock_at, p_now, p_now
  FROM pg_temp._d
  ON CONFLICT (country_code, item_id) DO UPDATE SET
    stock = EXCLUDED.stock,
    cost = EXCLUDED.cost,
    source = EXCLUDED.source,
    source_updated_at = EXCLUDED.source_updated_at,
    next_restock_at = CASE
      WHEN EXCLUDED.next_restock_at > p_now THEN EXCLUDED.next_restock_at
      WHEN EXCLUDED.stock = 0 AND public.current_stocks.next_restock_at > p_now THEN public.current_stocks.next_restock_at
      ELSE NULL
    END,
    last_changed_at = CASE
      WHEN public.current_stocks.stock <> EXCLUDED.stock THEN p_now
      ELSE public.current_stocks.last_changed_at
    END,
    updated_at = p_now
  WHERE
    public.current_stocks.stock IS DISTINCT FROM EXCLUDED.stock
    OR public.current_stocks.cost IS DISTINCT FROM EXCLUDED.cost
    OR (EXCLUDED.next_restock_at IS NOT NULL AND public.current_stocks.next_restock_at IS DISTINCT FROM EXCLUDED.next_restock_at)
    OR public.current_stocks.source_updated_at IS DISTINCT FROM EXCLUDED.source_updated_at;

  RETURN jsonb_build_object('changed', v_changed, 'restocks', v_restocks, 'sellouts', v_sellouts, 'flickers', v_flickers);
END;
$function$;

CREATE OR REPLACE FUNCTION public._upsert_restock_stats_from_delta(p_now timestamptz)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  WITH c AS (
    SELECT
      d.*,
      CASE WHEN d.et = 'restock' THEN GREATEST(d.stock - COALESCE(d.ps, 0), d.stock) END AS nlq,
      CASE
        WHEN d.et = 'restock' THEN
          CASE
            WHEN COALESCE(d.srs, 0) = 0 THEN GREATEST(d.stock - COALESCE(d.ps, 0), d.stock)
            ELSE round(0.75 * COALESCE(d.sarq, d.stock) + 0.25 * GREATEST(d.stock - COALESCE(d.ps, 0), d.stock))::int
          END
        ELSE COALESCE(d.sarq, d.stock)
      END AS naq,
      CASE
        WHEN d.et = 'sellout' AND d.slr IS NOT NULL
          AND EXTRACT(EPOCH FROM (p_now - d.slr)) BETWEEN 60 AND 172800
          AND COALESCE(d.sp90, d.sarq, d.ps, 0) > 0
        THEN LEAST(COALESCE(d.sp90, d.sarq, d.ps)::numeric / (EXTRACT(EPOCH FROM (p_now - d.slr)) / 60.0), 5000)
        WHEN d.et IN ('change', 'sellout') AND d.fp AND d.ps > d.stock
          AND d.plc IS NOT NULL AND EXTRACT(EPOCH FROM (p_now - d.plc)) >= 30
        THEN LEAST(((d.ps - d.stock)::numeric / (EXTRACT(EPOCH FROM (p_now - d.plc)) / 60.0)), 5000)
      END AS idr
    FROM pg_temp._d d
    WHERE d.sc AND d.et <> 'flicker'
  )
  INSERT INTO public.stock_restock_stats (
    country_code, item_id, avg_drain_per_min, avg_restock_qty, last_restock_qty,
    avg_restock_interval_min, avg_stock_duration_min, last_stock_duration_min,
    cycle_samples, last_restock_at, last_sellout_at,
    predicted_next_restock_at, predicted_sellout_at,
    restock_samples, drain_samples, confidence, updated_at
  )
  SELECT
    c.country_code,
    c.item_id,
    CASE
      WHEN c.idr IS NULL THEN COALESCE(c.sadr, 0)
      WHEN COALESCE(c.sds, 0) = 0 THEN c.idr
      WHEN c.et = 'sellout' THEN 0.65 * COALESCE(c.sadr, c.idr) + 0.35 * c.idr
      ELSE 0.75 * COALESCE(c.sadr, c.idr) + 0.25 * c.idr
    END,
    c.naq,
    c.nlq,
    CASE
      WHEN c.et = 'restock' AND c.slr IS NOT NULL AND EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0 BETWEEN 10 AND 10080 THEN
        CASE
          WHEN c.sair IS NULL THEN round(EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0)::int
          ELSE round(0.75 * c.sair + 0.25 * (EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0))::int
        END
      ELSE c.sair
    END,
    CASE
      WHEN c.et = 'sellout' AND c.slr IS NOT NULL AND EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0 BETWEEN 1 AND 2880 THEN
        CASE
          WHEN c.sasd IS NULL THEN round(EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0)::int
          ELSE round(0.75 * c.sasd + 0.25 * (EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0))::int
        END
      ELSE c.sasd
    END,
    CASE
      WHEN c.et = 'sellout' AND c.slr IS NOT NULL AND EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0 BETWEEN 1 AND 2880
      THEN round(EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0)::int
    END,
    COALESCE(c.scs, 0) + CASE
      WHEN c.et = 'sellout' AND c.slr IS NOT NULL AND EXTRACT(EPOCH FROM (p_now - c.slr)) / 60.0 BETWEEN 1 AND 2880
      THEN 1 ELSE 0 END,
    CASE WHEN c.et = 'restock' THEN p_now ELSE c.slr END,
    CASE WHEN c.et = 'sellout' THEN p_now ELSE c.sls END,
    CASE
      WHEN c.et = 'sellout' AND c.soos IS NOT NULL THEN p_now + make_interval(secs => round(c.soos * 60)::int)
      WHEN c.next_restock_at > p_now THEN c.next_restock_at
      WHEN c.et = 'restock' AND c.sair IS NOT NULL THEN p_now + make_interval(mins => c.sair)
      WHEN c.spnr > p_now THEN c.spnr
      ELSE NULL
    END,
    CASE
      WHEN c.stock > 0 AND COALESCE(c.idr, c.sadr, 0) > 0
      THEN p_now + make_interval(mins => LEAST(round(c.stock / COALESCE(c.idr, c.sadr))::int, 43200))
    END,
    COALESCE(c.srs, 0) + CASE WHEN c.et = 'restock' THEN 1 ELSE 0 END,
    COALESCE(c.sds, 0) + CASE WHEN c.idr IS NOT NULL THEN 1 ELSE 0 END,
    LEAST(1.0, round((
      (COALESCE(c.sds, 0) * 0.03) +
      (COALESCE(c.srs, 0) * 0.08) +
      (COALESCE(c.scs, 0) * 0.06) +
      (CASE WHEN c.soos IS NOT NULL THEN 0.20 ELSE 0 END)
    )::numeric, 3)),
    p_now
  FROM c
  ON CONFLICT (country_code, item_id) DO UPDATE SET
    avg_drain_per_min = EXCLUDED.avg_drain_per_min,
    avg_restock_qty = EXCLUDED.avg_restock_qty,
    last_restock_qty = COALESCE(EXCLUDED.last_restock_qty, public.stock_restock_stats.last_restock_qty),
    avg_restock_interval_min = COALESCE(EXCLUDED.avg_restock_interval_min, public.stock_restock_stats.avg_restock_interval_min),
    avg_stock_duration_min = COALESCE(EXCLUDED.avg_stock_duration_min, public.stock_restock_stats.avg_stock_duration_min),
    last_stock_duration_min = COALESCE(EXCLUDED.last_stock_duration_min, public.stock_restock_stats.last_stock_duration_min),
    cycle_samples = EXCLUDED.cycle_samples,
    last_restock_at = COALESCE(EXCLUDED.last_restock_at, public.stock_restock_stats.last_restock_at),
    last_sellout_at = COALESCE(EXCLUDED.last_sellout_at, public.stock_restock_stats.last_sellout_at),
    predicted_next_restock_at = EXCLUDED.predicted_next_restock_at,
    predicted_sellout_at = EXCLUDED.predicted_sellout_at,
    restock_samples = EXCLUDED.restock_samples,
    drain_samples = EXCLUDED.drain_samples,
    confidence = EXCLUDED.confidence,
    updated_at = p_now;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ingest_stock_snapshot(p_items jsonb, p_duration_ms integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := now();
  v_fetched int;
  v_stats jsonb;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array';
  END IF;
  v_fetched := public._ingest_stage_and_items(p_items, v_now);
  v_stats := public._ingest_build_delta_and_events(v_now);
  PERFORM public._upsert_restock_stats_from_delta(v_now);
  INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms, ran_at)
  VALUES (
    'stocks', 'ok', v_fetched,
    COALESCE((v_stats->>'changed')::int, 0),
    COALESCE((v_stats->>'restocks')::int, 0),
    GREATEST(COALESCE(p_duration_ms, 0), 0),
    v_now
  );
  RETURN jsonb_build_object('fetched', v_fetched) || v_stats;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public._record_shadow_restock(text, integer, timestamptz, timestamptz, timestamptz, numeric, integer, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._ingest_stage_and_items(jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._ingest_build_delta_and_events(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._upsert_restock_stats_from_delta(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ingest_stock_snapshot(jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_stock_snapshot(jsonb, integer) TO service_role;

-- 7. Modular hourly recalibration RPCs: robust OOS quantiles + MAD, uncensored p90 peak,
--    sibling borrowing, 24h UTC empirical-Bayes demand profile, shadow MAE & blend weight.
CREATE OR REPLACE FUNCTION public.recalibrate_oos_stats()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rows integer := 0;
  v_now timestamptz := now();
BEGIN
  WITH ev AS (
    SELECT country_code, item_id, recorded_at, stock,
      LAG(stock) OVER (PARTITION BY country_code, item_id ORDER BY recorded_at) AS ps
    FROM public.stock_events
    WHERE recorded_at >= v_now - interval '60 days' AND event_type <> 'flicker'
  ),
  mr AS (
    SELECT *,
      CASE WHEN ps = 0 AND stock >= 25 THEN 1 ELSE 0 END AS is_r,
      CASE WHEN ps > 0 AND stock = 0 THEN 1 ELSE 0 END AS is_s,
      SUM(CASE WHEN ps = 0 AND stock >= 25 THEN 1 ELSE 0 END)
        OVER (PARTITION BY country_code, item_id ORDER BY recorded_at) AS cid
    FROM ev
    WHERE ps IS NOT NULL
  ),
  cy AS (
    SELECT country_code, item_id, cid,
      min(recorded_at) FILTER (WHERE is_r = 1) AS r_at,
      max(stock) FILTER (WHERE is_r = 1) AS peak,
      min(recorded_at) FILTER (WHERE is_s = 1) AS s_at
    FROM mr
    WHERE cid > 0
    GROUP BY country_code, item_id, cid
  ),
  pr AS (
    SELECT country_code, item_id, peak,
      EXTRACT(EPOCH FROM (s_at - r_at)) / 60.0 AS dur_min,
      EXTRACT(EPOCH FROM (LEAD(r_at) OVER (PARTITION BY country_code, item_id ORDER BY cid) - s_at)) / 60.0 AS oos_min,
      EXTRACT(EPOCH FROM (LEAD(r_at) OVER (PARTITION BY country_code, item_id ORDER BY cid) - r_at)) / 60.0 AS int_min
    FROM cy
    WHERE r_at IS NOT NULL AND s_at IS NOT NULL AND s_at > r_at
  ),
  ag AS (
    SELECT country_code, item_id, count(*)::int AS n,
      round((percentile_cont(0.20) WITHIN GROUP (ORDER BY oos_min))::numeric, 1) AS p20,
      round((percentile_cont(0.50) WITHIN GROUP (ORDER BY oos_min))::numeric, 1) AS p50,
      round((percentile_cont(0.80) WITHIN GROUP (ORDER BY oos_min))::numeric, 1) AS p80,
      round((percentile_cont(0.50) WITHIN GROUP (ORDER BY dur_min))::numeric, 1) AS med_dur,
      round((percentile_cont(0.90) WITHIN GROUP (ORDER BY peak))::numeric)::int AS p90_peak,
      round(avg(int_min)::numeric)::int AS avg_int,
      round(stddev(int_min)::numeric)::int AS sd_int
    FROM pr
    WHERE oos_min BETWEEN 7 AND 1440
    GROUP BY country_code, item_id
  ),
  md AS (
    SELECT p.country_code, p.item_id,
      round((percentile_cont(0.50) WITHIN GROUP (ORDER BY abs(p.oos_min - a.p50)))::numeric, 1) AS mad_min
    FROM pr p
    JOIN ag a USING (country_code, item_id)
    WHERE p.oos_min BETWEEN 7 AND 1440
    GROUP BY p.country_code, p.item_id
  ),
  ip AS (
    SELECT item_id, max(p90_peak)::int AS sib_peak
    FROM ag
    WHERE med_dur >= 10
    GROUP BY item_id
  )
  UPDATE public.stock_restock_stats rs SET
    oos_cooldown_p20_min = a.p20,
    oos_cooldown_p50_min = a.p50,
    oos_cooldown_p80_min = a.p80,
    oos_cooldown_mad_min = m.mad_min,
    oos_samples = a.n,
    restock_qty_censored = (COALESCE(a.med_dur, 0) < 10),
    peak_p90_qty = CASE
      WHEN COALESCE(a.med_dur, 0) < 10 AND ip.sib_peak IS NOT NULL
        THEN GREATEST(COALESCE(a.p90_peak, 0), ip.sib_peak)
      ELSE a.p90_peak
    END,
    avg_restock_interval_min = COALESCE(a.avg_int, rs.avg_restock_interval_min),
    restock_interval_stddev_min = COALESCE(a.sd_int, rs.restock_interval_stddev_min),
    predicted_next_restock_at = CASE
      WHEN cs.stock = 0 AND rs.last_sellout_at IS NOT NULL
        THEN rs.last_sellout_at + make_interval(secs => round(a.p50 * 60)::int)
      ELSE rs.predicted_next_restock_at
    END,
    updated_at = v_now
  FROM ag a
  LEFT JOIN md m USING (country_code, item_id)
  LEFT JOIN ip USING (item_id)
  JOIN public.current_stocks cs ON cs.country_code = a.country_code AND cs.item_id = a.item_id
  WHERE rs.country_code = a.country_code AND rs.item_id = a.item_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.recalibrate_demand_profile()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rows integer := 0;
  v_now timestamptz := now();
  v_gavg numeric := 1;
BEGIN
  DROP TABLE IF EXISTS pg_temp._dt;
  CREATE TEMP TABLE _dt ON COMMIT DROP AS
  WITH ev AS (
    SELECT country_code, recorded_at, stock,
      LAG(stock) OVER (PARTITION BY country_code, item_id ORDER BY recorded_at) AS ps,
      LAG(recorded_at) OVER (PARTITION BY country_code, item_id ORDER BY recorded_at) AS pt
    FROM public.stock_events
    WHERE recorded_at >= v_now - interval '60 days' AND event_type <> 'flicker'
  )
  SELECT country_code, EXTRACT(HOUR FROM recorded_at)::smallint AS utc_hour,
    LEAST(((ps - stock)::numeric / NULLIF(EXTRACT(EPOCH FROM (recorded_at - pt)) / 60.0, 0)), 1000) AS rate
  FROM ev
  WHERE ps IS NOT NULL AND stock < ps AND EXTRACT(EPOCH FROM (recorded_at - pt)) BETWEEN 30 AND 300;

  SELECT COALESCE(NULLIF(avg(rate), 0), 1) INTO v_gavg FROM _dt;

  INSERT INTO public.demand_hour_profile (scope, scope_key, utc_hour, drain_multiplier, sample_count, updated_at)
  SELECT 'global', 'all', utc_hour,
    LEAST(2.500, GREATEST(0.400, round((avg(rate) / v_gavg)::numeric, 3))),
    count(*)::int, v_now
  FROM _dt
  GROUP BY utc_hour
  ON CONFLICT (scope, scope_key, utc_hour) DO UPDATE SET
    drain_multiplier = EXCLUDED.drain_multiplier,
    sample_count = EXCLUDED.sample_count,
    updated_at = v_now;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  WITH cb AS (SELECT country_code, NULLIF(avg(rate), 0) AS ca FROM _dt GROUP BY country_code),
  ch AS (SELECT country_code, utc_hour, count(*)::int AS n, avg(rate) AS ha FROM _dt GROUP BY country_code, utc_hour)
  INSERT INTO public.demand_hour_profile (scope, scope_key, utc_hour, drain_multiplier, sample_count, updated_at)
  SELECT 'country', ch.country_code, ch.utc_hour,
    LEAST(2.500, GREATEST(0.400, round(((ch.n::numeric / (ch.n + 20)) * (ch.ha / COALESCE(cb.ca, v_gavg)) + (20.0 / (ch.n + 20)) * COALESCE(g.drain_multiplier, 1.0))::numeric, 3))),
    ch.n, v_now
  FROM ch
  JOIN cb USING (country_code)
  LEFT JOIN public.demand_hour_profile g ON g.scope = 'global' AND g.scope_key = 'all' AND g.utc_hour = ch.utc_hour
  ON CONFLICT (scope, scope_key, utc_hour) DO UPDATE SET
    drain_multiplier = EXCLUDED.drain_multiplier,
    sample_count = EXCLUDED.sample_count,
    updated_at = v_now;
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.recalibrate_shadow_scores()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rows integer := 0;
  v_now timestamptz := now();
BEGIN
  WITH sc AS (
    SELECT country_code, item_id,
      round(avg(v2_err_min) FILTER (WHERE v2_err_min IS NOT NULL)::numeric, 2) AS v2_mae,
      round(avg(v1_err_min) FILTER (WHERE v1_err_min IS NOT NULL)::numeric, 2) AS v1_mae,
      round(avg(prombot_err_min) FILTER (WHERE prombot_err_min IS NOT NULL)::numeric, 2) AS pb_mae,
      count(*) FILTER (WHERE prombot_err_min IS NOT NULL) AS pb_n
    FROM public.prediction_shadow_scores
    WHERE recorded_at >= v_now - interval '14 days'
    GROUP BY country_code, item_id
  )
  UPDATE public.stock_restock_stats rs SET
    model_mae_min = sc.v2_mae,
    interval_mae_min = sc.v1_mae,
    prombot_mae_min = sc.pb_mae,
    prombot_blend_weight = CASE
      WHEN sc.pb_n >= 5 AND sc.pb_mae IS NOT NULL AND sc.v2_mae IS NOT NULL AND (sc.v2_mae + sc.pb_mae) > 0
        AND sc.pb_mae <= sc.v2_mae * 1.15
        THEN round(LEAST(0.60, GREATEST(0.00, sc.v2_mae / (sc.v2_mae + sc.pb_mae)))::numeric, 2)
      ELSE 0.00
    END,
    updated_at = v_now
  FROM sc
  WHERE rs.country_code = sc.country_code AND rs.item_id = sc.item_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.recalibrate_prediction_models()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_oos int;
  v_prof int;
  v_sh int;
BEGIN
  v_oos := public.recalibrate_oos_stats();
  v_prof := public.recalibrate_demand_profile();
  v_sh := public.recalibrate_shadow_scores();
  INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms, ran_at)
  VALUES ('recalibrate', 'ok', v_oos, v_prof, v_sh, 0, now());
  RETURN jsonb_build_object(
    'oos_items_updated', v_oos,
    'global_profile_hours', v_prof,
    'shadow_items_updated', v_sh
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.recalibrate_oos_stats() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.recalibrate_demand_profile() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.recalibrate_shadow_scores() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.recalibrate_prediction_models() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalibrate_prediction_models() TO service_role;

-- 8. Update prune_stock_history defaults to 60d / 2.5M rows + shadow scores 30d cap
CREATE OR REPLACE FUNCTION public.prune_stock_history(p_raw_days integer DEFAULT 60, p_max_events integer DEFAULT 2500000, p_runs_days integer DEFAULT 3)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_deleted_events integer := 0;
  v_deleted_cap integer := 0;
  v_deleted_runs integer := 0;
  v_deleted_outcomes integer := 0;
  v_deleted_outcomes_cap integer := 0;
  v_deleted_shadow integer := 0;
  v_deleted_analytics integer := 0;
  v_batch integer := 0;
  v_total_events bigint := 0;
  v_total_outcomes bigint := 0;
  v_overflow bigint := 0;
BEGIN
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

  DELETE FROM public.poller_runs
  WHERE ran_at < now() - make_interval(days => GREATEST(p_runs_days, 1));
  GET DIAGNOSTICS v_deleted_runs = ROW_COUNT;

  DELETE FROM public.trip_outcomes
  WHERE recorded_at < now() - interval '30 days';
  GET DIAGNOSTICS v_deleted_outcomes = ROW_COUNT;

  SELECT count(*) INTO v_total_outcomes FROM public.trip_outcomes;
  IF v_total_outcomes > 50000 THEN
    DELETE FROM public.trip_outcomes
    WHERE id IN (
      SELECT id FROM public.trip_outcomes
      ORDER BY id ASC
      LIMIT (v_total_outcomes - 50000)::integer
    );
    GET DIAGNOSTICS v_deleted_outcomes_cap = ROW_COUNT;
  END IF;

  DELETE FROM public.prediction_shadow_scores
  WHERE recorded_at < now() - interval '30 days';
  GET DIAGNOSTICS v_deleted_shadow = ROW_COUNT;

  DELETE FROM public.analytics_daily_events
  WHERE day < CURRENT_DATE - 365;
  GET DIAGNOSTICS v_deleted_analytics = ROW_COUNT;

  IF (v_deleted_events + v_deleted_cap + v_deleted_runs + v_deleted_outcomes + v_deleted_outcomes_cap + v_deleted_shadow + v_deleted_analytics) > 0 THEN
    INSERT INTO public.poller_runs (job, status, fetched_count, changed_count, restock_count, duration_ms)
    VALUES ('prune', 'ok', v_deleted_events + v_deleted_cap + v_deleted_runs + v_deleted_outcomes + v_deleted_outcomes_cap + v_deleted_shadow + v_deleted_analytics, v_deleted_events + v_deleted_cap, 0, 0);
  END IF;

  RETURN jsonb_build_object(
    'deleted_events_age', v_deleted_events,
    'deleted_events_cap', v_deleted_cap,
    'deleted_poller_runs', v_deleted_runs,
    'deleted_trip_outcomes', v_deleted_outcomes + v_deleted_outcomes_cap,
    'deleted_shadow_scores', v_deleted_shadow,
    'deleted_analytics_days', v_deleted_analytics
  );
END;
$function$;

-- 9. Append v2 columns to v_travel_market (security_invoker = true, zero breaking changes)
CREATE OR REPLACE VIEW public.v_travel_market
  WITH (security_invoker = true) AS
SELECT
  c.code AS country_code,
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
  COALESCE(rs.avg_drain_per_min, 0::numeric)::numeric(12,4) AS avg_drain_per_min,
  COALESCE(rs.avg_restock_qty, 0) AS avg_restock_qty,
  rs.avg_restock_interval_min,
  rs.last_restock_at,
  rs.last_sellout_at,
  rs.predicted_next_restock_at,
  rs.predicted_sellout_at,
  COALESCE(rs.restock_samples, 0) AS restock_samples,
  COALESCE(rs.drain_samples, 0) AS drain_samples,
  COALESCE(rs.confidence, 0::numeric) AS confidence,
  rs.last_restock_qty,
  rs.restock_interval_stddev_min,
  rs.avg_stock_duration_min,
  rs.last_stock_duration_min,
  COALESCE(rs.cycle_samples, 0) AS cycle_samples,
  mp.trader_price,
  mp.trader_updated_at,
  mp.flightclub_price,
  mp.flightclub_updated_at,
  mp.city_shop_price,
  mp.city_shop_name,
  mp.city_shop_updated_at,
  mp.market_updated_at,
  mp.bazaar_updated_at,
  -- Appended Prediction Engine v2 columns
  rs.oos_cooldown_p20_min,
  rs.oos_cooldown_p50_min,
  rs.oos_cooldown_p80_min,
  rs.oos_cooldown_mad_min,
  COALESCE(rs.oos_samples, 0) AS oos_samples,
  rs.peak_p90_qty,
  COALESCE(rs.restock_qty_censored, false) AS restock_qty_censored,
  rs.model_mae_min,
  rs.interval_mae_min,
  rs.prombot_mae_min,
  COALESCE(rs.prombot_blend_weight, 0::numeric) AS prombot_blend_weight
FROM public.current_stocks cs
JOIN public.countries c ON c.code = cs.country_code
JOIN public.items i ON i.id = cs.item_id
LEFT JOIN public.market_prices mp ON mp.item_id = cs.item_id
LEFT JOIN public.stock_restock_stats rs ON rs.country_code = cs.country_code AND rs.item_id = cs.item_id;

GRANT SELECT ON public.v_travel_market TO anon, authenticated, service_role;

-- 10. Schedule hourly recalibration + update retention cron to 60d / 2.5M rows
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'prune-stock-history-hourly'),
  command := 'SELECT public.prune_stock_history(60, 2500000, 3);'
);

SELECT cron.unschedule('recalibrate-prediction-models-hourly')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'recalibrate-prediction-models-hourly');

SELECT cron.schedule(
  'recalibrate-prediction-models-hourly',
  '5 * * * *',
  'SELECT public.recalibrate_prediction_models();'
);
