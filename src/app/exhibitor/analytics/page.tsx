import Link from "next/link";
import { redirect } from "next/navigation";
import { FunnelChart, TrafficChart, WatchThroughChart } from "@/components/analytics-charts";
import { PageFrame } from "@/components/page-frame";
import { funnelRows, pct, suppressSmall } from "@/lib/analytics/funnel";
import { showUpgradeUi } from "@/lib/billing/entitlements";
import { getFlags } from "@/lib/flags";
import { createClient } from "@/lib/supabase/server";

const LABEL: Record<string, string> = {
  pitch: "Founder pitch",
  factory: "Factory walkthrough",
  product_demo: "Product demos",
};

async function Content({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { days: d } = await searchParams;
  const days = [7, 30, 90].includes(Number(d)) ? Number(d) : 30;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: co } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", auth.user.id)
    .maybeSingle();
  if (!co) return <p className="mt-4">Create your company profile first.</p>;
  const flags = await getFlags();
  const [daily, video, funnel] = await Promise.all([
    supabase.rpc("company_daily_stats", { p_company: co.id, p_days: days }),
    supabase.rpc("company_video_stats", { p_company: co.id, p_days: days }),
    supabase.rpc("company_funnel", { p_company: co.id, p_days: days }),
  ]);
  const err = daily.error ?? video.error ?? funnel.error;
  if (err)
    return (
      <div className="mt-4 text-sm">
        <p>{err.message}</p>
        {showUpgradeUi(flags) && (
          <p className="mt-2">Plans are shown here once billing is switched on.</p>
        )}
      </div>
    );
  const dayRows = (daily.data ?? []) as {
    day: string;
    visits: number;
    unique_visitors: number;
    video_views: number;
    watch_seconds: number;
  }[];
  const vRows = (
    (video.data ?? []) as {
      video_kind: string;
      views: number;
      watch_seconds: number;
      watch_through: number;
    }[]
  ).map((v) => ({
    label: LABEL[v.video_kind] ?? v.video_kind,
    views: v.views,
    watch_through: Number(v.watch_through),
    watch_seconds: v.watch_seconds,
  }));
  const fRows = (funnel.data ?? []) as { stage: string; n: number }[];
  const totalVisits = dayRows.reduce((t, r) => t + r.visits, 0);
  const tiles = [
    ["Stall visits", totalVisits],
    ["Video views", dayRows.reduce((t, r) => t + r.video_views, 0)],
    ["Chats and RFQs", fRows[1]?.n ?? 0],
    ["Funded orders", fRows[4]?.n ?? 0],
  ] as const;
  return (
    <div className="mt-4 grid gap-8 text-sm">
      <nav className="flex gap-2" aria-label="Date range">
        {[7, 30, 90].map((n) => (
          <Link
            key={n}
            href={`/exhibitor/analytics?days=${n}`}
            className={`rounded-full border px-3 py-1 ${n === days ? "bg-foreground text-background" : ""}`}
          >
            {n} days
          </Link>
        ))}
      </nav>
      <section aria-label="Headline numbers" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([l, n]) => (
          <div key={l} className="rounded-lg border p-3">
            <p className="text-muted-foreground text-xs">{l}</p>
            <p className="text-2xl font-semibold">{n}</p>
          </div>
        ))}
      </section>
      <section>
        <h2 className="font-medium">Traffic</h2>
        <TrafficChart data={dayRows} />
        <details className="mt-2">
          <summary className="cursor-pointer text-xs">Table view</summary>
          <table className="mt-1 w-full text-xs">
            <thead>
              <tr>
                <th className="text-left">Day</th>
                <th>Visits</th>
                <th>Visitors</th>
                <th>Video views</th>
              </tr>
            </thead>
            <tbody>
              {dayRows.map((r) => (
                <tr key={r.day} className="text-center">
                  <td className="text-left">{r.day}</td>
                  <td>{suppressSmall(r.visits) ?? "<5"}</td>
                  <td>{suppressSmall(r.unique_visitors) ?? "<5"}</td>
                  <td>{suppressSmall(r.video_views) ?? "<5"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
      <section>
        <h2 className="font-medium">Watch-through by video kind</h2>
        <p className="text-muted-foreground text-xs">
          Share of each video that viewers watched (capped at 100%).
        </p>
        <WatchThroughChart data={vRows} />
        <ul className="mt-1 text-xs">
          {vRows.map((v) => (
            <li key={v.label}>
              {v.label}: {v.views} views, {pct(v.watch_through)} watched
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="font-medium">Funnel</h2>
        <FunnelChart data={fRows} />
        <table className="mt-1 w-full text-xs">
          <thead>
            <tr>
              <th className="text-left">Stage</th>
              <th>Count</th>
              <th>From previous</th>
              <th>From visits</th>
            </tr>
          </thead>
          <tbody>
            {funnelRows(fRows).map((r) => (
              <tr key={r.stage} className="text-center">
                <td className="text-left">{r.stage}</td>
                <td>{r.n}</td>
                <td>{pct(r.fromPrev)}</td>
                <td>{pct(r.fromTop)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-muted-foreground mt-1 text-xs">
          Counts are events in the window, not unique people. Buyers are never identified here.
        </p>
      </section>
    </div>
  );
}

export default function Page(props: PageProps<"/exhibitor/analytics">) {
  return (
    <PageFrame title="Analytics">
      <Content searchParams={props.searchParams} />
    </PageFrame>
  );
}
