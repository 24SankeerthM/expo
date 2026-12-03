import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { Ledger, balanced, feeFor, fundTxn, refundTxn, releaseTxns, sum, toPaise } from "./ledger";
import {
  razorpayConfig,
  verifyPaymentSignature,
  verifyWebhookSignature,
  webhookEventId,
} from "./razorpay";
import { EDGES, TERMINAL, canMove, isLegal, nextFor, type EscrowStatus } from "./states";
import { handleWebhook, type WebhookDeps } from "./webhook";

describe("escrow state machine", () => {
  it("only a payment can fund an order", () => {
    expect(canMove("created", "funded", "system")).toBe(true);
    for (const by of ["buyer", "exhibitor", "admin"] as const)
      expect(canMove("created", "funded", by)).toBe(false);
  });
  it("walks the happy path in order", () => {
    const path: [EscrowStatus, EscrowStatus, "buyer" | "exhibitor" | "admin" | "system"][] = [
      ["created", "funded", "system"],
      ["funded", "in_production", "exhibitor"],
      ["in_production", "dispatch_proof_submitted", "exhibitor"],
      ["dispatch_proof_submitted", "dispatch_verified", "admin"],
      ["dispatch_verified", "delivered", "buyer"],
      ["delivered", "released", "buyer"],
    ];
    for (const [a, b, who] of path) expect(canMove(a, b, who)).toBe(true);
  });
  it("cannot skip steps or release early", () => {
    expect(isLegal("funded", "released")).toBe(false);
    expect(isLegal("dispatch_proof_submitted", "delivered")).toBe(false);
    expect(isLegal("dispatch_verified", "released")).toBe(false);
    expect(isLegal("created", "released")).toBe(false);
  });
  it("only an admin verifies proof or resolves a dispute", () => {
    expect(canMove("dispatch_proof_submitted", "dispatch_verified", "exhibitor")).toBe(false);
    expect(canMove("dispatch_proof_submitted", "dispatch_verified", "buyer")).toBe(false);
    expect(canMove("disputed", "released", "buyer")).toBe(false);
    expect(canMove("disputed", "refunded", "exhibitor")).toBe(false);
    expect(nextFor("disputed", "admin").sort()).toEqual(["refunded", "released"]);
  });
  it("the buyer can dispute while money is held, but not after settlement", () => {
    for (const s of [
      "funded",
      "in_production",
      "dispatch_proof_submitted",
      "dispatch_verified",
      "delivered",
    ] as const)
      expect(canMove(s, "disputed", "buyer")).toBe(true);
    for (const s of ["released", "refunded", "cancelled", "created"] as const)
      expect(isLegal(s, "disputed")).toBe(false);
  });
  it("terminal states have no way out", () => {
    for (const t of TERMINAL) expect(EDGES.filter((e) => e.from === t)).toEqual([]);
  });
  it("an exhibitor cannot refund or release themselves", () => {
    for (const to of ["released", "refunded"] as const)
      for (const from of ["funded", "delivered", "disputed"] as const)
        expect(canMove(from, to, "exhibitor")).toBe(false);
  });
});

describe("ledger", () => {
  const amount = toPaise(1234.56);
  it("every transaction type sums to zero", () => {
    for (const bps of [0, 150, 333]) {
      for (const t of [
        fundTxn("o1", amount),
        refundTxn("o1", amount),
        ...releaseTxns("o1", amount, bps),
      ])
        expect(balanced(t.lines)).toBe(true);
    }
  });
  it("funding then release leaves escrow empty and the global sum at zero", () => {
    const l = new Ledger();
    l.post(fundTxn("o1", amount));
    expect(l.balance("escrow_held")).toBe(amount);
    for (const t of releaseTxns("o1", amount, 250)) l.post(t);
    expect(l.balance("escrow_held")).toBe(0);
    expect(l.balance("exhibitor_payable")).toBe(0);
    expect(l.balance("platform_fee")).toBe(feeFor(amount, 250));
    expect(l.balance("external_out")).toBe(amount - feeFor(amount, 250));
    expect(l.total()).toBe(0);
  });
  it("funding then refund returns everything", () => {
    const l = new Ledger();
    l.post(fundTxn("o2", 50_000));
    l.post(refundTxn("o2", 50_000));
    expect(l.balance("escrow_held")).toBe(0);
    expect(l.balance("external_out")).toBe(50_000);
    expect(l.total()).toBe(0);
  });
  it("posting the same key twice changes nothing (idempotent)", () => {
    const l = new Ledger();
    expect(l.post(fundTxn("o3", 10_000))).toBe(true);
    expect(l.post(fundTxn("o3", 10_000))).toBe(false);
    expect(l.balance("escrow_held")).toBe(10_000);
  });
  it("refuses an unbalanced transaction", () => {
    expect(() =>
      new Ledger().post({ key: "x", kind: "fund", lines: [{ account: "escrow_held", amount: 5 }] }),
    ).toThrow(/Unbalanced/);
  });
  it("randomised orders always net to zero", () => {
    const l = new Ledger();
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 200; i++) {
      const a = 100 + Math.floor(rnd() * 5_000_000);
      l.post(fundTxn(`r${i}`, a));
      if (rnd() < 0.5) releaseTxns(`r${i}`, a, Math.floor(rnd() * 500)).forEach((t) => l.post(t));
      else if (rnd() < 0.5) l.post(refundTxn(`r${i}`, a));
    }
    expect(l.total()).toBe(0);
    expect(sum(l.entries)).toBe(0);
  });
  it("converts rupees to paise without float drift", () => {
    expect(toPaise(19.99)).toBe(1999);
    expect(toPaise(0.1 + 0.2)).toBe(30);
  });
});

describe("razorpay signatures", () => {
  const secret = "test_secret";
  const sign = (d: string, s = secret) => createHmac("sha256", s).update(d).digest("hex");
  it("verifies the checkout callback signature", () => {
    expect(verifyPaymentSignature("order_1", "pay_1", sign("order_1|pay_1"), secret)).toBe(true);
    expect(verifyPaymentSignature("order_1", "pay_2", sign("order_1|pay_1"), secret)).toBe(false);
    expect(verifyPaymentSignature("order_1", "pay_1", "", secret)).toBe(false);
    expect(verifyPaymentSignature("order_1", "pay_1", sign("order_1|pay_1", "other"), secret)).toBe(
      false,
    );
  });
  it("verifies webhook signatures over the exact raw body", () => {
    const body = '{"event":"payment.captured"}';
    expect(verifyWebhookSignature(body, sign(body), secret)).toBe(true);
    expect(verifyWebhookSignature(body + " ", sign(body), secret)).toBe(false);
    expect(verifyWebhookSignature(body, null, secret)).toBe(false);
    expect(verifyWebhookSignature(body, sign(body), "")).toBe(false);
  });
  it("uses the header id for idempotency, with a body-hash fallback", () => {
    expect(webhookEventId("evt_1", "x")).toBe("evt_1");
    expect(webhookEventId(null, "abc")).toBe(webhookEventId(null, "abc"));
    expect(webhookEventId(null, "abc")).not.toBe(webhookEventId(null, "abd"));
  });
  it("refuses live keys", () => {
    expect(() =>
      razorpayConfig({ RAZORPAY_KEY_ID: "rzp_live_abc", RAZORPAY_KEY_SECRET: "s" }),
    ).toThrow(/TEST keys/);
    expect(
      razorpayConfig({ RAZORPAY_KEY_ID: "rzp_test_abc", RAZORPAY_KEY_SECRET: "s" })?.keyId,
    ).toBe("rzp_test_abc");
    expect(razorpayConfig({})).toBeNull();
  });
});

describe("webhook idempotency", () => {
  const secret = "whsec";
  const body = JSON.stringify({
    event: "payment.captured",
    payload: {
      payment: { entity: { id: "pay_9", order_id: "order_9", amount: 12_345, status: "captured" } },
    },
  });
  const sig = createHmac("sha256", secret).update(body).digest("hex");
  function deps() {
    const seen = new Set<string>();
    const d: WebhookDeps = {
      recordEvent: vi.fn(async (id: string) => (seen.has(id) ? false : (seen.add(id), true))),
      markFunded: vi.fn(async () => "funded"),
      finish: vi.fn(async () => {}),
    };
    return d;
  }
  it("rejects a bad signature before touching anything", async () => {
    const d = deps();
    const r = await handleWebhook(body, "nope", "evt_1", secret, d);
    expect(r.status).toBe(401);
    expect(d.recordEvent).not.toHaveBeenCalled();
    expect(d.markFunded).not.toHaveBeenCalled();
  });
  it("funds once, however many times Razorpay delivers the event", async () => {
    const d = deps();
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await handleWebhook(body, sig, "evt_1", secret, d));
    expect(results[0]).toEqual({ status: 200, body: "funded" });
    expect(results.slice(1).every((r) => r.body === "duplicate")).toBe(true);
    expect(d.markFunded).toHaveBeenCalledTimes(1);
    expect(d.markFunded).toHaveBeenCalledWith("order_9", "pay_9", 12_345);
  });
  it("asks Razorpay to retry when processing fails", async () => {
    const d = deps();
    (d.markFunded as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("db down"));
    const r = await handleWebhook(body, sig, "evt_2", secret, d);
    expect(r.status).toBe(500);
    expect(d.finish).toHaveBeenCalledWith("evt_2", expect.stringContaining("error"));
  });
  it("acknowledges events it does not act on", async () => {
    const d = deps();
    const b2 = JSON.stringify({ event: "payment.failed", payload: {} });
    const r = await handleWebhook(
      b2,
      createHmac("sha256", secret).update(b2).digest("hex"),
      "evt_3",
      secret,
      d,
    );
    expect(r).toEqual({ status: 200, body: "ignored" });
    expect(d.markFunded).not.toHaveBeenCalled();
  });
  it("rejects malformed json that is correctly signed", async () => {
    const d = deps();
    const bad = "{not json";
    const r = await handleWebhook(
      bad,
      createHmac("sha256", secret).update(bad).digest("hex"),
      "evt_4",
      secret,
      d,
    );
    expect(r.status).toBe(400);
  });
});
