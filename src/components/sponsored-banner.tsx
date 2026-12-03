import Link from "next/link";
import { publicUrl } from "@/lib/storage/public-url";
import { createClient } from "@/lib/supabase/server";

/** Renders the active homepage banner. Empty unless the sponsored_placements flag is on and a placement is inside its dates. */
export async function SponsoredBanner() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("active_sponsored_placements")
    .select("id, title, image_key, link_url")
    .eq("kind", "homepage_banner")
    .order("starts_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const inner = (
    <div className="bg-muted flex items-center gap-3 rounded-lg border p-3 text-sm">
      {data.image_key && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={publicUrl(data.image_key)} alt="" className="h-12 w-20 rounded object-cover" />
      )}
      <span className="font-medium">{data.title}</span>
      <span className="text-muted-foreground ml-auto text-xs">Sponsored</span>
    </div>
  );
  return data.link_url ? (
    <Link href={data.link_url} rel="sponsored">
      {inner}
    </Link>
  ) : (
    inner
  );
}
