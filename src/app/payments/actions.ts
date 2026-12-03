"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { done, requireRole } from "@/lib/action-helpers";
import { keyBelongsTo } from "@/lib/storage/rules";
import { createRazorpayOrder, razorpayConfig } from "@/lib/payments/razorpay";
import { companyOwnerId, notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function startSamplePayment(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const { data, error } = await supabase.rpc("escrow_create_for_sample", {
    p_sample: s(formData, "sampleId"),
  });
  if (error) return done("/buyer/orders", error);
  return redirect(`/buyer/pay/${data as string}`);
}

export async function startAdvance(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const pct = Math.round(Number(s(formData, "percent")));
  const { data, error } = await supabase.rpc("escrow_create_advance", {
    p_quote: s(formData, "quoteId"),
    p_percent: pct,
  });
  if (error) return done("/buyer/rfqs", error);
  return redirect(`/buyer/pay/${data as string}`);
}

/** Creates (or reuses) the Razorpay TEST order for an escrow order and returns what the checkout needs. */
export async function createCheckout(
  escrowId: string,
): Promise<{ keyId: string; rzpOrderId: string; amount: number } | { error: string }> {
  const { supabase } = await requireRole("buyer");
  const { data: o } = await supabase
    .from("escrow_orders")
    .select("id, amount_paise, status, razorpay_order_id")
    .eq("id", escrowId)
    .maybeSingle();
  if (!o || o.status !== "created") return { error: "This order cannot take a payment" };
  let cfg;
  try {
    cfg = razorpayConfig();
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Payments misconfigured" };
  }
  const admin = createAdminClient();
  if (!cfg || !admin) return { error: "Razorpay test keys are not configured" };
  try {
    let rzpOrderId = o.razorpay_order_id as string | null;
    if (!rzpOrderId) {
      const created = await createRazorpayOrder(
        cfg,
        Number(o.amount_paise),
        `esc_${String(o.id).slice(0, 8)}`,
      );
      rzpOrderId = created.id;
      const { error } = await admin.rpc("escrow_attach_razorpay", {
        p_order: o.id,
        p_rzp_order: rzpOrderId,
      });
      if (error) return { error: "Could not prepare the payment" };
    }
    return { keyId: cfg.keyId, rzpOrderId, amount: Number(o.amount_paise) };
  } catch {
    return { error: "Razorpay is not reachable right now" };
  }
}

/** Development only, and only while no Razorpay keys exist: fakes a TEST payment through the same funding function. */
export async function simulatePayment(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const id = s(formData, "escrowId");
  const back = `/buyer/pay/${id}`;
  if (process.env.NODE_ENV === "production" || process.env.RAZORPAY_KEY_ID)
    return done(back, "Simulation is disabled");
  const admin = createAdminClient();
  if (!admin) return done(back, "SUPABASE_SERVICE_ROLE_KEY is needed");
  const { data: o } = await supabase
    .from("escrow_orders")
    .select("id, amount_paise, status")
    .eq("id", id)
    .maybeSingle();
  if (!o || o.status !== "created") return done(back, "This order cannot take a payment");
  const rzp = "order_SIM" + randomBytes(6).toString("hex");
  const a = await admin.rpc("escrow_attach_razorpay", { p_order: o.id, p_rzp_order: rzp });
  if (a.error) return done(back, "Could not prepare the simulation");
  const { error } = await admin.rpc("escrow_mark_funded", {
    p_rzp_order: rzp,
    p_payment: "pay_SIM" + randomBytes(6).toString("hex"),
    p_amount_paise: Number(o.amount_paise),
  });
  if (!error) await afterFunded(id);
  return done("/buyer/escrow", error, "Simulated test payment recorded (no real money)");
}

export async function afterFunded(escrowId: string) {
  const admin = createAdminClient();
  if (!admin) return;
  const { data: o } = await admin
    .from("escrow_orders")
    .select("company_id")
    .eq("id", escrowId)
    .maybeSingle();
  const owner = o ? await companyOwnerId(o.company_id as string) : null;
  if (owner)
    await notify(owner, {
      kind: "escrow",
      title: "An order was funded and is held in escrow",
      link: "/exhibitor/escrow",
      email: true,
    });
}

export async function cancelEscrow(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const { error } = await supabase.rpc("escrow_cancel", { p_order: s(formData, "orderId") });
  return done("/buyer/escrow", error, "Order cancelled");
}

export async function confirmDelivery(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const id = s(formData, "orderId");
  const { error } = await supabase.rpc("escrow_confirm_delivery", { p_order: id });
  if (!error)
    await notifyBuyerSide(
      id,
      "Delivery confirmed by the buyer. Funds release after the hold period.",
    );
  return done("/buyer/escrow", error, "Delivery confirmed");
}

export async function releaseFunds(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const id = s(formData, "orderId");
  const { error } = await supabase.rpc("escrow_release", { p_order: id });
  if (!error)
    await notifyBuyerSide(id, "Funds were released to you (simulated payout, test mode).");
  return done("/buyer/escrow", error, "Funds released (simulated payout)");
}

async function notifyBuyerSide(orderId: string, title: string) {
  const admin = createAdminClient();
  if (!admin) return;
  const { data: o } = await admin
    .from("escrow_orders")
    .select("company_id")
    .eq("id", orderId)
    .maybeSingle();
  const owner = o ? await companyOwnerId(o.company_id as string) : null;
  if (owner) await notify(owner, { kind: "escrow", title, link: "/exhibitor/escrow", email: true });
}

export async function openDispute(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const { data, error } = await supabase.rpc("escrow_open_dispute", {
    p_order: s(formData, "orderId"),
    p_reason: s(formData, "reason"),
  });
  if (error) return done("/buyer/escrow", error);
  await notifyBuyerSide(s(formData, "orderId"), "The buyer opened a dispute on an order");
  return redirect(`/disputes/${data as string}`);
}

export async function addEvidence(formData: FormData) {
  const supabase = (await import("@/lib/supabase/server")).createClient;
  const client = await supabase();
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) redirect("/login");
  const id = s(formData, "disputeId");
  const key = s(formData, "key");
  if (!keyBelongsTo(auth.user.id, key)) return done(`/disputes/${id}`, "Invalid file");
  const { error } = await client.rpc("escrow_add_evidence", {
    p_dispute: id,
    p_key: key,
    p_note: s(formData, "note").slice(0, 1000),
  });
  return done(`/disputes/${id}`, error, "Evidence added");
}
