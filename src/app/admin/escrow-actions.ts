"use server";

import { done, requireRole } from "@/lib/action-helpers";
import { notifyBuyerOf } from "@/lib/notify-buyer";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function reviewProof(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const approve = s(formData, "decision") === "approve";
  const { error } = await supabase.rpc("escrow_review_proof", {
    p_proof: s(formData, "proofId"),
    p_approve: approve,
    p_reason: s(formData, "reason").slice(0, 500),
  });
  if (!error && approve)
    await notifyBuyerOf("escrow", s(formData, "orderId"), {
      title: "Your order's dispatch was verified",
      link: "/buyer/escrow",
    });
  return done("/admin/escrow", error, approve ? "Dispatch verified" : "Proof rejected");
}

export async function resolveDispute(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const { error } = await supabase.rpc("escrow_resolve_dispute", {
    p_dispute: s(formData, "disputeId"),
    p_outcome: s(formData, "outcome"),
    p_note: s(formData, "note").slice(0, 1000),
  });
  if (!error)
    await notifyBuyerOf("escrow", s(formData, "orderId"), {
      title: "Your dispute was resolved",
      link: "/buyer/escrow",
    });
  return done("/admin/escrow", error, "Dispute resolved");
}
