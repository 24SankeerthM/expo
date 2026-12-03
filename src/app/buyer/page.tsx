import { Suspense } from "react";
import { DashboardShell } from "../dashboard-shell";

export default function BuyerHome() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Buyer dashboard" />
    </Suspense>
  );
}
