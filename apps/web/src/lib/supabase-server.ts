import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedPublicClient: SupabaseClient | null = null;

/**
 * Read-only public Supabase client using the publishable key (safe, RLS-protected).
 * No server/admin key is required by the web app because user API keys & settings
 * live exclusively in browser localStorage.
 */
export function getSupabasePublicServer(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !publicKey) return null;
  if (!cachedPublicClient) {
    cachedPublicClient = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedPublicClient;
}
