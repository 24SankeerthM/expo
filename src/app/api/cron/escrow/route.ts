import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

function authorised(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (secret.length < 16) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Scheduled job: auto-refund, auto-deliver, auto-release. Call it every 15 minutes with `Authorization: Bearer $CRON_SECRET`. */
export async function POST(req: Request) {
  if (!authorised(req)) return new Response("Unauthorized", { status: 401 });
  const admin = createAdminClient();
  if (!admin) return new Response("not configured", { status: 503 });
  const { data, error } = await admin.rpc("escrow_run_timers");
  if (error) return new Response("failed", { status: 500 });
  return Response.json(data);
}
export const GET = POST;
