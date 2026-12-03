"use server";

import { done, requireRole } from "@/lib/action-helpers";
import { notifyBuyerOf } from "@/lib/notify-buyer";
import { keyBelongsTo } from "@/lib/storage/rules";
import { z } from "zod";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function startProduction(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const { error } = await supabase.rpc("escrow_start_production", {
    p_order: s(formData, "orderId"),
  });
  return done("/exhibitor/escrow", error, "Marked in production");
}

const proofSchema = z.object({
  orderId: z.string().uuid(),
  key: z
    .string()
    .regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(mp4|webm)$/i, "Upload the pre-dispatch video first"),
  courier: z.string().trim().min(2, "Enter the courier").max(100),
  tracking: z.string().trim().min(3, "Enter the tracking number").max(100),
  dispatchedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the dispatch date"),
  notes: z.string().trim().max(1000).default(""),
});

export async function submitProof(formData: FormData) {
  const { supabase, userId } = await requireRole("exhibitor");
  const p = proofSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/exhibitor/escrow", p.error.issues[0].message);
  if (!keyBelongsTo(userId, p.data.key)) return done("/exhibitor/escrow", "Invalid file");
  const { error } = await supabase.rpc("escrow_submit_proof", {
    p_order: p.data.orderId,
    p_video_key: p.data.key,
    p_courier: p.data.courier,
    p_tracking: p.data.tracking,
    p_dispatched_on: p.data.dispatchedOn,
    p_notes: p.data.notes,
  });
  if (!error)
    await notifyBuyerOf("escrow", p.data.orderId, {
      title: "Dispatch proof submitted for your order",
      link: "/buyer/escrow",
    });
  return done("/exhibitor/escrow", error, "Proof submitted. An admin will verify it.");
}
