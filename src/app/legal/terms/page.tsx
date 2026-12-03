import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of Use | Video Expo" };

export default function Page() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p
        role="note"
        className="mb-6 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
      >
        DRAFT: this text has not been reviewed by a lawyer and must be before launch.
      </p>
      <h1 className="text-2xl font-semibold">Terms of Use</h1>
      <div className="mt-4 text-sm leading-6 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-medium [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <p>
          These terms govern use of Video Expo, a video-first B2B expo and deal platform connecting
          buyers and exhibitors (suppliers and manufacturers).
        </p>
        <h2>Accounts and roles</h2>
        <p>
          You may register as a buyer or an exhibitor. Exhibitors must give accurate business
          details (GSTIN, IEC, factory address). Platform badges reflect checks we performed and are
          not a guarantee of quality or performance.
        </p>
        <h2>Conduct</h2>
        <p>
          No spam, misleading listings, harassment or circumvention of the platform&apos;s safety
          controls. Accounts and content may be removed after a report or review.
        </p>
        <h2>Buyer identity</h2>
        <p>
          Buyers appear to exhibitors under an alias until the buyer starts a chat, accepts a quote,
          books a visit, pays for a sample or approves a card exchange. That action is the
          buyer&apos;s consent to share the relevant details with that exhibitor.
        </p>
        <h2>Deals between users</h2>
        <p>
          Quotes, samples and orders are agreements between buyer and exhibitor. Video Expo is not a
          party to them, except for the escrow workflow described in the Refund and Escrow policy.
        </p>
        <h2>Fees</h2>
        <p>
          The platform is free at launch. Paid plans may be introduced later with advance notice.
        </p>
        <h2>Liability and governing law</h2>
        <p>
          [To be completed by counsel: limitation of liability, indemnity, governing law,
          jurisdiction and dispute resolution.]
        </p>
      </div>
    </main>
  );
}
