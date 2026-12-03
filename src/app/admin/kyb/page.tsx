import Link from "next/link";
import { redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { saveGpsRadius } from "../kyb-actions";

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").single();
  if (me?.role !== "admin") redirect("/login");
  const [{ data: companies }, { data: pending }, { data: gps }, { data: radius }] =
    await Promise.all([
      supabase
        .from("companies")
        .select("id, legal_name, kyb_tier, kyb_status, business_type, tier_cap")
        .order("updated_at", { ascending: false })
        .limit(200),
      supabase.from("kyb_documents").select("company_id").eq("status", "pending"),
      supabase
        .from("gps_checks")
        .select("company_id, flagged, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      supabase.from("app_settings").select("value").eq("key", "kyb_gps_radius_m").maybeSingle(),
    ]);
  const pend = new Map<string, number>();
  for (const p of pending ?? [])
    pend.set(p.company_id as string, (pend.get(p.company_id as string) ?? 0) + 1);
  const flagged = new Set<string>();
  const seen = new Set<string>();
  for (const g of gps ?? []) {
    if (seen.has(g.company_id as string)) continue; // latest check only
    seen.add(g.company_id as string);
    if (g.flagged) flagged.add(g.company_id as string);
  }
  const rows = [...(companies ?? [])].sort(
    (a, b) => (pend.get(b.id as string) ?? 0) - (pend.get(a.id as string) ?? 0),
  );
  return (
    <>
      <form action={saveGpsRadius} className="mt-4 flex items-end gap-2 text-sm">
        <label className="grid gap-1">
          GPS match radius (metres)
          <input
            name="radius"
            type="number"
            min={50}
            max={50000}
            defaultValue={Number(radius?.value ?? 500)}
            className={inputCls + " !w-32"}
          />
        </label>
        <Button size="sm" variant="outline">
          Save
        </Button>
      </form>
      <ul className="mt-4 divide-y rounded-md border text-sm">
        {rows.map((c) => (
          <li key={c.id as string}>
            <Link
              href={`/admin/kyb/${c.id}`}
              className="hover:bg-muted/50 flex items-center justify-between gap-3 p-3"
            >
              <span>
                <strong>{c.legal_name as string}</strong>
                <span className="text-muted-foreground block text-xs">
                  Tier {c.kyb_tier as number} · {c.business_type as string}
                  {(c.tier_cap as number) < 3 ? ` · capped at ${c.tier_cap}` : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {(pend.get(c.id as string) ?? 0) > 0 && (
                  <span className="rounded bg-amber-200 px-2 py-0.5 text-xs">
                    {pend.get(c.id as string)} to review
                  </span>
                )}
                {flagged.has(c.id as string) && (
                  <span className="rounded bg-red-200 px-2 py-0.5 text-xs">GPS flagged</span>
                )}
                <span className={statusCls}>{c.kyb_status as string}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function Page() {
  return (
    <PageFrame title="KYB queue">
      <Content />
    </PageFrame>
  );
}
