import { NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/public";

/** Uptime probe for a free monitor (UptimeRobot, Better Stack). 200 only if the database answers. */
export async function GET() {
  const started = Date.now();
  try {
    const { error } = await createPublicClient().from("categories").select("slug").limit(1);
    if (error) throw error;
    return NextResponse.json(
      { ok: true, ms: Date.now() - started },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
