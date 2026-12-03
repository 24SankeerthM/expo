import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";
import { applyToExpo, withdrawApplication } from "../expo-actions";

async function Content() {
  const supabase = await createClient();
  await supabase.rpc("sync_expo_status");
  const { data: expos } = await supabase
    .from("expos")
    .select("id, title, theme, status, starts_at, ends_at")
    .neq("status", "ended")
    .order("starts_at");
  const { data: mine } = await supabase.from("expo_stalls").select("id, expo_id, status");
  const byExpo = new Map((mine ?? []).map((m) => [m.expo_id as string, m]));
  return (
    <div className="mt-6 grid gap-3">
      {(expos ?? []).length === 0 && (
        <p className="text-muted-foreground">No open expos right now.</p>
      )}
      {(expos ?? []).map((e) => {
        const m = byExpo.get(e.id as string);
        return (
          <div key={e.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
            <div className="mr-auto">
              <p className="font-medium">
                {e.title}{" "}
                <span className="bg-muted ml-1 rounded px-1.5 py-0.5 text-xs">{e.status}</span>
              </p>
              <p className="text-muted-foreground text-sm">
                {e.theme} {formatIst(e.starts_at)} to {formatIst(e.ends_at)}
              </p>
            </div>
            {m ? (
              <>
                <span className="text-sm">
                  Your application: <strong>{m.status as string}</strong>
                </span>
                <form action={withdrawApplication}>
                  <input type="hidden" name="id" value={m.id as string} />
                  <Button variant="outline" size="sm">
                    Withdraw
                  </Button>
                </form>
              </>
            ) : (
              <form action={applyToExpo}>
                <input type="hidden" name="expoId" value={e.id as string} />
                <Button size="sm">Apply to join</Button>
              </form>
            )}
          </div>
        );
      })}
      <p className="text-muted-foreground text-xs">
        Your stall must be published to apply. An admin reviews each application.
      </p>
    </div>
  );
}

export default function ExhibitorExposPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Expos">
        <Suspense fallback={null}>
          <Content />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
