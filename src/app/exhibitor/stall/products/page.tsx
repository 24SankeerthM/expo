import Link from "next/link";
import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { deleteProduct } from "../../actions";

async function Content() {
  const supabase = await createClient();
  const { data: products } = await supabase
    .from("products")
    .select("id, name, moq")
    .order("created_at", { ascending: false });
  return (
    <div className="mt-6 grid gap-4">
      <Link
        className={buttonVariants({ size: "sm" }) + " w-fit"}
        href="/exhibitor/stall/products/new"
      >
        Add product
      </Link>
      {(products ?? []).length === 0 && <p className="text-muted-foreground">No products yet.</p>}
      <ul className="divide-y rounded-md border">
        {(products ?? []).map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 p-3">
            <span>
              {p.name} <span className="text-muted-foreground text-sm">MOQ {p.moq}</span>
            </span>
            <span className="flex items-center gap-3">
              <Link className="text-sm underline" href={`/exhibitor/stall/products/${p.id}`}>
                Edit
              </Link>
              <form action={deleteProduct}>
                <input type="hidden" name="id" value={p.id} />
                <button className="text-destructive text-sm underline">Delete</button>
              </form>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Products">
        <Suspense fallback={null}>
          <Content />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
