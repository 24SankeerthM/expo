import Link from "next/link";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardShell } from "../dashboard-shell";

const steps = [
  {
    href: "/exhibitor/company",
    title: "1. Company profile",
    body: "Legal name, location, GSTIN and IEC.",
  },
  {
    href: "/exhibitor/stall",
    title: "2. Your stall",
    body: "Tagline, categories, readiness, publish.",
  },
  {
    href: "/exhibitor/stall/products",
    title: "3. Products",
    body: "MOQ, price tiers, specs, images, PDF catalogue.",
  },
  {
    href: "/exhibitor/stall/videos",
    title: "4. Videos",
    body: "Founder pitch, factory walkthrough, product demos.",
  },
  {
    href: "/exhibitor/expos",
    title: "5. Expos",
    body: "Apply to scheduled expos and pavilions.",
  },
  {
    href: "/exhibitor/rfqs",
    title: "6. RFQ inbox",
    body: "Quote buyers; identities stay hidden until they accept.",
  },
  {
    href: "/exhibitor/orders",
    title: "7. Sample orders",
    body: "Paid samples. Dispatch proof and payouts are on the Escrow page.",
  },
  {
    href: "/exhibitor/escrow",
    title: "7b. Escrow orders",
    body: "Production status, dispatch video proof, simulated payouts.",
  },
  {
    href: "/exhibitor/analytics",
    title: "8b. Analytics",
    body: "Views, watch-through and your lead funnel.",
  },
  {
    href: "/exhibitor/visits",
    title: "8. Visits",
    body: "Weekly availability, factory address, bookings.",
  },
  {
    href: "/exhibitor/card",
    title: "9. Visiting card",
    body: "Share contact details with approved buyers.",
  },
  {
    href: "/exhibitor/kyb",
    title: "11. Verification",
    body: "GSTIN, documents and badges (KYB tiers).",
  },
  { href: "/exhibitor/messages", title: "10. Messages", body: "Chat and video calls with buyers." },
];

export default function ExhibitorHome() {
  return (
    <Suspense fallback={<p className="p-6">Loading…</p>}>
      <DashboardShell title="Exhibitor dashboard">
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s) => (
            <Link key={s.href} href={s.href}>
              <Card className="hover:bg-muted/50 h-full">
                <CardHeader>
                  <CardTitle>{s.title}</CardTitle>
                </CardHeader>
                <CardContent className="text-muted-foreground text-sm">{s.body}</CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </DashboardShell>
    </Suspense>
  );
}
