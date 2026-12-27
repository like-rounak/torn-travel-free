-- Applied cleanly to saqrjdacdiaoebcapvuq as:
--   06_drop_tracked_targets
--   07a_cycle_stats_columns_and_backfill
--   07b_ingest_stock_snapshot_v2
--   07c_view_and_30d_retention
--
-- Summary:
-- 1. Dropped private.tracked_targets and the 5 unused tracker RPCs; removed tracked_targets from get_db_health().
-- 2. Added lifetime sawtooth prediction columns to public.stock_restock_stats:
--      avg_stock_duration_min, last_stock_duration_min, last_restock_qty,
--      interval_sample_count, interval_mean_min, interval_m2_min,
--      restock_interval_stddev_min, cycle_samples.
-- 3. Backfilled cycle metrics from public.stock_events (using lag/lead without FILTER on window functions).
-- 4. Upgraded public.ingest_stock_snapshot() with Welford online interval mean/variance,
--    full-cycle drain blending, stricter restock spike filtering, and future-only next_restock_at.
-- 5. Appended new cycle columns to public.v_travel_market (security_invoker = true, avg_drain_per_min::numeric(12,4)).
-- 6. Expanded raw retention defaults & hourly pg_cron job to:
--      SELECT public.prune_stock_history(30, 1500000, 3);
--    Measured rate: ~33.7 events/min (~48.5K/day, ~1.46M/30d at ~168 B/row incl. indexes ≈ ~255-265 MB total).

DROP FUNCTION IF EXISTS public.delete_tracked_target(bigint, uuid);
DROP FUNCTION IF EXISTS public.list_all_targets_for_polling();
DROP FUNCTION IF EXISTS public.list_tracked_targets(uuid);
DROP FUNCTION IF EXISTS public.update_tracked_target_state(bigint, uuid, text, text, text, text, text, boolean, timestamptz, timestamptz, boolean);
DROP FUNCTION IF EXISTS public.upsert_tracked_target(uuid, bigint, text, text, boolean);
DROP TABLE IF EXISTS private.tracked_targets;

ALTER TABLE public.stock_restock_stats
  ADD COLUMN IF NOT EXISTS avg_stock_duration_min integer,
  ADD COLUMN IF NOT EXISTS last_stock_duration_min integer,
  ADD COLUMN IF NOT EXISTS last_restock_qty integer,
  ADD COLUMN IF NOT EXISTS interval_sample_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS interval_mean_min numeric(10,2),
  ADD COLUMN IF NOT EXISTS interval_m2_min numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS restock_interval_stddev_min integer,
  ADD COLUMN IF NOT EXISTS cycle_samples integer NOT NULL DEFAULT 0;

SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'prune-stock-history-hourly'),
  command := 'SELECT public.prune_stock_history(30, 1500000, 3);'
);
