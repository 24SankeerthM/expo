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
