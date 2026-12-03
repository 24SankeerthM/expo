import { handleWebhook } from "@/lib/payments/webhook";
import { razorpayConfig } from "@/lib/payments/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

/** Razorpay (test mode) webhook. Signature is checked on the raw body; events are de-duplicated by id. */
export async function POST(req: Request) {
  const admin = createAdminClient();
  let secret = "";
  try {
    secret = razorpayConfig()?.webhookSecret ?? "";
  } catch {
    return new Response("test keys only", { status: 500 });
  }
  if (!admin || !secret) return new Response("not configured", { status: 503 });
  const raw = await req.text();
  const r = await handleWebhook(
    raw,
    req.headers.get("x-razorpay-signature"),
    req.headers.get("x-razorpay-event-id"),
    secret,
    {
      async recordEvent(id, type, payload) {
        const { error } = await admin
          .from("webhook_events")
          .insert({ event_id: id, event_type: type, payload });
        if (error?.code === "23505") return false;
        if (error) throw error;
        return true;
      },
      async markFunded(rzpOrder, payment, amount) {
        const { data, error } = await admin.rpc("escrow_mark_funded", {
          p_rzp_order: rzpOrder,
          p_payment: payment,
          p_amount_paise: amount,
        });
        if (error) throw error;
        return String(data);
      },
      async finish(id, result) {
        await admin
          .from("webhook_events")
          .update({ processed_at: new Date().toISOString(), result })
          .eq("event_id", id);
      },
    },
  );
  return new Response(r.body, { status: r.status });
}
