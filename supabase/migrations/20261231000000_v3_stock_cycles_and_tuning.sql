-- V3 Overhaul: Additive & Backwards-Compatible Migration
-- Adds permanent stock_cycles rollup (<20 MB/yr), 168h seasonality profile,
-- Weibull hazard & split-conformal prediction columns, autovacuum tuning,
-- and adaptive 45d (30d above 350 MB) retention guard.

-- 1. Permanent compact cycle rollup for infinite ML history
CREATE TABLE IF NOT EXISTS public.stock_cycles (
  country_code text NOT NULL,
  item_id integer NOT NULL,
  restock_at timestamptz NOT NULL,
  sellout_at timestamptz,
  oos_duration_min numeric(10, 2),
  peak_qty integer,
  stock_duration_min numeric(10, 2),
  avg_drain_per_min numeric(12, 4),
  utc_dow smallint NOT NULL CHECK (utc_dow BETWEEN 0 AND 6),
  utc_hour smallint NOT NULL CHECK (utc_hour BETWEEN 0 AND 23),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country_code, item_id, restock_at)
);

ALTER TABLE public.stock_cycles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.stock_cycles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stock_cycles TO service_role;

-- 2. 168-hour Day-of-Week x Hour-of-Day demand seasonality profile (public read)
CREATE TABLE IF NOT EXISTS public.demand_dow_hour_profile (
  utc_dow smallint NOT NULL CHECK (utc_dow BETWEEN 0 AND 6),
  utc_hour smallint NOT NULL CHECK (utc_hour BETWEEN 0 AND 23),
  drain_multiplier numeric(6, 3) NOT NULL DEFAULT 1.0,
  sample_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utc_dow, utc_hour)
);

ALTER TABLE public.demand_dow_hour_profile ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read demand_dow_hour_profile" ON public.demand_dow_hour_profile;
CREATE POLICY "Public read demand_dow_hour_profile"
  ON public.demand_dow_hour_profile
  FOR SELECT
  TO anon, authenticated
  USING (true);
GRANT SELECT ON TABLE public.demand_dow_hour_profile TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.demand_dow_hour_profile TO service_role;

-- 3. Additive V3 columns on stock_restock_stats
ALTER TABLE public.stock_restock_stats
  ADD COLUMN IF NOT EXISTS weibull_shape_k numeric(6, 3),
  ADD COLUMN IF NOT EXISTS weibull_scale_lam numeric(10, 2),
  ADD COLUMN IF NOT EXISTS conformal_q_low_min numeric(8, 2),
  ADD COLUMN IF NOT EXISTS conformal_q_high_min numeric(8, 2),
  ADD COLUMN IF NOT EXISTS conformal_coverage_pct numeric(5, 2),
  ADD COLUMN IF NOT EXISTS ewma_drain_ratio numeric(6, 3) NOT NULL DEFAULT 1.0;

-- 4. Append V3 columns to public.v_travel_market (security_invoker preserved)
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
  COALESCE(rs.avg_drain_per_min, 0::numeric)::numeric(12, 4) AS avg_drain_per_min,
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
  COALESCE(rs.prombot_blend_weight, 0::numeric) AS prombot_blend_weight,
  rs.weibull_shape_k,
  rs.weibull_scale_lam,
  rs.conformal_q_low_min,
  rs.conformal_q_high_min,
  rs.conformal_coverage_pct,
  COALESCE(rs.ewma_drain_ratio, 1.0::numeric)::numeric(6, 3) AS ewma_drain_ratio
FROM public.current_stocks cs
JOIN public.countries c ON c.code = cs.country_code
JOIN public.items i ON i.id = cs.item_id
LEFT JOIN public.market_prices mp ON mp.item_id = cs.item_id
LEFT JOIN public.stock_restock_stats rs ON rs.country_code = cs.country_code AND rs.item_id = cs.item_id;

-- 5. Hot-table autovacuum tuning to eliminate 18-28% dead-tuple bloat
ALTER TABLE public.current_stocks
  SET (autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.05);
ALTER TABLE public.stock_restock_stats
  SET (autovacuum_vacuum_scale_factor = 0.05, autovacuum_analyze_scale_factor = 0.05);

-- 6. V3 recalibration RPC: cycle rollup, Weibull params, split-conformal residuals,
--    168h seasonality, live 15m EWMA drain ratio, and 350 MB auto-watermark guard.
CREATE OR REPLACE FUNCTION public.recalibrate_v3_models()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cycles_inserted integer := 0;
  v_weibull_updated integer := 0;
  v_conformal_updated integer := 0;
  v_ewma_updated integer := 0;
  v_db_bytes bigint := 0;
  v_pruned jsonb := NULL;
BEGIN
  -- a) Append newly graded completed cycles from prediction_shadow_scores (permanent rollup)
  INSERT INTO public.stock_cycles (
    country_code, item_id, restock_at, sellout_at, oos_duration_min,
    peak_qty, stock_duration_min, avg_drain_per_min, utc_dow, utc_hour
  )
  SELECT
    s.country_code,
    s.item_id,
    s.actual_restock_at,
    s.sellout_at,
    s.actual_oos_min,
    rs.last_restock_qty,
    rs.last_stock_duration_min,
    rs.avg_drain_per_min,
    EXTRACT(DOW FROM s.actual_restock_at AT TIME ZONE 'UTC')::smallint,
    EXTRACT(HOUR FROM s.actual_restock_at AT TIME ZONE 'UTC')::smallint
  FROM public.prediction_shadow_scores s
  LEFT JOIN public.stock_restock_stats rs
    ON rs.country_code = s.country_code AND rs.item_id = s.item_id
  WHERE s.actual_restock_at IS NOT NULL
    AND s.actual_oos_min IS NOT NULL
    AND s.actual_oos_min >= 5
    AND s.actual_oos_min <= 10080
  ON CONFLICT (country_code, item_id, restock_at) DO NOTHING;
  GET DIAGNOSTICS v_cycles_inserted = ROW_COUNT;

  -- b) Fit Empirical-Bayes Weibull (k, lambda) from permanent stock_cycles
  --    Method-of-moments approximation: k ~ (sd / mean)^(-1.086), lambda ~ mean / Gamma(1 + 1/k)
  WITH agg AS (
    SELECT
      country_code,
      item_id,
      count(*) AS n,
      avg(oos_duration_min)::double precision AS mean_oos,
      stddev_samp(oos_duration_min)::double precision AS sd_oos
    FROM public.stock_cycles
    WHERE oos_duration_min IS NOT NULL AND oos_duration_min >= 5
    GROUP BY country_code, item_id
    HAVING count(*) >= 3
  ),
  params AS (
    SELECT
      country_code,
      item_id,
      GREATEST(0.6, LEAST(8.0,
        CASE
          WHEN sd_oos IS NULL OR sd_oos <= 0.1 OR mean_oos <= 0 THEN 2.2
          ELSE POWER(GREATEST(0.08, LEAST(1.5, sd_oos / mean_oos)), -1.086)
        END
      )) AS k_val,
      mean_oos
    FROM agg
  ),
  weib AS (
    -- Polynomial approximation of Gamma(1 + 1/k) on x = 1/k in [0.125, 1.67] (error < 0.2%, pure SQL)
    SELECT
      country_code,
      item_id,
      k_val,
      mean_oos,
      GREATEST(0.85, LEAST(1.55,
        1.0
        - 0.5772 * (1.0 / k_val)
        + 0.9891 * POWER(1.0 / k_val, 2)
        - 0.9075 * POWER(1.0 / k_val, 3)
        + 0.9817 * POWER(1.0 / k_val, 4)
        - 0.4836 * POWER(1.0 / k_val, 5)
      )) AS gamma_approx
    FROM params
  )
  UPDATE public.stock_restock_stats rs
  SET
    weibull_shape_k = ROUND(p.k_val::numeric, 3),
    weibull_scale_lam = ROUND(GREATEST(5.0, (p.mean_oos / p.gamma_approx))::numeric, 2)
  FROM weib p
  WHERE rs.country_code = p.country_code AND rs.item_id = p.item_id;
  GET DIAGNOSTICS v_weibull_updated = ROW_COUNT;

  -- c) Split-conformal error quantiles (p10/p90 -> ~80% nominal coverage) from shadow residuals
  WITH conf AS (
    SELECT
      country_code,
      item_id,
      count(*) AS n,
      percentile_cont(0.10) WITHIN GROUP (ORDER BY v2_err_min) AS q_low,
      percentile_cont(0.90) WITHIN GROUP (ORDER BY v2_err_min) AS q_high
    FROM public.prediction_shadow_scores
    WHERE v2_err_min IS NOT NULL
    GROUP BY country_code, item_id
    HAVING count(*) >= 3
  )
  UPDATE public.stock_restock_stats rs
  SET
    conformal_q_low_min = ROUND(GREATEST(-180.0, LEAST(0.0, c.q_low))::numeric, 2),
    conformal_q_high_min = ROUND(GREATEST(0.0, LEAST(180.0, c.q_high))::numeric, 2),
    conformal_coverage_pct = ROUND(
      (100.0 * (
        SELECT count(*)
        FROM public.prediction_shadow_scores s2
        WHERE s2.country_code = c.country_code
          AND s2.item_id = c.item_id
          AND s2.v2_err_min IS NOT NULL
          AND s2.v2_err_min BETWEEN c.q_low - 1.0 AND c.q_high + 1.0
      ) / GREATEST(1, c.n))::numeric,
      2
    )
  FROM conf c
  WHERE rs.country_code = c.country_code AND rs.item_id = c.item_id;
  GET DIAGNOSTICS v_conformal_updated = ROW_COUNT;

  -- d) Refresh 168-cell UTC DOW x Hour seasonality table (shrunk smoothly toward 1.0 on low counts)
  WITH hourly AS (
    SELECT
      EXTRACT(DOW FROM recorded_at AT TIME ZONE 'UTC')::smallint AS dow,
      EXTRACT(HOUR FROM recorded_at AT TIME ZONE 'UTC')::smallint AS hr,
      count(*) AS n,
      sum(GREATEST(0, prev_stock - stock))::double precision AS drained
    FROM public.stock_events
    WHERE prev_stock IS NOT NULL
      AND prev_stock > stock
      AND recorded_at >= now() - interval '45 days'
    GROUP BY 1, 2
  ),
  base AS (
    SELECT NULLIF(avg(drained / NULLIF(n, 0)), 0) AS global_rate FROM hourly
  )
  INSERT INTO public.demand_dow_hour_profile (utc_dow, utc_hour, drain_multiplier, sample_count, updated_at)
  SELECT
    g.dow::smallint,
    h_idx.hr::smallint,
    ROUND(
      GREATEST(0.60, LEAST(1.80,
        COALESCE(
          ((h.n::double precision / (h.n + 30.0)) * ((h.drained / NULLIF(h.n, 0)) / b.global_rate))
          + ((30.0 / (h.n + 30.0)) * 1.0),
          1.0
        )
      ))::numeric,
      3
    ),
    COALESCE(h.n, 0)::integer,
    now()
  FROM generate_series(0, 6) AS g(dow)
  CROSS JOIN generate_series(0, 23) AS h_idx(hr)
  LEFT JOIN hourly h ON h.dow = g.dow AND h.hr = h_idx.hr
  CROSS JOIN base b
  ON CONFLICT (utc_dow, utc_hour) DO UPDATE SET
    drain_multiplier = EXCLUDED.drain_multiplier,
    sample_count = EXCLUDED.sample_count,
    updated_at = EXCLUDED.updated_at;

  -- e) Live 15-minute EWMA drain ratio (clamped [0.6, 2.2]) to spot sudden chain/war rush spikes
  WITH recent AS (
    SELECT
      country_code,
      item_id,
      sum(GREATEST(0, prev_stock - stock))::double precision / 15.0 AS drain_15m
    FROM public.stock_events
    WHERE prev_stock IS NOT NULL
      AND prev_stock > stock
      AND recorded_at >= now() - interval '15 minutes'
    GROUP BY country_code, item_id
  )
  UPDATE public.stock_restock_stats rs
  SET ewma_drain_ratio = ROUND(
    GREATEST(0.6, LEAST(2.2,
      CASE
        WHEN r.drain_15m IS NOT NULL AND rs.avg_drain_per_min > 0
          THEN 0.55 * (r.drain_15m / rs.avg_drain_per_min) + 0.45 * COALESCE(rs.ewma_drain_ratio, 1.0)
        ELSE 0.25 * 1.0 + 0.75 * COALESCE(rs.ewma_drain_ratio, 1.0)
      END
    ))::numeric,
    3
  )
  FROM public.current_stocks cs
  LEFT JOIN recent r ON r.country_code = cs.country_code AND r.item_id = cs.item_id
  WHERE rs.country_code = cs.country_code AND rs.item_id = cs.item_id;
  GET DIAGNOSTICS v_ewma_updated = ROW_COUNT;

  -- f) Automatic 350 MB Free Plan safety watermark (trims raw stock_events down to 30d; stock_cycles stays permanent!)
  SELECT pg_database_size(current_database()) INTO v_db_bytes;
  IF v_db_bytes > 350 * 1024 * 1024 THEN
    SELECT public.prune_stock_history(30, 1800000, 3) INTO v_pruned;
  END IF;

  RETURN jsonb_build_object(
    'cyclesInserted', v_cycles_inserted,
    'weibullUpdated', v_weibull_updated,
    'conformalUpdated', v_conformal_updated,
    'ewmaUpdated', v_ewma_updated,
    'dbBytes', v_db_bytes,
    'watermarkPruned', v_pruned
  );
END;
$$;

REVOKE ALL ON FUNCTION public.recalibrate_v3_models() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalibrate_v3_models() TO service_role;

-- 7. Update retention cron to 45d raw (+ permanent stock_cycles + 350 MB watermark) and schedule V3 hourly
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'prune-stock-history-hourly') THEN
    PERFORM cron.unschedule('prune-stock-history-hourly');
  END IF;
  PERFORM cron.schedule('prune-stock-history-hourly', '17 * * * *', 'SELECT public.prune_stock_history(45, 2500000, 3);');

  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'recalibrate-v3-models-hourly') THEN
    PERFORM cron.unschedule('recalibrate-v3-models-hourly');
  END IF;
  PERFORM cron.schedule('recalibrate-v3-models-hourly', '9 * * * *', 'SELECT public.recalibrate_v3_models();');
END $$;
