import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { VideoPlayer } from "@/components/video-player";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import { KIND_LABEL, haversineKm, type VideoKind } from "@/lib/video/rules";
import { moderateVideo } from "../actions";

type Row = {
  id: string;
  kind: VideoKind;
  source: "upload" | "youtube" | "vimeo";
  storage_key: string | null;
  external_url: string | null;
  poster_key: string | null;
  caption: string;
  duration_s: number | null;
  geo_consent: boolean;
  captured_at: string;
  status: "pending" | "approved" | "rejected";
  stalls: {
    slug: string;
    companies: { legal_name: string; factory_lat: number | null; factory_lng: number | null };
  };
};

async function Queue({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("stall_videos")
    .select(
      "id, kind, source, storage_key, external_url, poster_key, caption, duration_s, geo_consent, captured_at, status, stalls(slug, companies(legal_name, factory_lat, factory_lng))",
    )
    .eq("status", "pending")
    .order("created_at")
    .returns<Row[]>();

  const rows = await Promise.all(
    (data ?? []).map(async (v) => {
      const { data: g } = await supabase.rpc("video_geo", { vid: v.id });
      const geo =
        Array.isArray(g) && g[0] ? { lat: Number(g[0].lat), lng: Number(g[0].lng) } : null;
      const c = v.stalls.companies;
      const claimed =
        c.factory_lat != null && c.factory_lng != null
          ? { lat: Number(c.factory_lat), lng: Number(c.factory_lng) }
          : null;
      return {
        v,
        geo,
        distance: geo && claimed ? haversineKm(geo, claimed) : null,
        hasClaimed: !!claimed,
      };
    }),
  );

  return (
    <div className="mt-6 grid gap-6">
      {error === "reason" && (
        <p role="alert" className="text-destructive text-sm">
          Add a reason to reject.
        </p>
      )}
      {rows.length === 0 && <p className="text-muted-foreground">Nothing waiting for review.</p>}
      {rows.map(({ v, geo, distance, hasClaimed }) => (
        <article key={v.id} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
          <VideoPlayer
            video={{
              id: v.id,
              source: v.source,
              storageKey: v.storage_key,
              externalUrl: v.external_url,
              posterKey: v.poster_key,
              caption: v.caption,
              title: KIND_LABEL[v.kind],
            }}
          />
          <div className="grid content-start gap-2 text-sm">
            <p>
              <strong>{v.stalls.companies.legal_name}</strong> /stall/{v.stalls.slug}
            </p>
            <p>
              {KIND_LABEL[v.kind]}
              {v.duration_s
                ? `, ${v.duration_s}s (server-verified)`
                : ", link: length not verified"}
            </p>
            <p>Captured: {new Date(v.captured_at).toLocaleString("en-IN")}</p>
            <p>
              GPS:{" "}
              {geo
                ? `${geo.lat}, ${geo.lng}${distance !== null ? `, ${distance.toFixed(1)} km from registered factory` : hasClaimed ? "" : ", company has no factory coordinates"}`
                : v.source === "upload"
                  ? "none shared"
                  : "n/a"}
            </p>
            {distance !== null && distance > 5 && (
              <p className="rounded bg-amber-100 p-2">
                Location is more than 5 km from the registered factory.
              </p>
            )}
            <form action={moderateVideo} className="mt-2 grid gap-2">
              <input type="hidden" name="id" value={v.id} />
              <Input name="reason" placeholder="Reason (required to reject)" maxLength={500} />
              <div className="flex gap-2">
                <Button name="decision" value="approve">
                  Approve
                </Button>
                <Button name="decision" value="reject" variant="outline">
                  Reject
                </Button>
              </div>
            </form>
          </div>
        </article>
      ))}
    </div>
  );
}

export default function ModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Video moderation">
        <Suspense fallback={null}>
          <Queue searchParams={searchParams} />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
