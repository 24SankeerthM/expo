import { buildIcs } from "@/lib/deal/ics";
import { createClient } from "@/lib/supabase/server";

/** Calendar file for one visit. The buyer reads the base table; the exhibitor reads only their alias view. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return new Response("Unauthorized", { status: 401 });

  let b: {
    id: string;
    company_id: string;
    kind: string;
    starts_at: string;
    ends_at: string;
    status: string;
  } | null = null;
  let label = "";
  const own = await supabase
    .from("visit_bookings")
    .select("id, company_id, kind, starts_at, ends_at, status")
    .eq("id", id)
    .maybeSingle();
  if (own.data) {
    b = own.data;
  } else {
    const ex = await supabase
      .from("exhibitor_visit_bookings")
      .select("id, company_id, kind, starts_at, ends_at, status, buyer_label")
      .eq("id", id)
      .maybeSingle();
    if (ex.data) {
      b = ex.data;
      label = ex.data.buyer_label as string;
    }
  }
  if (!b) return new Response("Not found", { status: 404 });

  const kind = b.kind === "factory_audit" ? "Factory audit" : "Coffee meeting";
  const { data: addr } = await supabase.rpc("get_factory_address", { p_company: b.company_id });
  const body = buildIcs({
    uid: b.id,
    start: b.starts_at,
    end: b.ends_at,
    summary: label ? `${kind}: ${label}` : kind,
    location: (addr as string | null) || undefined,
    status: b.status === "cancelled" ? "CANCELLED" : "CONFIRMED",
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="visit-${b.id}.ics"`,
    },
  });
}
