import Link from "next/link";
import { Suspense } from "react";
import { SponsoredBanner } from "@/components/sponsored-banner";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const points = [
  {
    title: "Video-first stalls",
    body: "Founder pitch, factory walkthrough and product demos in one place.",
  },
  {
    title: "Verified suppliers",
    body: "GSTIN and IEC checks, with manufacturer and trader badges.",
  },
  {
    title: "Visit what's worth it",
    body: "Request quotes, order samples, then book a factory visit.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:py-20">
      <Suspense fallback={null}>
        <SponsoredBanner />
      </Suspense>
      <section className="max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
          The B2B expo that happens on video.
        </h1>
        <p className="text-muted-foreground mt-4 text-lg">
          Meet verified manufacturers online. Travel only to the ones worth the trip.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/signup" className={buttonVariants({ size: "lg" })}>
            Get started
          </Link>
          <Link href="/login" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Log in
          </Link>
        </div>
      </section>
      <section className="mt-14 grid gap-4 sm:grid-cols-3">
        {points.map((p) => (
          <Card key={p.title}>
            <CardHeader>
              <CardTitle>{p.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground text-sm">{p.body}</CardContent>
          </Card>
        ))}
      </section>
    </main>
  );
}
