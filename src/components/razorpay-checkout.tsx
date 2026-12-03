"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createCheckout } from "@/app/payments/actions";
import { Button } from "@/components/ui/button";

type RzpResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
type RzpCtor = new (o: Record<string, unknown>) => {
  open: () => void;
  on: (e: string, f: () => void) => void;
};

function loadScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export function RazorpayCheckout({ escrowId, label }: { escrowId: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function pay() {
    setBusy(true);
    setMsg(null);
    const c = await createCheckout(escrowId);
    if ("error" in c) {
      setMsg(c.error);
      return setBusy(false);
    }
    if (!(await loadScript())) {
      setMsg("Could not load Razorpay checkout");
      return setBusy(false);
    }
    const Razorpay = (window as unknown as { Razorpay: RzpCtor }).Razorpay;
    const rzp = new Razorpay({
      key: c.keyId,
      amount: c.amount,
      currency: "INR",
      order_id: c.rzpOrderId,
      name: "Video Expo (TEST MODE)",
      description: label,
      theme: { color: "#111827" },
      handler: async (r: RzpResponse) => {
        const res = await fetch("/api/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: escrowId, ...r }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          setMsg(
            body.error ?? "We could not confirm the payment yet. It may still arrive by webhook.",
          );
          return setBusy(false);
        }
        router.push("/buyer/escrow");
      },
      modal: { ondismiss: () => setBusy(false) },
    });
    rzp.on("payment.failed", () => {
      setMsg("Payment failed. You can try again.");
      setBusy(false);
    });
    rzp.open();
  }

  return (
    <div className="grid gap-2">
      <Button onClick={pay} disabled={busy}>
        {busy ? "Working…" : "Pay with Razorpay (test)"}
      </Button>
      {msg && <p className="text-sm text-red-700">{msg}</p>}
    </div>
  );
}
