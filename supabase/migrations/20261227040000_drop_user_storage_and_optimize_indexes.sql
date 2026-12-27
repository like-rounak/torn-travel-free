-- Applied to saqrjdacdiaoebcapvuq as 10_drop_user_storage_and_optimize_indexes
-- Purpose:
--   1. Remove all user API key / preferences storage from Postgres (kept strictly in browser localStorage).
--   2. Drop 0-scan B-tree indexes on stock_events and swap recorded_at B-tree for compact BRIN index,
--      saving ~85 MB at 1.5M rows on Supabase Free Plan and speeding up minute-by-minute ingestion writes.
--   3. Update get_db_health() to remove private.app_users and report public.foreign_shop_prices.

DROP FUNCTION IF EXISTS public.upsert_app_user_with_key(bigint, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.get_user_session_data(uuid);
DROP FUNCTION IF EXISTS public.save_user_preferences(uuid, jsonb);
DROP FUNCTION IF EXISTS public.delete_user_account(uuid);

DROP TABLE IF EXISTS private.user_preferences;
DROP TABLE IF EXISTS private.user_api_keys;
DROP TABLE IF EXISTS private.app_users;
DROP SCHEMA IF EXISTS private;

DROP INDEX IF EXISTS public.stock_events_item_id_idx;
DROP INDEX IF EXISTS public.stock_events_lookup_idx;
DROP INDEX IF EXISTS public.stock_events_recorded_at_idx;
CREATE INDEX IF NOT EXISTS stock_events_recorded_at_brin_idx
  ON public.stock_events USING brin (recorded_at)
  WITH (pages_per_range = 64);

CREATE OR REPLACE FUNCTION public.get_db_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    WHERE n.nspname = 'public'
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
      'foreign_shop_prices', (SELECT count(*) FROM public.foreign_shop_prices),
      'current_stocks', (SELECT count(*) FROM public.current_stocks),
      'stock_events', (SELECT count(*) FROM public.stock_events),
      'stock_restock_stats', (SELECT count(*) FROM public.stock_restock_stats)
    )
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_db_health() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_db_health() TO service_role;
