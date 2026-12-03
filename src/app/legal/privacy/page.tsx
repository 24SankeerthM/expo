import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy Policy | Video Expo" };

export default function Page() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p
        role="note"
        className="mb-6 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
      >
        DRAFT: this text has not been reviewed by a lawyer and must be before launch.
      </p>
      <h1 className="text-2xl font-semibold">Privacy Policy</h1>
      <div className="mt-4 text-sm leading-6 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-medium [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <p>
          This policy describes how Video Expo handles personal data under India&apos;s Digital
          Personal Data Protection Act, 2023 (DPDP Act). We act as the data fiduciary.
        </p>
        <h2>What we collect</h2>
        <p>
          Account details (name, email, role), business details you provide, messages, RFQs and
          orders, uploaded videos and documents, and aggregate usage events. Usage analytics carry a
          random per-session id and are not linked to your account or IP address; we honour Do Not
          Track and Global Privacy Control.
        </p>
        <h2>Why and on what basis</h2>
        <p>
          To provide the service you request, to verify businesses, to prevent abuse and to meet
          legal duties. Where we rely on consent (for example sharing your identity with an
          exhibitor), we ask for it at that moment and record it.
        </p>
        <h2>Your rights</h2>
        <ul>
          <li>
            <strong>Access and export:</strong> request a copy of your data from the Grievance
            Officer. [A self-service export is planned.]
          </li>
          <li>
            <strong>Correction and erasure:</strong> edit your profile, or ask us to delete your
            account; some records (payments, tax, disputes) must be retained for the period the law
            requires.
          </li>
          <li>
            <strong>Withdraw consent:</strong> buyers can withdraw an exhibitor&apos;s access at any
            time on the Privacy page of their dashboard.
          </li>
          <li>
            <strong>Nominate a person</strong> to exercise rights on your behalf, and complain to
            the Data Protection Board after using our grievance process.
          </li>
        </ul>
        <h2>Sharing and processors</h2>
        <p>
          Infrastructure and service providers (database, file storage, email, video calls, payment
          gateway) process data for us. [Counsel to list processors, cross-border transfers and
          retention periods.]
        </p>
        <h2>Children</h2>
        <p>The service is for businesses; it is not directed at children.</p>
      </div>
    </main>
  );
}
