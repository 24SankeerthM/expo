import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { createClient } from "@/lib/supabase/server";
import { specsToText, tiersToText, type PriceTier } from "@/lib/validation/product";
import { ProductForm } from "../product-form";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("products")
    .select(
      "id, name, description, moq, specs, price_tiers, catalogue_pdf_key, product_images(storage_key, sort_order)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!p) notFound();
  const images = [...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  return (
    <div className="mt-6">
      <ProductForm
        initial={{
          id: p.id,
          name: p.name,
          description: p.description,
          moq: p.moq,
          specsText: specsToText(p.specs as Record<string, string>),
          tiersText: tiersToText(p.price_tiers as PriceTier[]),
          imageKeys: images.map((i) => i.storage_key),
          cataloguePdfKey: p.catalogue_pdf_key,
        }}
      />
    </div>
  );
}

export default function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Edit product">
        <Suspense fallback={null}>
          <Content params={params} />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
