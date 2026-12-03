/** Shown on every page while payments run in Razorpay TEST mode (the only mode this build supports). */
export function TestModeBanner() {
  if (process.env.NEXT_PUBLIC_PAYMENTS_MODE === "live") return null;
  return (
    <div role="note" className="bg-amber-100 px-4 py-1 text-center text-xs text-amber-900">
      Test mode: no real money moves. Payments, escrow and payouts on this site are simulated.
    </div>
  );
}
