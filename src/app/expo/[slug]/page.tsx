import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StallCardLite } from "@/components/stall-card-lite";
import { formatIst } from "@/lib/expo/status";
import { fetchStallCards } from "@/lib/queries";
import { publicUrl } from "@/lib/storage/public-url";
import { createClient } from "@/lib/supabase/server";

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  await supabase.rpc("sync_expo_status");
  const { data: expo } = await supabase
    .from("expos")
    .select("id, title, theme, description, starts_at, ends_at, status, banner_key")
    .eq("slug", slug)
    .maybeSingle();
  if (!expo) notFound();
  const { data: pavilions } = await supabase
    .from("pavilions")
    .select("id, name")
    .eq("expo_id", expo.id)
    .order("featured_rank", { ascending: true, nullsFirst: false })
    .order("sort_order");
  const { data: placed } = await supabase
    .from("expo_stalls")
    .select("pavilion_id, stall_id")
    .eq("expo_id", expo.id)
    .eq("status", "approved");
  const cards = await fetchStallCards(
    supabase,
    (placed ?? []).map((p) => p.stall_id as string),
  );
  const cardById = new Map(cards.map((c) => [c.stallId, c]));
  const inPavilion = (pid: string | null) =>
    (placed ?? [])
      .filter((p) => p.pavilion_id === pid)
      .map((p) => cardById.get(p.stall_id as string))
      .filter(Boolean);

  const unassigned = inPavilion(null);
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      {expo.banner_key && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={publicUrl(expo.banner_key)}
          alt=""
          className="mb-4 h-48 w-full rounded-lg object-cover"
        />
      )}
      <span
        className={`rounded px-2 py-0.5 text-xs font-bold ${expo.status === "live" ? "bg-red-600 text-white" : "bg-muted"}`}
      >
        {expo.status === "live" ? "LIVE NOW" : expo.status.toUpperCase()}
      </span>
      <h1 className="mt-2 text-3xl font-semibold">{expo.title}</h1>
      {expo.theme && <p className="text-muted-foreground">{expo.theme}</p>}
      <p className="mt-1 text-sm">
        {formatIst(expo.starts_at)} to {formatIst(expo.ends_at)} (IST)
      </p>
      {expo.description && <p className="mt-4 whitespace-pre-line">{expo.description}</p>}
      {(pavilions ?? []).map((p) => (
        <section key={p.id} id={p.id} className="mt-8">
          <h2 className="text-xl font-semibold">{p.name}</h2>
          <StallGrid stalls={inPavilion(p.id as string)} />
        </section>
      ))}
      {unassigned.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold">More exhibitors</h2>
          <StallGrid stalls={unassigned} />
        </section>
      )}
    </main>
  );
}

function StallGrid({
  stalls,
}: {
  stalls: (
    { stallId: string; slug: string; name: string; tagline: string; city: string } | undefined
  )[];
}) {
  const list = stalls.filter((s): s is NonNullable<typeof s> => !!s);
  if (list.length === 0)
    return <p className="text-muted-foreground mt-2 text-sm">No stalls here yet.</p>;
  return (
    <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((s) => (
        <StallCardLite key={s.stallId} s={s} />
      ))}
    </div>
  );
}

export default function ExpoPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <Content params={params} />
    </Suspense>
  );
}
