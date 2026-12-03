import { createClient } from "@/lib/supabase/server";
import type { Flags } from "@/lib/billing/entitlements";

/** Reads feature_flags (public read policy). Call inside a Suspense boundary. */
export async function getFlags(): Promise<Flags> {
  const supabase = await createClient();
  const { data } = await supabase.from("feature_flags").select("key, enabled");
  return Object.fromEntries((data ?? []).map((r) => [r.key as string, r.enabled as boolean]));
}
