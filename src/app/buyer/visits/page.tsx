import { redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst, isoToIstLocal } from "@/lib/expo/status";
import { companyNameMap } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import { cancelVisit, rescheduleVisit } from "../actions";

type Visit = { id: string; kind: string; starts_at: string; status: string; company_id: string };

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("visit_bookings")
    .select("id, kind, starts_at, status, company_id, company_id")
    .order("starts_at", { ascending: false })
    .returns<Visit[]>();
  const visits = data ?? [];
  const names = await companyNameMap(
    supabase,
    visits.map((v) => v.company_id),
  );
  const addresses = await Promise.all(
    visits
      .filter((v) => v.status === "confirmed")
      .map(async (v) => {
        const { data: a } = await supabase.rpc("get_factory_address", { p_company: v.company_id });
        return [v.id, a as string | null] as const;
      }),
  );
  const addr = Object.fromEntries(addresses);
  return (
    <div className="mt-4 grid gap-4">
      {visits.length === 0 && (
        <p className="text-muted-foreground">No visits booked. Use Book a visit on a stall page.</p>
      )}
      {visits.map((v) => (
        <article key={v.id} className="rounded-lg border p-4 text-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">
              {v.kind === "factory_audit" ? "Factory audit" : "Coffee meeting"} ·{" "}
              {names[v.company_id] ?? "Exhibitor"}
            </h2>
            <span className={statusCls}>{v.status}</span>
          </div>
          <p>{formatIst(v.starts_at)} IST</p>
          {addr[v.id] && <p className="text-muted-foreground">Address: {addr[v.id]}</p>}
          {v.status === "confirmed" && (
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <a className="underline" href={`/api/visits/${v.id}/ics`}>
                Add to calendar (.ics)
              </a>
              <form action={rescheduleVisit} className="flex items-end gap-2">
                <input type="hidden" name="bookingId" value={v.id} />
                <input
                  type="datetime-local"
                  name="start"
                  defaultValue={isoToIstLocal(v.starts_at)}
                  className={inputCls + " !w-auto"}
                  aria-label="New time (IST)"
                />
                <Button size="sm" variant="outline">
                  Reschedule (IST)
                </Button>
              </form>
              <form action={cancelVisit}>
                <input type="hidden" name="bookingId" value={v.id} />
                <Button size="sm" variant="outline">
                  Cancel
                </Button>
              </form>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="My visits">
      <Content />
    </PageFrame>
  );
}
