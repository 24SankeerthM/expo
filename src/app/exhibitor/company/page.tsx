import { Suspense } from "react";
import { DashboardShell } from "@/app/dashboard-shell";
import { createClient } from "@/lib/supabase/server";
import { CompanyForm } from "./company-form";

async function Content() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("companies")
    .select(
      "legal_name, city, state, country, gstin, iec, is_manufacturer, factory_lat, factory_lng",
    )
    .maybeSingle();
  return (
    <div className="mt-6">
      <CompanyForm company={data} />
    </div>
  );
}

export default function CompanyPage() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Company profile">
        <Suspense fallback={null}>
          <Content />
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
