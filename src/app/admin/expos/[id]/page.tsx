import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isoToIstLocal } from "@/lib/expo/status";
import { fetchStallCards } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import {
  addPavilion,
  assignStallBySlug,
  decideApplication,
  deletePavilion,
} from "../../expo-actions";
import { ExpoForm } from "../expo-form";

const sel = "border-input h-9 rounded-md border bg-transparent px-2 text-sm";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: expo } = await supabase.from("expos").select("*").eq("id", id).maybeSingle();
  if (!expo) notFound();
  const { data: pavilions } = await supabase
    .from("pavilions")
    .select("id, name")
    .eq("expo_id", id)
    .order("sort_order");
  const { data: rows } = await supabase
    .from("expo_stalls")
    .select("id, stall_id, pavilion_id, status")
    .eq("expo_id", id)
    .order("applied_at");
  const cards = await fetchStallCards(
    supabase,
    (rows ?? []).map((r) => r.stall_id as string),
  );
  const name = (sid: string) => cards.find((c) => c.stallId === sid)?.name ?? sid;
  const pav = pavilions ?? [];

  const pavilionSelect = (value?: string | null) => (
    <select name="pavilionId" defaultValue={value ?? ""} className={sel} aria-label="Pavilion">
      <option value="">No pavilion</option>
      {pav.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="mt-6 grid gap-10">
      <ExpoForm
        expo={{
          id: expo.id,
          title: expo.title,
          slug: expo.slug,
          theme: expo.theme,
          description: expo.description,
          startsLocal: isoToIstLocal(expo.starts_at),
          endsLocal: isoToIstLocal(expo.ends_at),
          bannerKey: expo.banner_key,
        }}
      />

      <section>
        <h2 className="mb-3 text-lg font-semibold">Pavilions</h2>
        <ul className="mb-3 divide-y rounded-md border">
          {pav.map((p) => (
            <li key={p.id} className="flex items-center justify-between p-3 text-sm">
              {p.name}
              <form action={deletePavilion}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="expoId" value={id} />
                <button className="text-destructive underline">Delete</button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addPavilion} className="flex max-w-md gap-2">
          <input type="hidden" name="expoId" value={id} />
          <Input name="name" placeholder="New pavilion name" required />
          <Button>Add</Button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Applications</h2>
        {(rows ?? []).filter((r) => r.status === "applied").length === 0 && (
          <p className="text-muted-foreground text-sm">No pending applications.</p>
        )}
        <ul className="grid gap-2">
          {(rows ?? [])
            .filter((r) => r.status === "applied")
            .map((r) => (
              <li key={r.id} className="rounded-md border p-3">
                <form
                  action={decideApplication}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="expoId" value={id} />
                  <span className="mr-auto font-medium">{name(r.stall_id as string)}</span>
                  {pavilionSelect()}
                  <Button name="decision" value="approve" size="sm">
                    Approve
                  </Button>
                  <Button name="decision" value="reject" size="sm" variant="outline">
                    Reject
                  </Button>
                </form>
              </li>
            ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Placed stalls</h2>
        <ul className="mb-4 grid gap-2">
          {(rows ?? [])
            .filter((r) => r.status === "approved")
            .map((r) => (
              <li key={r.id} className="rounded-md border p-3">
                <form
                  action={decideApplication}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="expoId" value={id} />
                  <span className="mr-auto font-medium">{name(r.stall_id as string)}</span>
                  {pavilionSelect(r.pavilion_id as string | null)}
                  <Button name="decision" value="approve" size="sm" variant="outline">
                    Move
                  </Button>
                  <Button name="decision" value="remove" size="sm" variant="outline">
                    Remove
                  </Button>
                </form>
              </li>
            ))}
        </ul>
        <form action={assignStallBySlug} className="flex max-w-xl flex-wrap gap-2">
          <input type="hidden" name="expoId" value={id} />
          <Input
            name="slug"
            placeholder="Stall slug, e.g. demo-stall-1"
            required
            className="max-w-60"
          />
          {pavilionSelect()}
          <Button variant="outline">Assign stall</Button>
        </form>
      </section>
    </div>
  );
}

export default function AdminExpoPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Edit expo">
        <Suspense fallback={null}>
          <Content params={params} />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
