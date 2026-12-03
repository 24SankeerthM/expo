import { redirect } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { companyNameMap } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import { revokeConsent } from "../actions";

const WHY: Record<string, string> = {
  quote_accepted: "You accepted a quote",
  card_exchange: "Visiting cards exchanged",
  visit_booked: "You booked a visit",
  sample_paid: "You paid for samples",
  chat_started: "Chat started",
  video_started: "Video call started",
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("buyer_consents")
    .select("id, company_id, reason, granted_at, revoked_at")
    .order("granted_at", { ascending: false });
  const rows = data ?? [];
  const names = await companyNameMap(
    supabase,
    rows.map((r) => r.company_id as string),
  );
  return (
    <div className="mt-4">
      <p className="text-muted-foreground text-sm">
        These exhibitors can see your name, company, phone and email. Withdraw access and they see
        your alias again. Existing orders and bookings stay in place.
      </p>
      <ul className="mt-3 divide-y rounded-md border">
        {rows.length === 0 && <li className="p-3 text-sm">Nobody can see your details.</li>}
        {rows.map((r) => (
          <li key={r.id as string} className="flex items-center justify-between gap-3 p-3 text-sm">
            <span>
              <strong>{names[r.company_id as string] ?? "Exhibitor"}</strong> ·{" "}
              {WHY[r.reason as string] ?? (r.reason as string)} ·{" "}
              {formatIst(r.granted_at as string)}
              {r.revoked_at ? " · withdrawn" : ""}
            </span>
            {!r.revoked_at && (
              <form action={revokeConsent}>
                <input type="hidden" name="consentId" value={r.id as string} />
                <Button size="sm" variant="outline">
                  Withdraw access
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="Privacy">
      <Content />
    </PageFrame>
  );
}
