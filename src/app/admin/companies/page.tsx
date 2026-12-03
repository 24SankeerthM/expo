import Link from "next/link";
import { PageFrame, inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { setPlan } from "../platform-actions";

type Row = {
  id: string;
  legal_name: string;
  kyb_tier: number;
  kyb_status: string;
  company_plans: { plan_code: string }[] | null;
};

async function Content() {
  const supabase = await createClient();
  const [{ data }, { data: plans }] = await Promise.all([
    supabase
      .from("companies")
      .select("id, legal_name, kyb_tier, kyb_status, company_plans(plan_code)")
      .order("created_at", { ascending: false })
      .limit(200)
      .returns<Row[]>(),
    supabase.from("plans").select("code, name, price_inr_month").order("sort_order"),
  ]);
  return (
    <div className="mt-4 grid gap-2 text-sm">
      {(data ?? []).map((c) => (
        <article
          key={c.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded border p-3"
        >
          <div>
            <p className="font-medium">{c.legal_name}</p>
            <p className="text-muted-foreground text-xs">
              Tier {c.kyb_tier} · {c.kyb_status} ·{" "}
              <Link className="underline" href={`/admin/kyb/${c.id}`}>
                KYB
              </Link>
            </p>
          </div>
          <form action={setPlan} className="flex gap-2">
            <input type="hidden" name="companyId" value={c.id} />
            <select
              name="plan"
              defaultValue={c.company_plans?.[0]?.plan_code ?? "free"}
              className={inputCls + " w-36"}
            >
              {(plans ?? []).map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name} (Rs {p.price_inr_month})
                </option>
              ))}
            </select>
            <Button size="sm" variant="outline">
              Set plan
            </Button>
          </form>
        </article>
      ))}
    </div>
  );
}
export default function Page() {
  return (
    <PageFrame title="Companies and plans">
      <Content />
    </PageFrame>
  );
}
