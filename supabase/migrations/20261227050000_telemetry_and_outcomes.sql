-- Applied to saqrjdacdiaoebcapvuq as 11_telemetry_and_outcomes
-- Anonymous, PII-free analytics daily rollups & trip outcome accuracy tracking.
-- Zero usernames, zero player IDs, zero API keys, zero IP addresses; 15-min UTC bucketed timestamps.

CREATE TABLE IF NOT EXISTS public.analytics_daily_events (
  day date NOT NULL DEFAULT CURRENT_DATE,
  event_name text NOT NULL CHECK (char_length(event_name) BETWEEN 1 AND 48),
  variant text NOT NULL DEFAULT '' CHECK (char_length(variant) <= 32),
  hit_count integer NOT NULL DEFAULT 1 CHECK (hit_count >= 1),
  PRIMARY KEY (day, event_name, variant)
);

CREATE TABLE IF NOT EXISTS public.trip_outcomes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  country_code text NOT NULL CHECK (country_code IN ('mex','cay','can','haw','uni','arg','swi','jap','chi','uae','sou')),
  suggested_item_id integer NOT NULL CHECK (suggested_item_id > 0 AND suggested_item_id < 100000),
  actual_item_id integer CHECK (actual_item_id IS NULL OR (actual_item_id > 0 AND actual_item_id < 100000)),
  outcome text NOT NULL CHECK (outcome IN ('hit','miss_replaced','miss_empty','partial_split')),
  predicted_stock_bucket text NOT NULL CHECK (predicted_stock_bucket IN ('unknown','0','1-25','26-100','101-500','500+')),
  data_age_bucket text NOT NULL CHECK (data_age_bucket IN ('unknown','0-2m','3-5m','6-15m','16m+')),
  planner_mode text NOT NULL CHECK (planner_mode IN ('classic','beta')),
  travel_method text NOT NULL CHECK (travel_method IN ('standard','airstrip','private','business')),
  time_bucket timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS trip_outcomes_recorded_at_brin_idx
  ON public.trip_outcomes USING brin (recorded_at)
  WITH (pages_per_range = 64);

ALTER TABLE public.analytics_daily_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_outcomes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.analytics_daily_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.trip_outcomes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.analytics_daily_events TO service_role;
GRANT SELECT, INSERT, DELETE ON public.trip_outcomes TO service_role;

CREATE OR REPLACE VIEW public.v_prediction_accuracy
  WITH (security_invoker = true) AS
SELECT
  country_code,
  suggested_item_id,
  actual_item_id,
  outcome,
  planner_mode,
  count(*)::bigint AS sample_count,
  max(time_bucket) AS last_bucket_at
FROM public.trip_outcomes
WHERE recorded_at >= now() - interval '30 days'
GROUP BY country_code, suggested_item_id, actual_item_id, outcome, planner_mode;

REVOKE ALL ON public.v_prediction_accuracy FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.v_prediction_accuracy TO service_role;

-- See applied migration 11_telemetry_and_outcomes in Supabase for full RPC bodies
-- (increment_analytics_event, record_trip_outcome, extended prune_stock_history, updated get_db_health).
