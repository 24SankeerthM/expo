import { Suspense } from "react";
import { DashboardShell } from "../dashboard-shell";

export default function AdminHome() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Admin dashboard" />
    </Suspense>
  );
}
