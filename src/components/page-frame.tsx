import { Suspense } from "react";

/** Shared wrapper: Cache Components requires dynamic reads inside Suspense. */
export function PageFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <Suspense fallback={<p className="mt-4">Loading…</p>}>{children}</Suspense>
    </main>
  );
}

export const inputCls = "border-input bg-background h-9 w-full rounded-md border px-3 text-sm";
export const statusCls = "bg-muted rounded-full px-2 py-0.5 text-xs capitalize";
