import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";
import { ExpoForm } from "./expo-form";

async function Content() {
  const supabase = await createClient();
  await supabase.rpc("sync_expo_status");
  const { data: expos } = await supabase
    .from("expos")
    .select("id, title, status, starts_at, ends_at")
    .order("starts_at", { ascending: false });
  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-2">
      <div>
        <h2 className="mb-3 text-lg font-semibold">Expos</h2>
        {(expos ?? []).length === 0 && (
          <p className="text-muted-foreground text-sm">No expos yet.</p>
        )}
        <ul className="divide-y rounded-md border">
          {(expos ?? []).map((e) => (
            <li key={e.id} className="p-3">
              <Link href={`/admin/expos/${e.id}`} className="font-medium underline">
                {e.title}
              </Link>
              <span className="bg-muted ml-2 rounded px-1.5 py-0.5 text-xs">{e.status}</span>
              <p className="text-muted-foreground text-xs">
                {formatIst(e.starts_at)} to {formatIst(e.ends_at)}
              </p>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h2 className="mb-3 text-lg font-semibold">Create expo</h2>
        <ExpoForm />
      </div>
    </div>
  );
}

export default function AdminExposPage() {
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
