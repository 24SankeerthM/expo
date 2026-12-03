import { buildIcs } from "@/lib/deal/ics";
import { formatAlias } from "@/lib/deal/states";
import { notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

const KIND = { factory_audit: "Factory audit", coffee_meeting: "Coffee meeting" } as const;
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

/**
 * Notifies both sides of a visit and emails .ics invites. The exhibitor only ever receives the
 * alias here; their app view shows the name because booking is itself the buyer's consent.
 */
export async function notifyVisit(
  bookingId: string,
  event: "booked" | "rescheduled" | "cancelled",
) {
  const admin = createAdminClient();
  if (!admin) return;
  try {
    const { data: b } = await admin
      .from("visit_bookings")
      .select("*")
      .eq("id", bookingId)
      .maybeSingle();
    if (!b) return;
    const [{ data: company }, { data: bp }, { data: settings }] = await Promise.all([
      admin.from("companies").select("legal_name, owner_id").eq("id", b.company_id).maybeSingle(),
      admin
        .from("buyer_profiles")
        .select("alias_no, city, industry")
        .eq("user_id", b.buyer_id)
        .maybeSingle(),
      admin
        .from("visit_settings")
        .select("factory_address")
        .eq("company_id", b.company_id)
        .maybeSingle(),
    ]);
    if (!company || !bp) return;
    const kind = KIND[b.kind as keyof typeof KIND];
    const alias = formatAlias(bp);
    const when = new Date(b.starts_at).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    const verb =
      event === "booked" ? "confirmed" : event === "rescheduled" ? "rescheduled" : "cancelled";
    const status = event === "cancelled" ? "CANCELLED" : "CONFIRMED";
    const ics = (summary: string, location?: string) =>
      b64(
        buildIcs({
          uid: b.id,
          start: b.starts_at,
          end: b.ends_at,
          summary,
          location,
          status,
          sequence: event === "booked" ? 0 : Math.floor(Date.now() / 1000),
        }),
      );

    {
      await notify(b.buyer_id, {
        kind: "visit",
        title: `${kind} ${verb}: ${company.legal_name}`,
        body: `${when} IST`,
        link: "/buyer/visits",
        email: {
          text: `Your ${kind.toLowerCase()} with ${company.legal_name} is ${verb} for ${when} IST.${settings?.factory_address && event !== "cancelled" ? `\nAddress: ${settings.factory_address}` : ""}`,
          attachments: [
            {
              filename: "visit.ics",
              content: ics(
                `${kind}: ${company.legal_name}`,
                settings?.factory_address || undefined,
              ),
              contentType: "text/calendar",
            },
          ],
        },
      });
    }
    await notify(company.owner_id, {
      kind: "visit",
      title: `${kind} ${verb}: ${alias}`,
      body: `${when} IST`,
      link: "/exhibitor/visits",
      email: {
        text: `A ${kind.toLowerCase()} with ${alias} is ${verb} for ${when} IST.`,
        attachments: [
          {
            filename: "visit.ics",
            content: ics(`${kind}: ${alias}`, settings?.factory_address || undefined),
            contentType: "text/calendar",
          },
        ],
      },
    });
  } catch {
    /* notifications are best effort */
  }
}
