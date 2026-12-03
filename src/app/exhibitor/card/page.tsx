import { redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { decideCard, saveCard } from "../deal-actions";

type Req = {
  id: string;
  status: string;
  buyer_label: string;
  revealed: boolean;
  buyer_name: string | null;
  buyer_company: string | null;
  buyer_phone: string | null;
  buyer_email: string | null;
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: company } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", auth.user.id)
    .maybeSingle();
  if (!company) return <p className="mt-4">Create your company profile first.</p>;
  const [{ data: card }, { data: reqs }] = await Promise.all([
    supabase.from("company_cards").select("*").eq("company_id", company.id).maybeSingle(),
    supabase
      .from("exhibitor_card_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .returns<Req[]>(),
  ]);
  const f = (n: string, l: string, v?: string) => (
    <label className="grid gap-1 text-sm">
      {l}
      <input name={n} defaultValue={v ?? ""} className={inputCls} />
    </label>
  );
  return (
    <div className="mt-4 grid gap-8">
      <section>
        <h2 className="font-medium">Your digital visiting card</h2>
        <p className="text-muted-foreground text-sm">
          Phone, email and GSTIN are shown to a buyer only after you approve their request.
        </p>
        <form action={saveCard} className="mt-2 grid max-w-md gap-2">
          {f("contactName", "Contact name", card?.contact_name)}
          {f("designation", "Designation", card?.designation)}
          {f("phone", "Phone", card?.phone)}
          {f("email", "Email", card?.email)}
          {f("address", "Address", card?.address)}
          <Button size="sm" className="w-fit">
            Save card
          </Button>
        </form>
      </section>
      <section>
        <h2 className="font-medium">Exchange requests</h2>
        <div className="mt-2 grid gap-3">
          {(reqs ?? []).length === 0 && (
            <p className="text-muted-foreground text-sm">No requests yet.</p>
          )}
          {(reqs ?? []).map((r) => (
            <article key={r.id} className="rounded-lg border p-3 text-sm">
              <div className="flex items-center justify-between">
                <strong>{r.buyer_label}</strong>
                <span className={statusCls}>{r.status}</span>
              </div>
              {r.revealed && (
                <p className="mt-1 rounded bg-green-50 p-2">
                  {r.buyer_name} · {r.buyer_company} · {r.buyer_phone} · {r.buyer_email}
                </p>
              )}
              {r.status === "requested" && (
                <form action={decideCard} className="mt-2 flex gap-2">
                  <input type="hidden" name="exchangeId" value={r.id} />
                  <Button size="sm" name="decision" value="approve">
                    Approve and share
                  </Button>
                  <Button size="sm" variant="outline" name="decision" value="decline">
                    Decline
                  </Button>
                </form>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="Visiting card">
      <Content />
    </PageFrame>
  );
}
