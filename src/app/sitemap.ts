import type { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import { siteUrl } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const supabase = createPublicClient();
  const [{ data: stalls }, { data: expos }] = await Promise.all([
    supabase.from("stalls").select("slug, updated_at").eq("status", "published").limit(5000),
    supabase.from("expos").select("slug, updated_at").limit(500),
  ]);
  const fixed = [
    "",
    "/marketplace",
    "/legal/terms",
    "/legal/privacy",
    "/legal/refund-escrow",
    "/legal/grievance",
  ].map((p) => ({
    url: base + p,
  }));
  return [
    ...fixed,
    ...(stalls ?? []).map((s) => ({ url: `${base}/stall/${s.slug}`, lastModified: s.updated_at })),
    ...(expos ?? []).map((e) => ({ url: `${base}/expo/${e.slug}`, lastModified: e.updated_at })),
  ];
}
