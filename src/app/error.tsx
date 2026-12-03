"use client";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-muted-foreground mt-2 text-sm">The error was logged. Please try again.</p>
      <button onClick={reset} className="mt-4 rounded-md border px-3 py-1.5 text-sm">
        Try again
      </button>
    </main>
  );
}
