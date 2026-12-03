import { NextResponse } from "next/server";
import { trackSchema } from "@/lib/analytics/events";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

/** Privacy-safe event intake. No account id, IP or user agent is stored; the database validates and throttles. */
export async function POST(req: Request) {
  if (!rateLimit(`track:${clientIp(req)}`, 120, 60_000))
    return new NextResponse(null, { status: 429 });
  const raw = await req.text();
  if (raw.length > 2000) return new NextResponse(null, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const p = trackSchema.safeParse(json);
  if (!p.success) return new NextResponse(null, { status: 400 });
  const supabase = await createClient();
  await supabase.rpc("track_event", {
    p_kind: p.data.kind,
    p_stall: p.data.stallId,
    p_video: p.data.videoId ?? null,
    p_seconds: p.data.seconds ?? 0,
    p_session: p.data.session,
  });
  return new NextResponse(null, { status: 204 });
}
