"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { expoSchema, pavilionSchema } from "@/lib/validation/expo";

async function requireAdmin() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").single();
  if (profile?.role !== "admin") redirect("/login");
  return supabase;
}

export async function saveExpo(_prev: FormState, formData: FormData): Promise<FormState> {
  const supabase = await requireAdmin();
  const parsed = expoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const e = parsed.data;
  const row = {
    title: e.title,
    slug: e.slug,
    theme: e.theme,
    description: e.description,
    starts_at: e.startsAt,
    ends_at: e.endsAt,
    banner_key: e.bannerKey,
  };
  const id = String(formData.get("id") ?? "");
  const { data, error } = id
    ? await supabase.from("expos").update(row).eq("id", id).select("id").single()
    : await supabase.from("expos").insert(row).select("id").single();
  if (error)
    return { error: error.code === "23505" ? "That URL slug is taken" : "Could not save expo" };
  if (!id) redirect(`/admin/expos/${data.id}`);
  return { message: "Expo saved" };
}

export async function addPavilion(formData: FormData) {
  const supabase = await requireAdmin();
  const expoId = String(formData.get("expoId") ?? "");
  const parsed = pavilionSchema.safeParse(Object.fromEntries(formData));
  if (parsed.success && expoId) {
    await supabase.from("pavilions").insert({ expo_id: expoId, name: parsed.data.name });
  }
  redirect(`/admin/expos/${expoId}`);
}

export async function deletePavilion(formData: FormData) {
  const supabase = await requireAdmin();
  const expoId = String(formData.get("expoId") ?? "");
  await supabase
    .from("pavilions")
    .delete()
    .eq("id", String(formData.get("id") ?? ""));
  redirect(`/admin/expos/${expoId}`);
}

/** Approve (optionally into a pavilion), reject, or move an approved stall. */
export async function decideApplication(formData: FormData) {
  const supabase = await requireAdmin();
  const expoId = String(formData.get("expoId") ?? "");
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const pavilion = String(formData.get("pavilionId") ?? "") || null;
  if (decision === "approve") {
    await supabase
      .from("expo_stalls")
      .update({ status: "approved", pavilion_id: pavilion })
      .eq("id", id);
  } else if (decision === "reject") {
    await supabase.from("expo_stalls").update({ status: "rejected" }).eq("id", id);
  } else if (decision === "remove") {
    await supabase.from("expo_stalls").delete().eq("id", id);
  }
  redirect(`/admin/expos/${expoId}`);
}

/** Admin can place any published stall directly (already approved). */
export async function assignStallBySlug(formData: FormData) {
  const supabase = await requireAdmin();
  const expoId = String(formData.get("expoId") ?? "");
  const slug = String(formData.get("slug") ?? "")
    .trim()
    .toLowerCase();
  const pavilion = String(formData.get("pavilionId") ?? "") || null;
  const { data: stall } = await supabase
    .from("stalls")
    .select("id")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (stall) {
    const { data: row } = await supabase
      .from("expo_stalls")
      .upsert({ expo_id: expoId, stall_id: stall.id }, { onConflict: "expo_id,stall_id" })
      .select("id")
      .single();
    if (row)
      await supabase
        .from("expo_stalls")
        .update({ status: "approved", pavilion_id: pavilion })
        .eq("id", row.id);
  }
  redirect(`/admin/expos/${expoId}`);
}
