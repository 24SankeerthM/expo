import { z } from "zod";

/** Suggested industrial areas for the city filter (free text still works). */
export const AREA_SUGGESTIONS = [
  "Peenya",
  "Bommasandra",
  "Surat",
  "Pune",
  "Chennai",
  "Ludhiana",
  "Coimbatore",
  "Shenzhen",
  "Guangzhou",
];

const intParam = z
  .string()
  .regex(/^\d{1,9}$/)
  .transform(Number)
  .optional()
  .catch(undefined);

const schema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  category: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60)
    .optional()
    .catch(undefined),
  city: z.string().trim().max(60).optional().catch(undefined),
  type: z.enum(["manufacturer", "trader"]).optional().catch(undefined),
  export: z.enum(["1"]).optional().catch(undefined),
  verified: z.enum(["1"]).optional().catch(undefined),
  minMoq: intParam,
  maxMoq: intParam,
  page: intParam,
});

export type SearchFilters = {
  q?: string;
  category?: string;
  city?: string;
  type?: "manufacturer" | "trader";
  exportReady: boolean;
  verified: boolean;
  minMoq?: number;
  maxMoq?: number;
  page: number;
};

export const PAGE_SIZE = 24;

/** Never throws: bad params are dropped. A reversed MOQ range is swapped. */
export function parseSearchParams(
  sp: Record<string, string | string[] | undefined>,
): SearchFilters {
  const flat: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(sp)) flat[k] = Array.isArray(v) ? v[0] : v;
  for (const k of Object.keys(flat)) if (flat[k] === "") delete flat[k];
  const p = schema.parse(flat);
  let { minMoq, maxMoq } = p;
  if (minMoq !== undefined && maxMoq !== undefined && minMoq > maxMoq)
    [minMoq, maxMoq] = [maxMoq, minMoq];
  return {
    q: p.q || undefined,
    category: p.category,
    city: p.city || undefined,
    type: p.type,
    exportReady: p.export === "1",
    verified: p.verified === "1",
    minMoq,
    maxMoq,
    page: Math.min(Math.max(p.page ?? 1, 1), 500),
  };
}

export function toRpcArgs(f: SearchFilters, expoId?: string) {
  return {
    q: f.q ?? null,
    p_category: f.category ?? null,
    p_city: f.city ?? null,
    p_manufacturer: f.type ? f.type === "manufacturer" : null,
    p_export_ready: f.exportReady ? true : null,
    p_min_moq: f.minMoq ?? null,
    p_max_moq: f.maxMoq ?? null,
    p_verified: f.verified ? true : null,
    p_expo: expoId ?? null,
    p_limit: PAGE_SIZE + 1, // one extra row tells us if there is a next page
    p_offset: (f.page - 1) * PAGE_SIZE,
  };
}

/** Rebuild a query string for pagination links, keeping the active filters. */
export function toQueryString(f: SearchFilters, page: number): string {
  const u = new URLSearchParams();
  if (f.q) u.set("q", f.q);
  if (f.category) u.set("category", f.category);
  if (f.city) u.set("city", f.city);
  if (f.type) u.set("type", f.type);
  if (f.exportReady) u.set("export", "1");
  if (f.verified) u.set("verified", "1");
  if (f.minMoq !== undefined) u.set("minMoq", String(f.minMoq));
  if (f.maxMoq !== undefined) u.set("maxMoq", String(f.maxMoq));
  if (page > 1) u.set("page", String(page));
  const s = u.toString();
  return s ? `?${s}` : "";
}
