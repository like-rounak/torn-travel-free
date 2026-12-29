-- Drop legacy unused 7-argument AES key vault RPC left behind when the earlier
-- migration attempted to drop a 6-argument signature.
DROP FUNCTION IF EXISTS public.upsert_app_user_with_key(bigint, text, text, text, text, text, text);
