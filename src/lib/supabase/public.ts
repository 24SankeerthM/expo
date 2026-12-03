import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/** Cookie-less anon client for public data (sitemap, metadata). Subject to the same RLS as any visitor. */
export function createPublicClient() {
  const { url, anonKey } = supabaseEnv();
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
