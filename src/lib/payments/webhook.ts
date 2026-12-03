import { verifyWebhookSignature, webhookEventId } from "./razorpay";

export type WebhookDeps = {
  /** Inserts the event id; returns false if it was already stored (duplicate delivery). */
  recordEvent(id: string, type: string, payload: unknown): Promise<boolean>;
  markFunded(rzpOrderId: string, paymentId: string, amountPaise: number): Promise<string>;
  finish(id: string, result: string): Promise<void>;
};

export type WebhookResult = { status: number; body: string };

type RzpEvent = {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; amount?: number; status?: string } };
  };
};

/** Pure handler: signature first, then de-duplicate by event id, then act. Safe to call repeatedly. */
export async function handleWebhook(
  rawBody: string,
  signature: string | null,
  eventIdHeader: string | null,
  secret: string,
  deps: WebhookDeps,
): Promise<WebhookResult> {
  if (!verifyWebhookSignature(rawBody, signature, secret))
    return { status: 401, body: "bad signature" };
  let ev: RzpEvent;
  try {
    ev = JSON.parse(rawBody) as RzpEvent;
  } catch {
    return { status: 400, body: "bad json" };
  }
  const id = webhookEventId(eventIdHeader, rawBody);
  const isNew = await deps.recordEvent(id, ev.event ?? "unknown", ev);
  if (!isNew) return { status: 200, body: "duplicate" };

  const pay = ev.payload?.payment?.entity;
  if (
    (ev.event === "payment.captured" || ev.event === "order.paid") &&
    pay?.id &&
    pay.order_id &&
    typeof pay.amount === "number"
  ) {
    try {
      const r = await deps.markFunded(pay.order_id, pay.id, pay.amount);
      await deps.finish(id, r);
      return { status: 200, body: r };
    } catch (e) {
      await deps.finish(id, "error: " + (e instanceof Error ? e.message : "unknown").slice(0, 200));
      // 500 makes Razorpay retry; the event id row is already stored with the error for the admin.
      return { status: 500, body: "processing failed" };
    }
  }
  await deps.finish(id, "ignored");
  return { status: 200, body: "ignored" };
}
