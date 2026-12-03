"use server";

import { done, requireRole } from "@/lib/action-helpers";

export async function resolveReport(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const { error } = await supabase.rpc("resolve_report", {
    p_report: String(formData.get("reportId") ?? ""),
    p_status: String(formData.get("status") ?? ""),
    p_note: String(formData.get("note") ?? "").slice(0, 500),
  });
  return done("/admin/reports", error, "Report updated");
}
