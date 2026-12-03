"use server";

import { redirect } from "next/navigation";
import { PRESENCE_TTL_MS } from "@/lib/presence";
import { createClient } from "@/lib/supabase/server";

async function ctx() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").single();
  if (profile?.role !== "exhibitor") redirect("/login");
  const { data: company } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", data.user.id)
    .maybeSingle();
  const { data: stall } = company
    ? await supabase.from("stalls").select("id").eq("company_id", company.id).maybeSingle()
    : { data: null };
  return { supabase, stallId: (stall?.id as string | undefined) ?? null };
}

export async function applyToExpo(formData: FormData) {
  const { supabase, stallId } = await ctx();
  const expoId = String(formData.get("expoId") ?? "");
  if (stallId && expoId)
    await supabase.from("expo_stalls").insert({ expo_id: expoId, stall_id: stallId });
  redirect("/exhibitor/expos");
}

export async function withdrawApplication(formData: FormData) {
  const { supabase } = await ctx();
  await supabase
    .from("expo_stalls")
    .delete()
    .eq("id", String(formData.get("id") ?? ""));
  redirect("/exhibitor/expos");
}

export type LiveResult = { live: boolean; error?: string };

export async function setLiveNow(live: boolean): Promise<LiveResult> {
  const { supabase, stallId } = await ctx();
  if (!stallId) return { live: false, error: "Create and publish your stall first" };
  const { error } = await supabase
    .from("stall_presence")
    .upsert(
      { stall_id: stallId, is_live_now: live, last_seen: new Date().toISOString() },
      { onConflict: "stall_id" },
    );
  if (error)
    return {
      live: false,
      error: error.message.includes("Publish")
        ? "Publish your stall before going live"
        : "Could not update",
    };
  return { live };
}

/** Called every minute while the toggle is on. If we missed the window, stay off. */
export async function heartbeat(): Promise<LiveResult> {
  const { supabase, stallId } = await ctx();
  if (!stallId) return { live: false };
  const { data } = await supabase
    .from("stall_presence")
    .select("is_live_now, last_seen")
    .eq("stall_id", stallId)
    .maybeSingle();
  if (!data?.is_live_now) return { live: false };
  const stale = Date.now() - new Date(data.last_seen as string).getTime() > PRESENCE_TTL_MS;
  const { error } = await supabase
    .from("stall_presence")
    .update(stale ? { is_live_now: false } : { last_seen: new Date().toISOString() })
    .eq("stall_id", stallId);
  return { live: !stale && !error };
}
