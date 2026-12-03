"use server";

import { done, requireRole } from "@/lib/action-helpers";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function setFlag(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const { error } = await supabase.rpc("admin_set_flag", {
    p_key: s(formData, "key"),
    p_enabled: s(formData, "enabled") === "true",
  });
  return done("/admin/flags", error, "Flag updated");
}

export async function setPlan(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const { error } = await supabase.rpc("admin_set_plan", {
    p_company: s(formData, "companyId"),
    p_plan: s(formData, "plan"),
  });
  return done("/admin/companies", error, "Plan set (no payment is taken)");
}

export async function createPlacement(formData: FormData) {
  const { supabase, userId } = await requireRole("admin");
  const kind = s(formData, "kind");
  const starts = new Date(s(formData, "startsAt"));
  const ends = new Date(s(formData, "endsAt"));
  if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime()) || ends <= starts)
    return done("/admin/sponsored", "End must be after start");
  const { error } = await supabase.from("sponsored_placements").insert({
    kind,
    title: s(formData, "title").trim(),
    link_url: s(formData, "link") || null,
    pavilion_id: s(formData, "pavilionId") || null,
    video_id: s(formData, "videoId") || null,
    starts_at: starts.toISOString(),
    ends_at: ends.toISOString(),
    created_by: userId,
  });
  return done("/admin/sponsored", error, "Placement created");
}

export async function togglePlacement(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const { error } = await supabase
    .from("sponsored_placements")
    .update({ enabled: s(formData, "enabled") === "true" })
    .eq("id", s(formData, "id"));
  return done("/admin/sponsored", error, "Placement updated");
}
