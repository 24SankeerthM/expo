import { redirect } from "next/navigation";
import { deleteDocument, saveIdentifiersAndCheck } from "@/app/exhibitor/kyb-actions";
import { KybDocForm } from "@/components/kyb-doc-form";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { TIER_LABEL, type KybTier } from "@/lib/kyb/tiers";
import { createClient } from "@/lib/supabase/server";

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: c } = await supabase
    .from("companies")
    .select(
      "id, legal_name, gstin, gst_registered_name, iec, kyb_tier, tier_cap, business_type, gstin_check_passed",
    )
    .eq("owner_id", auth.user.id)
    .maybeSingle();
  if (!c) return <p className="mt-4">Create your company profile first.</p>;
  const { data: docs } = await supabase
    .from("kyb_documents")
    .select("id, kind, status, reject_reason, created_at")
    .eq("company_id", c.id)
    .order("created_at", { ascending: false });
  const tier = c.kyb_tier as KybTier;
  const steps: [string, string][] = [
    ["Tier 0", "Email verified"],
    ["Tier 1", "GSTIN checksum valid and name matches"],
    ["Tier 2", "IEC, GST/incorporation documents approved by an admin"],
    ["Tier 3", "Factory GPS check and admin site review"],
  ];
  return (
    <div className="mt-4 grid gap-8">
      <section>
        <p className="text-lg">
          You are{" "}
          <strong>
            Tier {tier}: {TIER_LABEL[tier]}
          </strong>
        </p>
        {c.tier_cap < 3 && (
          <p className="mt-1 rounded bg-amber-100 p-2 text-sm">
            An admin has limited your tier to {c.tier_cap}. Contact support.
          </p>
        )}
        <ol className="mt-2 grid gap-1 text-sm">
          {steps.map(([t, d], i) => (
            <li key={t} className={i <= tier ? "font-medium" : "text-muted-foreground"}>
              {i <= tier ? "✓" : "○"} {t}: {d}
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground mt-2 text-xs">
          Manufacturer or Trader badge: <strong>{c.business_type}</strong> (set by an admin after
          reviewing your documents).
        </p>
      </section>
      <section>
        <h2 className="font-medium">GSTIN and IEC</h2>
        <form action={saveIdentifiersAndCheck} className="mt-2 grid max-w-md gap-2">
          <label className="grid gap-1 text-sm">
            GSTIN
            <input name="gstin" defaultValue={c.gstin ?? ""} required className={inputCls} />
          </label>
          <label className="grid gap-1 text-sm">
            Name registered on the GST certificate
            <input
              name="gstName"
              defaultValue={c.gst_registered_name || c.legal_name}
              required
              className={inputCls}
            />
          </label>
          <label className="grid gap-1 text-sm">
            IEC (for export-ready)
            <input name="iec" defaultValue={c.iec ?? ""} className={inputCls} />
          </label>
          <Button size="sm" className="w-fit">
            Save and verify
          </Button>
          <p className="text-muted-foreground text-xs">Changing these resets your verification.</p>
        </form>
      </section>
      <section>
        <h2 className="font-medium">Documents</h2>
        <ul className="mt-2 divide-y rounded-md border text-sm">
          {(docs ?? []).length === 0 && (
            <li className="text-muted-foreground p-3">No documents yet.</li>
          )}
          {(docs ?? []).map((d) => (
            <li key={d.id as string} className="flex items-center justify-between gap-3 p-3">
              <span>
                {(d.kind as string).replaceAll("_", " ")}
                {d.reject_reason && (
                  <span className="block text-xs text-red-700">
                    Rejected: {d.reject_reason as string}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-3">
                <span className={statusCls}>{d.status as string}</span>
                {d.status === "pending" && (
                  <form action={deleteDocument}>
                    <input type="hidden" name="docId" value={d.id as string} />
                    <button className="underline">Remove</button>
                  </form>
                )}
              </span>
            </li>
          ))}
        </ul>
        <KybDocForm />
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="Verification (KYB)">
      <Content />
    </PageFrame>
  );
}
