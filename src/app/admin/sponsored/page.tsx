import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";
import { createPlacement, togglePlacement } from "../platform-actions";

async function Content() {
  const supabase = await createClient();
  const [{ data: rows }, { data: pav }] = await Promise.all([
    supabase
      .from("sponsored_placements")
      .select("id, kind, title, starts_at, ends_at, enabled")
      .order("starts_at", { ascending: false })
      .limit(100),
    supabase.from("pavilions").select("id, name").order("name"),
  ]);
  return (
    <div className="mt-4 grid gap-6 text-sm">
      <p className="rounded bg-amber-50 p-2 text-xs">
        Placements show publicly only while the sponsored_placements flag is on and now is inside
        the window. Nothing is billed.
      </p>
      <form action={createPlacement} className="grid max-w-md gap-2 rounded border p-3">
        <select name="kind" className={inputCls}>
          <option value="homepage_banner">Homepage banner</option>
          <option value="featured_pavilion">Featured pavilion</option>
          <option value="pinned_pitch">Pinned pitch</option>
        </select>
        <input
          name="title"
          required
          minLength={2}
          maxLength={120}
          placeholder="Title"
          className={inputCls}
        />
        <input name="link" placeholder="Link (/path or https://...)" className={inputCls} />
        <select name="pavilionId" className={inputCls}>
          <option value="">Pavilion (for featured pavilion)</option>
          {(pav ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input name="videoId" placeholder="Video id (for pinned pitch)" className={inputCls} />
        <label className="text-xs">
          Starts
          <input name="startsAt" type="datetime-local" required className={inputCls} />
        </label>
        <label className="text-xs">
          Ends
          <input name="endsAt" type="datetime-local" required className={inputCls} />
        </label>
        <Button size="sm" className="w-fit">
          Create placement
        </Button>
      </form>
      <ul className="grid gap-2">
        {(rows ?? []).map((r) => (
          <li key={r.id} className="flex items-center justify-between rounded border p-3">
            <div>
              <p className="font-medium">
                {r.title} <span className={statusCls}>{r.kind.replaceAll("_", " ")}</span>
              </p>
              <p className="text-muted-foreground text-xs">
                {formatIst(r.starts_at)} to {formatIst(r.ends_at)} IST
              </p>
            </div>
            <form action={togglePlacement}>
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="enabled" value={String(!r.enabled)} />
              <Button size="sm" variant="outline">
                {r.enabled ? "Disable" : "Enable"}
              </Button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
export default function Page() {
  return (
    <PageFrame title="Sponsored placements">
      <Content />
    </PageFrame>
  );
}
