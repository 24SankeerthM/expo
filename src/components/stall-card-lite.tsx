import Link from "next/link";
import type { StallCardData } from "@/lib/queries";

export function StallCardLite({ s }: { s: StallCardData }) {
  return (
    <Link href={`/stall/${s.slug}`} className="hover:bg-muted/50 block rounded-lg border p-4">
      <h3 className="font-medium">{s.name}</h3>
      {s.tagline && <p className="text-muted-foreground mt-1 line-clamp-2 text-sm">{s.tagline}</p>}
      {s.city && <p className="text-muted-foreground mt-2 text-xs">{s.city}</p>}
    </Link>
  );
}
