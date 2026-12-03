import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { ProductForm } from "../product-form";

export default function NewProductPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Add product">
        <div className="mt-6">
          <ProductForm
            initial={{
              name: "",
              description: "",
              moq: 1,
              specsText: "",
              tiersText: "",
              imageKeys: [],
              cataloguePdfKey: null,
            }}
          />
        </div>
      </DashboardShell>
    </Suspense>
  );
}
