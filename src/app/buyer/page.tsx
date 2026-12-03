import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "../dashboard-shell";
import { LiveRail } from "@/components/live-rail";
import { PitchFeed, type FeedItem } from "@/components/pitch-feed";
import { SearchForm } from "@/components/search-form";
import { StallCard, type SearchRow } from "@/components/stall-card";
import { formatIst } from "@/lib/expo/status";
import { fetchLiveStalls, fetchStallCards } from "@/lib/queries";
import { parseSearchParams, toRpcArgs } from "@/lib/search";
import { publicUrl } from "@/lib/storage/public-url";
import { createClient } from "@/lib/supabase/server";

async function Home() {
  const supabase = await createClient();
  await Promise.all([supabase.rpc("sync_expo_status"), supabase.rpc("expire_presence")]);

  const { data: liveExpos } = await supabase
    .from("expos")
    .select("id, title, slug, theme, starts_at, ends_at, banner_key, status")
    .in("status", ["live", "upcoming"])
    .order("status", { ascending: true }) // 'live' sorts before 'upcoming'
    .order("featured_rank", { ascending: true, nullsFirst: false })
    .order("starts_at")
    .limit(1);
  const expo = liveExpos?.[0] ?? null;
  const { data: pavilions } = expo
    ? await supabase
        .from("pavilions")
        .select("id, name")
        .eq("expo_id", expo.id)
        .order("featured_rank", { ascending: true, nullsFirst: false })
        .order("sort_order")
        .limit(6)
    : { data: [] };

  const live = await fetchLiveStalls(supabase);

  const { data: pitches } = await supabase
    .from("stall_videos")
    .select("id, storage_key, poster_key, caption, stalls!inner(id, slug, status)")
    .eq("kind", "pitch")
    .eq("source", "upload")
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(12)
    .returns<
      {
        id: string;
        storage_key: string;
        poster_key: string | null;
        caption: string;
        stalls: { id: string; slug: string; status: string };
      }[]
    >();
  const published = (pitches ?? []).filter((p) => p.stalls.status === "published");
  const cards = await fetchStallCards(
    supabase,
    published.map((p) => p.stalls.id),
  );
  const byStall = new Map(cards.map((c) => [c.stallId, c]));
  const feed: FeedItem[] = published.map((p) => ({
    id: p.id,
    storageKey: p.storage_key,
    posterKey: p.poster_key,
    caption: p.caption,
    slug: p.stalls.slug,
    name: byStall.get(p.stalls.id)?.name ?? p.stalls.slug,
  }));

  const filters = parseSearchParams({});
  const [{ data: categories }, { data: market }] = await Promise.all([
    supabase.from("categories").select("slug, name").order("name"),
    supabase.rpc("search_stalls", { ...toRpcArgs(filters), p_limit: 6 }),
  ]);

  const desk = [
    ["/buyer/rfqs", "My RFQs"],
    ["/buyer/cart", "Sample cart"],
    ["/buyer/orders", "Sample orders"],
    ["/buyer/escrow", "Escrow payments"],
    ["/buyer/visits", "Visits"],
    ["/buyer/cards", "Visiting cards"],
    ["/buyer/messages", "Messages"],
    ["/buyer/profile", "Profile"],
    ["/buyer/privacy", "Privacy"],
  ];
  return (
    <div className="mt-6 grid gap-10">
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Deal desk">
        {desk.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            className="bg-muted hover:bg-muted/70 rounded-full px-3 py-1"
          >
            {label}
          </Link>
        ))}
      </nav>
      {expo ? (
        <section className="overflow-hidden rounded-xl border">
          {expo.banner_key && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={publicUrl(expo.banner_key)}
              alt=""
              className="h-40 w-full object-cover sm:h-56"
            />
          )}
          <div className="p-5">
            <span
              className={`rounded px-2 py-0.5 text-xs font-bold ${expo.status === "live" ? "bg-red-600 text-white" : "bg-muted"}`}
            >
              {expo.status === "live" ? "LIVE NOW" : "UPCOMING"}
            </span>
            <h2 className="mt-2 text-2xl font-semibold">{expo.title}</h2>
            {expo.theme && <p className="text-muted-foreground">{expo.theme}</p>}
            <p className="mt-1 text-sm">
              {formatIst(expo.starts_at)} to {formatIst(expo.ends_at)} (IST)
            </p>
            <Link href={`/expo/${expo.slug}`} className="mt-3 inline-block text-sm underline">
              Enter the expo
            </Link>
          </div>
        </section>
      ) : (
        <p className="text-muted-foreground">
          No expo is scheduled right now. The marketplace is always open.
        </p>
      )}

      {expo && (pavilions ?? []).length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-semibold">Featured pavilions</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {(pavilions ?? []).map((p) => (
              <Link
                key={p.id}
                href={`/expo/${expo.slug}#${p.id}`}
                className="hover:bg-muted/50 rounded-lg border p-4 font-medium"
              >
                {p.name}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xl font-semibold">Live now</h2>
        <LiveRail initial={live} />
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">Founder pitches</h2>
        <PitchFeed items={feed} />
      </section>

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-xl font-semibold">Marketplace</h2>
          <Link href="/marketplace" className="text-sm underline">
            Browse all
          </Link>
        </div>
        <SearchForm action="/marketplace" filters={filters} categories={categories ?? []} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {((market ?? []) as SearchRow[]).map((s) => (
            <StallCard key={s.stall_id} s={s} />
          ))}
        </div>
      </section>
    </div>
  );
}

export default function BuyerHome() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Welcome">
        <Suspense fallback={null}>
          <Home />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
