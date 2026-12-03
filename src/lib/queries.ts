import type { SupabaseClient } from "@supabase/supabase-js";
import { PRESENCE_TTL_MS } from "@/lib/presence";

export type StallCardData = {
  stallId: string;
  slug: string;
  name: string;
  tagline: string;
  city: string;
};

/** Public card info for stalls (works with server or browser clients; RLS applies). */
export async function fetchStallCards(
  supabase: SupabaseClient,
  stallIds: string[],
): Promise<StallCardData[]> {
  if (!stallIds.length) return [];
  const { data: stalls } = await supabase
    .from("stalls")
    .select("id, slug, tagline, company_id")
    .in("id", stallIds);
  const companyIds = [...new Set((stalls ?? []).map((s) => s.company_id as string))];
  const { data: cos } = companyIds.length
    ? await supabase
        .from("public_company_profiles")
        .select("id, legal_name, city")
        .in("id", companyIds)
    : { data: [] };
  const byId = new Map((cos ?? []).map((c) => [c.id as string, c]));
  return (stalls ?? []).map((s) => {
    const c = byId.get(s.company_id as string);
    return {
      stallId: s.id as string,
      slug: s.slug as string,
      name: (c?.legal_name as string) ?? (s.slug as string),
      tagline: (s.tagline as string) ?? "",
      city: (c?.city as string) ?? "",
    };
  });
}

export async function fetchLiveStalls(supabase: SupabaseClient) {
  const since = new Date(Date.now() - PRESENCE_TTL_MS).toISOString();
  const { data } = await supabase
    .from("stall_presence")
    .select("stall_id, last_seen")
    .eq("is_live_now", true)
    .gt("last_seen", since);
  const rows = data ?? [];
  const cards = await fetchStallCards(
    supabase,
    rows.map((r) => r.stall_id as string),
  );
  const seen = new Map(rows.map((r) => [r.stall_id as string, r.last_seen as string]));
  return cards.map((card) => ({ card, lastSeen: seen.get(card.stallId)! }));
}

/** id -> legal name via the safe public view (base `companies` is owner-only). */
export async function companyNameMap(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  ids: string[],
): Promise<Record<string, string>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return {};
  const { data } = await supabase
    .from("public_company_profiles")
    .select("id, legal_name")
    .in("id", uniq);
  return Object.fromEntries((data ?? []).map((c) => [c.id as string, c.legal_name as string]));
}
