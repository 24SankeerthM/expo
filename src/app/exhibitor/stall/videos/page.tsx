import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { VideoUploader } from "@/components/video-uploader";
import { publicUrl } from "@/lib/storage/public-url";
import { createClient } from "@/lib/supabase/server";
import { KIND_LABEL, VIDEO_KINDS, type VideoKind } from "@/lib/video/rules";
import { deleteVideo } from "../../video-actions";

type Video = {
  id: string;
  kind: VideoKind;
  source: string;
  storage_key: string | null;
  external_url: string | null;
  poster_key: string | null;
  caption: string;
  duration_s: number | null;
  geo_consent: boolean;
  status: "pending" | "approved" | "rejected";
  reject_reason: string | null;
  product_id: string | null;
};

const STATUS_STYLE = { pending: "bg-amber-100", approved: "bg-green-100", rejected: "bg-red-100" };
const HELP: Record<VideoKind, string> = {
  pitch: "A 60-second founder pitch: who you are and why buyers should trust you.",
  factory: "A 90-second walkthrough of your factory floor, filmed on site.",
  product_demo: "A 15–30 second demo per product.",
};

async function Content() {
  const supabase = await createClient();
  const { data: stall } = await supabase.from("stalls").select("id").maybeSingle();
  if (!stall) {
    return (
      <p className="mt-6">
        Create your{" "}
        <Link className="underline" href="/exhibitor/stall">
          stall
        </Link>{" "}
        first.
      </p>
    );
  }
  const { data: videos } = await supabase
    .from("stall_videos")
    .select(
      "id, kind, source, storage_key, external_url, poster_key, caption, duration_s, geo_consent, status, reject_reason, product_id",
    )
    .eq("stall_id", stall.id)
    .order("created_at", { ascending: false })
    .returns<Video[]>();
  const { data: products } = await supabase.from("products").select("id, name").order("name");

  return (
    <div className="mt-6 grid gap-6">
      <p className="text-muted-foreground text-sm">
        New videos are reviewed by our team before they appear on your stall.
      </p>
      {VIDEO_KINDS.map((kind) => {
        const list = (videos ?? []).filter((v) => v.kind === kind);
        const live = list.some((v) => v.status !== "rejected");
        const single = kind !== "product_demo";
        return (
          <Card key={kind}>
            <CardHeader>
              <CardTitle>{KIND_LABEL[kind]}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <p className="text-muted-foreground text-sm">{HELP[kind]}</p>
              {list.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center gap-3 rounded border p-3 text-sm"
                >
                  {v.poster_key && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={publicUrl(v.poster_key)}
                      alt=""
                      className="h-14 w-24 rounded object-cover"
                    />
                  )}
                  <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[v.status]}`}>
                    {v.status}
                  </span>
                  <span>
                    {v.source === "upload"
                      ? `Uploaded, ${v.duration_s}s${v.geo_consent ? ", GPS stamped" : ""}`
                      : `${v.source} link`}
                    {kind === "product_demo" &&
                      ` · ${(products ?? []).find((p) => p.id === v.product_id)?.name ?? ""}`}
                  </span>
                  {v.reject_reason && (
                    <span className="text-destructive">Reason: {v.reject_reason}</span>
                  )}
                  <form action={deleteVideo} className="ml-auto">
                    <input type="hidden" name="id" value={v.id} />
                    <button className="text-destructive underline">Delete</button>
                  </form>
                </div>
              ))}
              {kind === "product_demo" && (products ?? []).length === 0 ? (
                <p className="text-sm">Add a product first.</p>
              ) : single && live ? (
                <p className="text-muted-foreground text-sm">
                  Delete the current video to replace it.
                </p>
              ) : (
                <VideoUploader kind={kind} products={products ?? []} />
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export default function VideosPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Video showcase">
        <Suspense fallback={null}>
          <Content />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
