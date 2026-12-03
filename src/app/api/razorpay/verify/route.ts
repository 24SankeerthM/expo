import { NextResponse } from "next/server";
import { z } from "zod";
import {
  captureRazorpayPayment,
  fetchRazorpayPayment,
  razorpayConfig,
  verifyPaymentSignature,
} from "@/lib/payments/razorpay";
import { rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const body = z.object({
  orderId: z.string().uuid(),
  razorpay_order_id: z.string().min(5).max(64),
  razorpay_payment_id: z.string().min(5).max(64),
  razorpay_signature: z.string().min(10).max(200),
});

/** Called by the checkout success handler. The signature AND Razorpay's own record decide, not the browser. */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`verify:${auth.user.id}`, 20, 60_000))
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const b = parsed.data;

  const cfg = razorpayConfig();
  const admin = createAdminClient();
  if (!cfg || !admin)
    return NextResponse.json({ error: "Payments are not configured" }, { status: 503 });

  const { data: order } = await supabase
    .from("escrow_orders")
    .select("id, razorpay_order_id, amount_paise, status")
    .eq("id", b.orderId)
    .maybeSingle();
  if (!order || order.razorpay_order_id !== b.razorpay_order_id)
    return NextResponse.json({ error: "Order mismatch" }, { status: 400 });
  if (order.status !== "created") return NextResponse.json({ status: order.status });

  if (
    !verifyPaymentSignature(
      b.razorpay_order_id,
      b.razorpay_payment_id,
      b.razorpay_signature,
      cfg.keySecret,
    )
  )
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });

  try {
    let pay = await fetchRazorpayPayment(cfg, b.razorpay_payment_id);
    if (pay.order_id !== b.razorpay_order_id)
      return NextResponse.json({ error: "Payment is for another order" }, { status: 400 });
    if (pay.status === "authorized") pay = await captureRazorpayPayment(cfg, pay);
    if (pay.status !== "captured")
      return NextResponse.json({ error: "Payment not completed" }, { status: 402 });
    const { data, error } = await admin.rpc("escrow_mark_funded", {
      p_rzp_order: pay.order_id,
      p_payment: pay.id,
      p_amount_paise: pay.amount,
    });
    if (error) return NextResponse.json({ error: "Could not record the payment" }, { status: 409 });
    return NextResponse.json({ status: String(data) });
  } catch {
    return NextResponse.json({ error: "Payment check failed" }, { status: 502 });
  }
}
