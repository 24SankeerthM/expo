import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";
import { setFlag } from "../platform-actions";

async function Content() {
  const supabase = await createClient();
  const [{ data: flags }, { data: log }] = await Promise.all([
    supabase.from("feature_flags").select("key, enabled, description").order("key"),
    supabase
      .from("admin_actions")
      .select("id, action, target, detail, created_at")
      .order("id", { ascending: false })
      .limit(15),
  ]);
  return (
    <div className="mt-4 grid gap-6 text-sm">
      <p className="rounded bg-amber-50 p-2 text-xs">
        All flags default to off. Switching billing on only applies plan limits; no payment
        collection exists in this build.
      </p>
      <ul className="grid gap-2">
        {(flags ?? []).map((f) => (
          <li key={f.key} className="flex items-center justify-between rounded border p-3">
            <div>
              <p className="font-medium">{f.key}</p>
              <p className="text-muted-foreground text-xs">{f.description}</p>
            </div>
            <form action={setFlag}>
              <input type="hidden" name="key" value={f.key} />
              <input type="hidden" name="enabled" value={String(!f.enabled)} />
              <Button size="sm" variant={f.enabled ? "default" : "outline"}>
                {f.enabled ? "On: turn off" : "Off: turn on"}
              </Button>
            </form>
          </li>
        ))}
      </ul>
      <section>
        <h2 className="font-medium">Recent admin actions</h2>
        <ul className="text-xs">
          {(log ?? []).map((l) => (
            <li key={l.id}>
              {formatIst(l.created_at)} IST · {l.action} · {l.target} · {JSON.stringify(l.detail)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
export default function Page() {
  return (
    <PageFrame title="Feature flags">
      <Content />
    </PageFrame>
  );
}
