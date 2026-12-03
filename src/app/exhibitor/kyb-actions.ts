"use server";

import { done, requireRole } from "@/lib/action-helpers";
import { docSchema, kybIdentifiersSchema } from "@/lib/kyb/schemas";
import { keyBelongsTo } from "@/lib/storage/rules";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

async function company(
  supabase: Awaited<ReturnType<typeof requireRole>>["supabase"],
  userId: string,
) {
  const { data } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", userId)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

export async function saveIdentifiersAndCheck(formData: FormData) {
  const { supabase, userId } = await requireRole("exhibitor");
  const p = kybIdentifiersSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/exhibitor/kyb", p.error.issues[0].message);
  const id = await company(supabase, userId);
  if (!id) return done("/exhibitor/kyb", "Create your company profile first");
  const { error } = await supabase
    .from("companies")
    .update({ gstin: p.data.gstin, gst_registered_name: p.data.gstName, iec: p.data.iec })
    .eq("id", id);
  if (error) return done("/exhibitor/kyb", error);
  // The check runs in the database from the stored values; the browser cannot supply the result.
  const { data, error: e2 } = await supabase.rpc("kyb_run_gstin_check", { p_company: id });
  if (e2) return done("/exhibitor/kyb", e2);
  const r = (data as { passed: boolean; checksum_ok: boolean; name_match: boolean }[])[0];
  return done(
    "/exhibitor/kyb",
    r.passed
      ? null
      : r.checksum_ok
        ? "GSTIN is valid but the registered name does not match your company's legal name"
        : "GSTIN failed the check",
    "GSTIN verified. You are now Tier 1.",
  );
}

export async function addDocument(formData: FormData) {
  const { supabase, userId } = await requireRole("exhibitor");
  const p = docSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/exhibitor/kyb", p.error.issues[0].message);
  if (!keyBelongsTo(userId, p.data.key)) return done("/exhibitor/kyb", "Invalid file");
  const id = await company(supabase, userId);
  if (!id) return done("/exhibitor/kyb", "Create your company profile first");
  const { error } = await supabase
    .from("kyb_documents")
    .insert({ company_id: id, kind: p.data.kind, storage_key: p.data.key });
  return done("/exhibitor/kyb", error, "Document submitted for review");
}

export async function deleteDocument(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const { error } = await supabase
    .from("kyb_documents")
    .delete()
    .eq("id", s(formData, "docId"))
    .eq("status", "pending");
  return done("/exhibitor/kyb", error, "Removed");
}
