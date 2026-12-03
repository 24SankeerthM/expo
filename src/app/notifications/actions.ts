"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function markAllRead() {
  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  redirect("/notifications");
}

export async function openNotification(formData: FormData) {
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const { data } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .select("link")
    .maybeSingle();
  const link = data?.link as string | null | undefined;
  redirect(link && link.startsWith("/") && !link.startsWith("//") ? link : "/notifications");
}
