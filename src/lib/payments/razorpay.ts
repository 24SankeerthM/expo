import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Razorpay TEST MODE only. Live keys are refused so this codebase cannot move real money by accident. */
export function razorpayConfig(env: Record<string, string | undefined> = process.env) {
  const keyId = env.RAZORPAY_KEY_ID ?? "";
  const keySecret = env.RAZORPAY_KEY_SECRET ?? "";
  if (!keyId || !keySecret) return null;
  if (!keyId.startsWith("rzp_test_")) {
    throw new Error(
      "Only Razorpay TEST keys (rzp_test_...) are allowed. Live mode is not enabled in this app.",
    );
  }
  return { keyId, keySecret, webhookSecret: env.RAZORPAY_WEBHOOK_SECRET ?? "" };
}

const hmacHex = (secret: string, data: string) =>
  createHmac("sha256", secret).update(data).digest("hex");

function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Checkout callback: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string,
): boolean {
  if (!orderId || !paymentId || !signature || !secret) return false;
  return safeEqualHex(hmacHex(secret, `${orderId}|${paymentId}`), signature);
}

/** Webhook: HMAC_SHA256(raw body, webhook secret) in X-Razorpay-Signature. */
export function verifyWebhookSignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): boolean {
  if (!signature || !secret) return false;
  return safeEqualHex(hmacHex(secret, rawBody), signature);
}

/** Razorpay sends a unique x-razorpay-event-id; fall back to a hash of the body so retries still de-duplicate. */
export function webhookEventId(headerId: string | null, rawBody: string): string {
  return headerId?.trim() || "body_" + createHash("sha256").update(rawBody).digest("hex");
}

const API = "https://api.razorpay.com/v1";
const auth = (c: { keyId: string; keySecret: string }) =>
  "Basic " + Buffer.from(`${c.keyId}:${c.keySecret}`).toString("base64");

export async function createRazorpayOrder(
  c: NonNullable<ReturnType<typeof razorpayConfig>>,
  amountPaise: number,
  receipt: string,
) {
  const res = await fetch(`${API}/orders`, {
    method: "POST",
    headers: { Authorization: auth(c), "Content-Type": "application/json" },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt: receipt.slice(0, 40) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error("Razorpay order creation failed");
  return (await res.json()) as { id: string; amount: number; status: string };
}

export type RzpPayment = {
  id: string;
  order_id: string;
  amount: number;
  status: string;
  currency: string;
};

export async function fetchRazorpayPayment(
  c: NonNullable<ReturnType<typeof razorpayConfig>>,
  paymentId: string,
) {
  const res = await fetch(`${API}/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: auth(c) },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error("Could not read the payment from Razorpay");
  return (await res.json()) as RzpPayment;
}

export async function captureRazorpayPayment(
  c: NonNullable<ReturnType<typeof razorpayConfig>>,
  p: RzpPayment,
) {
  const res = await fetch(`${API}/payments/${encodeURIComponent(p.id)}/capture`, {
    method: "POST",
    headers: { Authorization: auth(c), "Content-Type": "application/json" },
    body: JSON.stringify({ amount: p.amount, currency: p.currency }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error("Could not capture the payment");
  return (await res.json()) as RzpPayment;
}
