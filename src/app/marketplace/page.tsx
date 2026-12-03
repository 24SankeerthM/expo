import Link from "next/link";
import { Suspense } from "react";
import { SearchForm } from "@/components/search-form";
import { StallCard, type SearchRow } from "@/components/stall-card";
import { PAGE_SIZE, parseSearchParams, toQueryString, toRpcArgs } from "@/lib/search";
import { createClient } from "@/lib/supabase/server";

type SP = Promise<Record<string, string | string[] | undefined>>;

async function Results({ searchParams }: { searchParams: SP }) {
  const filters = parseSearchParams(await searchParams);
  const supabase = await createClient();
  const [{ data: categories }, { data: rows }] = await Promise.all([
    supabase.from("categories").select("slug, name").order("name"),
    supabase.rpc("search_stalls", toRpcArgs(filters)),
  ]);
  const list = (rows ?? []) as SearchRow[];
  const hasNext = list.length > PAGE_SIZE;
  const shown = list.slice(0, PAGE_SIZE);
  return (
    <>
      <SearchForm action="/marketplace" filters={filters} categories={categories ?? []} />
      <p className="text-muted-foreground mt-4 text-sm">
        {shown.length === 0
          ? "No stalls match."
          : `Showing ${shown.length} stall${shown.length === 1 ? "" : "s"}${filters.page > 1 ? ` (page ${filters.page})` : ""}.`}
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((s) => (
          <StallCard key={s.stall_id} s={s} />
        ))}
      </div>
      <div className="mt-6 flex gap-4 text-sm">
        {filters.page > 1 && (
          <Link
            className="underline"
            href={`/marketplace${toQueryString(filters, filters.page - 1)}`}
          >
            Previous
          </Link>
        )}
        {hasNext && (
          <Link
            className="underline"
            href={`/marketplace${toQueryString(filters, filters.page + 1)}`}
          >
            Next
          </Link>
        )}
      </div>
    </>
  );
}

export default function MarketplacePage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Marketplace</h1>
      <p className="text-muted-foreground mb-4">
        Open all year. Find verified manufacturers and traders.
      </p>
      <Suspense fallback={<p>Loading…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
