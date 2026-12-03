import type { Metadata } from "next";

export const metadata: Metadata = { title: "Refund and Escrow Policy | Video Expo" };

export default function Page() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p
        role="note"
        className="mb-6 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
      >
        DRAFT: this text has not been reviewed by a lawyer and must be before launch.
      </p>
      <h1 className="text-2xl font-semibold">Refund and Escrow Policy</h1>
      <div className="mt-4 text-sm leading-6 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-medium [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <p>
          <strong>Test mode:</strong> payments on this site are simulated. No real money is
          collected, held or paid out.
        </p>
        <h2>How escrow is intended to work</h2>
        <p>
          For sample and advance orders the buyer pays into escrow. The exhibitor records
          production, then uploads a pre-dispatch video and tracking details. An admin verifies the
          dispatch proof. After delivery is confirmed (or automatically after a set number of days),
          funds are released to the exhibitor.
        </p>
        <h2>Refunds and disputes</h2>
        <p>
          If the exhibitor does not submit proof within the deadline, the order is refunded
          automatically. A buyer may open a dispute before release; both sides can add evidence and
          an admin decides whether to release or refund. [Counsel to define timelines, partial
          refunds, chargebacks and fees.]
        </p>
        <h2>Before real money is used</h2>
        <p>
          Live payments require a licensed payment aggregator or bank escrow/nodal arrangement,
          merchant and seller KYC, and tax handling (TDS, GST invoicing). Until those are in place
          this page describes the intended design, not a live service.
        </p>
      </div>
    </main>
  );
}
