import { redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { minToHhmm, WEEKDAYS } from "@/lib/deal/slots";
import { formatIst, isoToIstLocal } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";
import {
  addAvailability,
  exhibitorCancelVisit,
  exhibitorReschedule,
  removeAvailability,
  saveVisitSettings,
} from "../deal-actions";

type Booking = {
  id: string;
  kind: string;
  starts_at: string;
  status: string;
  cancelled_by: string | null;
  notes: string;
  buyer_label: string;
  revealed: boolean;
  buyer_name: string | null;
  buyer_company: string | null;
  buyer_phone: string | null;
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
  const [{ data: settings }, { data: rules }, { data: bookings }] = await Promise.all([
    supabase.from("visit_settings").select("*").eq("company_id", company.id).maybeSingle(),
    supabase
      .from("availability_rules")
      .select("*")
      .eq("company_id", company.id)
      .order("weekday")
      .order("start_min"),
    supabase
      .from("exhibitor_visit_bookings")
      .select("*")
      .order("starts_at", { ascending: false })
      .returns<Booking[]>(),
  ]);
  return (
    <div className="mt-4 grid gap-8">
      <section>
        <h2 className="font-medium">Factory address and notice</h2>
        <form action={saveVisitSettings} className="mt-2 grid max-w-md gap-2">
          <textarea
            name="factoryAddress"
            defaultValue={settings?.factory_address ?? ""}
            placeholder="Address shown to buyers after they book"
            className={inputCls + " h-20 py-2"}
          />
          <label className="grid gap-1 text-sm">
            Minimum notice (hours)
            <input
              name="minNoticeHours"
              type="number"
              min={0}
              max={720}
              defaultValue={settings?.min_notice_hours ?? 24}
              className={inputCls}
            />
          </label>
          <Button size="sm" className="w-fit">
            Save
          </Button>
        </form>
      </section>
      <section>
        <h2 className="font-medium">Weekly availability (IST)</h2>
        <ul className="mt-2 divide-y rounded-md border text-sm">
          {(rules ?? []).length === 0 && (
            <li className="text-muted-foreground p-3">
              No availability yet, so buyers cannot book.
            </li>
          )}
          {(rules ?? []).map((r) => (
            <li key={r.id as string} className="flex items-center justify-between p-3">
              <span>
                {WEEKDAYS[r.weekday as number]} {minToHhmm(r.start_min as number)} to{" "}
                {minToHhmm(r.end_min as number)}, {r.slot_minutes as number} min slots
              </span>
              <form action={removeAvailability}>
                <input type="hidden" name="ruleId" value={r.id as string} />
                <button className="underline">Remove</button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addAvailability} className="mt-3 flex flex-wrap items-end gap-2">
          <select name="weekday" className={inputCls + " !w-auto"}>
            {WEEKDAYS.map((w, i) => (
              <option key={w} value={i}>
                {w}
              </option>
            ))}
          </select>
          <input
            name="start"
            type="time"
            required
            defaultValue="10:00"
            className={inputCls + " !w-auto"}
          />
          <input
            name="end"
            type="time"
            required
            defaultValue="16:00"
            className={inputCls + " !w-auto"}
          />
          <select name="slotMinutes" defaultValue="60" className={inputCls + " !w-auto"}>
            {[30, 45, 60, 90, 120].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
          <Button size="sm">Add window</Button>
        </form>
      </section>
      <section>
        <h2 className="font-medium">Bookings</h2>
        <div className="mt-2 grid gap-3">
          {(bookings ?? []).length === 0 && (
            <p className="text-muted-foreground text-sm">No bookings yet.</p>
          )}
          {(bookings ?? []).map((b) => (
            <article key={b.id} className="rounded-lg border p-3 text-sm">
              <div className="flex items-center justify-between">
                <strong>
                  {b.kind === "factory_audit" ? "Factory audit" : "Coffee meeting"} ·{" "}
                  {b.buyer_label}
                </strong>
                <span className={statusCls}>
                  {b.status}
                  {b.cancelled_by ? ` by ${b.cancelled_by}` : ""}
                </span>
              </div>
              <p>{formatIst(b.starts_at)} IST</p>
              {b.revealed && (
                <p className="mt-1 rounded bg-green-50 p-2">
                  {b.buyer_name} · {b.buyer_company} · {b.buyer_phone}
                </p>
              )}
              {b.notes && <p className="text-muted-foreground">{b.notes}</p>}
              {b.status === "confirmed" && (
                <div className="mt-2 flex flex-wrap items-end gap-3">
                  <a className="underline" href={`/api/visits/${b.id}/ics`}>
                    .ics
                  </a>
                  <form action={exhibitorReschedule} className="flex items-end gap-2">
                    <input type="hidden" name="bookingId" value={b.id} />
                    <input
                      type="datetime-local"
                      name="start"
                      defaultValue={isoToIstLocal(b.starts_at)}
                      className={inputCls + " !w-auto"}
                      aria-label="New time (IST)"
                    />
                    <Button size="sm" variant="outline">
                      Reschedule
                    </Button>
                  </form>
                  <form action={exhibitorCancelVisit}>
                    <input type="hidden" name="bookingId" value={b.id} />
                    <Button size="sm" variant="outline">
                      Cancel
                    </Button>
                  </form>
                </div>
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
    <PageFrame title="Visits">
      <Content />
    </PageFrame>
  );
}
