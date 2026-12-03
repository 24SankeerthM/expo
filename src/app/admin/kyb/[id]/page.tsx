import { notFound, redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { publicUrl } from "@/lib/storage/public-url";
import { createClient } from "@/lib/supabase/server";
import {
  reviewDocument,
  runGpsCheck,
  setBusinessType,
  setTierCap,
  siteReview,
} from "../../kyb-actions";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").single();
  if (me?.role !== "admin") redirect("/login");
  const { data: c } = await supabase.from("companies").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [{ data: docs }, { data: gps }, { data: audit }, { data: checks }] = await Promise.all([
    supabase
      .from("kyb_documents")
      .select("*")
      .eq("company_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("gps_checks")
      .select("*")
      .eq("company_id", id)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("kyb_audit_log")
      .select("*")
      .eq("company_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("kyb_checks")
      .select("*")
      .eq("company_id", id)
      .order("created_at", { ascending: false })
      .limit(3),
  ]);
  const note = (
    <input
      name="reason"
      placeholder="Reason / note"
      maxLength={500}
      className={inputCls + " max-w-xs"}
    />
  );
  return (
    <div className="mt-4 grid gap-8 text-sm">
      <section>
        <h2 className="text-lg font-medium">{c.legal_name as string}</h2>
        <p>
          Tier <strong>{c.kyb_tier as number}</strong> · status {c.kyb_status as string} · type{" "}
          {c.business_type as string} · cap {c.tier_cap as number}
        </p>
        <p className="text-muted-foreground">
          GSTIN {(c.gstin as string) ?? "none"} · registered name “{c.gst_registered_name as string}
          ” · IEC {(c.iec as string) ?? "none"} · GSTIN check{" "}
          {c.gstin_check_passed ? "passed" : "not passed"} · claims{" "}
          {c.is_manufacturer ? "manufacturer" : "trader"}
        </p>
        {(checks ?? []).map((k) => (
          <p key={k.id as string} className="text-muted-foreground text-xs">
            Check {formatIst(k.created_at as string)}: {JSON.stringify(k.detail)}
          </p>
        ))}
      </section>

      <section>
        <h3 className="font-medium">Documents</h3>
        <div className="mt-2 grid gap-2">
          {(docs ?? []).length === 0 && <p className="text-muted-foreground">None uploaded.</p>}
          {(docs ?? []).map((d) => (
            <article key={d.id as string} className="rounded-md border p-3">
              <div className="flex items-center justify-between">
                <a
                  className="underline"
                  href={publicUrl(d.storage_key as string)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {(d.kind as string).replaceAll("_", " ")} (open)
                </a>
                <span className={statusCls}>{d.status as string}</span>
              </div>
              {d.reject_reason && (
                <p className="text-xs text-red-700">Rejected: {d.reject_reason as string}</p>
              )}
              {d.status === "pending" && (
                <form action={reviewDocument} className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="companyId" value={id} />
                  <input type="hidden" name="docId" value={d.id as string} />
                  {note}
                  <Button size="sm" name="decision" value="approve">
                    Approve
                  </Button>
                  <Button size="sm" variant="outline" name="decision" value="reject">
                    Reject (reason required)
                  </Button>
                </form>
              )}
            </article>
          ))}
        </div>
      </section>

      <section>
        <h3 className="font-medium">Manufacturer or Trader</h3>
        <form action={setBusinessType} className="mt-2 flex flex-wrap items-end gap-2">
          <input type="hidden" name="companyId" value={id} />
          <select
            name="type"
            defaultValue={c.business_type as string}
            className={inputCls + " !w-auto"}
          >
            <option value="unverified">Unverified</option>
            <option value="manufacturer">Manufacturer (needs approved factory licence)</option>
            <option value="trader">Trader</option>
          </select>
          {note}
          <Button size="sm">Save</Button>
        </form>
      </section>

      <section>
        <h3 className="font-medium">Factory GPS match</h3>
        <form action={runGpsCheck} className="mt-2">
          <input type="hidden" name="companyId" value={id} />
          <Button size="sm" variant="outline">
            Run GPS check (geocodes the address)
          </Button>
        </form>
        <ul className="mt-2 grid gap-1">
          {(gps ?? []).map((g) => (
            <li key={g.id as string} className={g.flagged ? "text-red-700" : ""}>
              {formatIst(g.created_at as string)}: <strong>{g.result as string}</strong>
              {g.distance_m !== null && ` · ${g.distance_m} m (radius ${g.radius_m} m)`} ·{" "}
              {g.geocoder as string} · “{g.address_used as string}”
            </li>
          ))}
        </ul>
        <form action={siteReview} className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="companyId" value={id} />
          <input
            name="note"
            placeholder="Site review note (required if not a match)"
            maxLength={500}
            className={inputCls + " max-w-sm"}
          />
          <Button size="sm" name="decision" value="approve">
            Approve site review (Tier 3)
          </Button>
          <Button size="sm" variant="outline" name="decision" value="revoke">
            Withdraw
          </Button>
        </form>
      </section>

      <section>
        <h3 className="font-medium">Limit tier (suspension)</h3>
        <form action={setTierCap} className="mt-2 flex flex-wrap items-end gap-2">
          <input type="hidden" name="companyId" value={id} />
          <select name="cap" defaultValue={String(c.tier_cap)} className={inputCls + " !w-auto"}>
            {[0, 1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n === 3 ? "No limit" : `Max tier ${n}`}
              </option>
            ))}
          </select>
          {note}
          <Button size="sm" variant="outline">
            Apply
          </Button>
        </form>
      </section>

      <section>
        <h3 className="font-medium">Audit log</h3>
        <ul className="mt-2 divide-y rounded-md border">
          {(audit ?? []).map((a) => (
            <li key={a.id as number} className="p-2">
              <strong>{a.action as string}</strong>{" "}
              <span className="text-muted-foreground text-xs">
                {formatIst(a.created_at as string)} IST · by{" "}
                {a.actor_id ? (a.actor_id as string).slice(0, 8) : "system"}
              </span>
              <code className="block text-xs">{JSON.stringify(a.detail)}</code>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <PageFrame title="Company verification">
      <Content params={params} />
    </PageFrame>
  );
}
