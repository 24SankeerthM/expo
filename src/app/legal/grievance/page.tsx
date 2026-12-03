import type { Metadata } from "next";

export const metadata: Metadata = { title: "Grievance Officer | Video Expo" };

export default function Page() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p
        role="note"
        className="mb-6 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
      >
        DRAFT: this text has not been reviewed by a lawyer and must be before launch.
      </p>
      <h1 className="text-2xl font-semibold">Grievance Officer</h1>
      <div className="mt-4 text-sm leading-6 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-medium [&_p]:mt-2 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <p>
          If you have a complaint about your data, content or a transaction, contact our Grievance
          Officer. We acknowledge complaints within 72 hours and aim to resolve them within 30 days.
        </p>
        <p>
          <strong>Name:</strong> [to be appointed]
          <br />
          <strong>Email:</strong> [grievance email to be set]
          <br />
          <strong>Address:</strong> [registered office address]
        </p>
        <p>
          You can also report a conversation from inside the product; reports are reviewed by an
          admin.
        </p>
      </div>
    </main>
  );
}
