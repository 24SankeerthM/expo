"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canTransition, type VideoStatus } from "@/lib/video/rules";

export async function moderateVideo(formData: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").single();
  if (profile?.role !== "admin") redirect("/login");

  const id = String(formData.get("id") ?? "");
  const decision = formData.get("decision");
  const reason = String(formData.get("reason") ?? "")
    .trim()
    .slice(0, 500);
  const to: VideoStatus | null =
    decision === "approve" ? "approved" : decision === "reject" ? "rejected" : null;
  if (!id || !to) redirect("/admin/moderation");
  if (to === "rejected" && !reason) redirect("/admin/moderation?error=reason");

  const { data: video } = await supabase
    .from("stall_videos")
    .select("status")
    .eq("id", id)
    .maybeSingle();
  if (video && canTransition(video.status as VideoStatus, to)) {
    await supabase
      .from("stall_videos")
      .update({ status: to, reject_reason: to === "rejected" ? reason : null })
      .eq("id", id);
  }
  redirect("/admin/moderation");
}
