import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { bookVisit } from "@/app/buyer/actions";
import { PageFrame, inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { generateSlots, type Rule } from "@/lib/deal/slots";
import { createClient } from "@/lib/supabase/server";

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").maybeSingle();
  if (me?.role !== "buyer") redirect("/login");
  const { data: stall } = await supabase
    .from("stalls")
    .select("slug, company_id, status")
    .eq("slug", slug)
    .maybeSingle();
  if (!stall || stall.status !== "published") notFound();
  const { data: company } = await supabase
    .from("public_company_profiles")
    .select("legal_name")
    .eq("id", stall.company_id)
    .maybeSingle();

  const now = new Date();
  const to = new Date(now.getTime() + 15 * 86_400_000);
  const [{ data: rules }, { data: busy }, { data: vs }] = await Promise.all([
    supabase
      .from("availability_rules")
      .select("weekday, start_min, end_min, slot_minutes")
      .eq("company_id", stall.company_id)
      .returns<Rule[]>(),
    supabase.rpc("company_busy", {
      p_company: stall.company_id,
      p_from: now.toISOString(),
      p_to: to.toISOString(),
    }),
    supabase
      .from("visit_settings")
      .select("min_notice_hours")
      .eq("company_id", stall.company_id)
      .maybeSingle(),
  ]);
  const days = generateSlots(
    rules ?? [],
    (busy as { starts_at: string; ends_at: string }[]) ?? [],
    now,
    {
      days: 14,
      noticeHours: vs?.min_notice_hours ?? 24,
    },
  );
  const keys = Object.keys(days);
  return (
    <>
      <p className="text-muted-foreground mt-1">{company?.legal_name}. Times are in IST.</p>
      <p className="bg-muted mt-3 rounded-md p-3 text-sm">
        Booking a visit shares your name, company and phone with this exhibitor so they can host
        you. The factory address is shown to you after booking. You can withdraw access later under
        Privacy.
      </p>
      {keys.length === 0 && <p className="mt-4">No open slots in the next two weeks.</p>}
      <form action={bookVisit} className="mt-4 grid gap-4">
        <input type="hidden" name="companyId" value={stall.company_id} />
        <input type="hidden" name="slug" value={stall.slug} />
        <label className="grid max-w-xs gap-1 text-sm">
          Type of visit
          <select name="kind" className={inputCls}>
            <option value="factory_audit">Factory audit</option>
            <option value="coffee_meeting">Coffee meeting</option>
          </select>
        </label>
        {keys.map((k) => (
          <fieldset key={k}>
            <legend className="font-medium">
              {new Date(k + "T00:00:00Z").toLocaleDateString("en-IN", {
                weekday: "long",
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              })}
            </legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {days[k].map((sl) => (
                <label
                  key={sl.start}
                  className={`rounded-md border px-3 py-1.5 text-sm ${sl.available ? "" : "text-muted-foreground line-through"}`}
                >
                  <input
                    type="radio"
                    name="start"
                    value={sl.start}
                    disabled={!sl.available}
                    required
                    className="mr-1"
                  />
                  {new Date(sl.start).toLocaleTimeString("en-IN", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Kolkata",
                  })}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <label className="grid max-w-md gap-1 text-sm">
          Notes (optional)
          <input name="notes" maxLength={500} className={inputCls} />
        </label>
        {keys.length > 0 && <Button className="w-fit">Confirm booking</Button>}
      </form>
    </>
  );
}

export default function Page({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <PageFrame title="Book a visit">
      <Suspense fallback={<p>Loading…</p>}>
        <Content params={params} />
      </Suspense>
    </PageFrame>
  );
}
