import { redirect } from "next/navigation";
import { PageFrame, statusCls } from "@/components/page-frame";
import { companyNameMap } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

type Card = {
  unlocked: boolean;
  designation: string | null;
  address: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("card_exchanges")
    .select("id, company_id, status")
    .order("created_at", { ascending: false });
  const rows = data ?? [];
  const names = await companyNameMap(
    supabase,
    rows.map((r) => r.company_id as string),
  );
  const cards = await Promise.all(
    rows.map(async (r) => {
      const { data: c } = await supabase.rpc("get_exhibitor_card", { p_company: r.company_id });
      return ((c as Card[] | null)?.[0] ?? null) as Card | null;
    }),
  );
  return (
    <div className="mt-4 grid gap-4">
      {rows.length === 0 && (
        <p className="text-muted-foreground">
          No card exchanges yet. Use Exchange cards on a stall page.
        </p>
      )}
      {rows.map((r, i) => {
        const c = cards[i];
        return (
          <article key={r.id as string} className="rounded-lg border p-4 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">{names[r.company_id as string] ?? "Exhibitor"}</h2>
              <span className={statusCls}>{r.status as string}</span>
            </div>
            {c?.unlocked ? (
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4">
                <dt className="text-muted-foreground">Contact</dt>
                <dd>
                  {c.contact_name} {c.designation && `(${c.designation})`}
                </dd>
                <dt className="text-muted-foreground">Phone</dt>
                <dd>{c.phone}</dd>
                <dt className="text-muted-foreground">Email</dt>
                <dd>{c.email}</dd>
                <dt className="text-muted-foreground">GSTIN</dt>
                <dd>{c.gstin}</dd>
                <dt className="text-muted-foreground">Address</dt>
                <dd>{c.address}</dd>
              </dl>
            ) : (
              <p className="text-muted-foreground mt-1">
                Phone and email appear once the exhibitor approves.
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="Visiting cards">
      <Content />
    </PageFrame>
  );
}
