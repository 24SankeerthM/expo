import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AREA_SUGGESTIONS, type SearchFilters } from "@/lib/search";

const sel = "border-input h-9 rounded-md border bg-transparent px-3 text-sm";

export function SearchForm({
  action,
  filters,
  categories,
}: {
  action: string;
  filters: SearchFilters;
  categories: { slug: string; name: string }[];
}) {
  return (
    <form action={action} method="get" className="grid gap-3 rounded-lg border p-4">
      <div className="flex gap-2">
        <Input
          name="q"
          defaultValue={filters.q}
          placeholder="Search products, companies, materials…"
          aria-label="Search"
        />
        <Button>Search</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <select
          name="category"
          defaultValue={filters.category ?? ""}
          className={sel}
          aria-label="Category"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <div>
          <Input
            name="city"
            list="areas"
            defaultValue={filters.city}
            placeholder="City / industrial area"
            aria-label="City or industrial area"
          />
          <datalist id="areas">
            {AREA_SUGGESTIONS.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </div>
        <select
          name="type"
          defaultValue={filters.type ?? ""}
          className={sel}
          aria-label="Supplier type"
        >
          <option value="">Manufacturer or trader</option>
          <option value="manufacturer">Manufacturers only</option>
          <option value="trader">Traders only</option>
        </select>
        <div className="flex gap-2">
          <Input
            name="minMoq"
            type="number"
            min={0}
            defaultValue={filters.minMoq}
            placeholder="Min MOQ"
            aria-label="Minimum MOQ"
          />
          <Input
            name="maxMoq"
            type="number"
            min={0}
            defaultValue={filters.maxMoq}
            placeholder="Max MOQ"
            aria-label="Maximum MOQ"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" name="export" value="1" defaultChecked={filters.exportReady} />{" "}
          Export ready
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" name="verified" value="1" defaultChecked={filters.verified} />{" "}
          Verified (KYB)
        </label>
      </div>
    </form>
  );
}
