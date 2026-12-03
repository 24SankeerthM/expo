import Link from "next/link";

export type SearchRow = {
  stall_id: string;
  slug: string;
  tagline: string;
  legal_name: string;
  city: string;
  state: string;
  categories: string[];
  is_manufacturer: boolean;
  kyb_status: string;
  export_ready: boolean;
  min_moq: number | null;
  product_count: number;
  is_live: boolean;
};

export function StallCard({ s }: { s: SearchRow }) {
  return (
    <Link href={`/stall/${s.slug}`} className="hover:bg-muted/50 block rounded-lg border p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-medium">{s.legal_name}</h3>
        {s.is_live && (
          <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
            LIVE NOW
          </span>
        )}
      </div>
      {s.tagline && <p className="text-muted-foreground mt-1 line-clamp-2 text-sm">{s.tagline}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
        <span className="bg-muted rounded-full px-2 py-0.5">
          {s.is_manufacturer ? "Manufacturer" : "Trader"}
        </span>
        {s.kyb_status === "verified" && (
          <span className="bg-muted rounded-full px-2 py-0.5">Verified</span>
        )}
        {s.export_ready && <span className="bg-muted rounded-full px-2 py-0.5">Export ready</span>}
        {s.city && <span className="bg-muted rounded-full px-2 py-0.5">{s.city}</span>}
      </div>
      <p className="text-muted-foreground mt-2 text-xs">
        {s.product_count} product{s.product_count === 1 ? "" : "s"}
        {s.min_moq ? ` · MOQ from ${s.min_moq}` : ""}
      </p>
    </Link>
  );
}
