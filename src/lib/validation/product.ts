import { z } from "zod";

export type PriceTier = { min_qty: number; price_inr: number };

/** "key: value" per line -> object. */
export function parseSpecs(
  text: string,
): { ok: true; value: Record<string, string> } | { ok: false; error: string } {
  const value: Record<string, string> = {};
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 30) return { ok: false, error: "At most 30 spec lines" };
  for (const line of lines) {
    const i = line.indexOf(":");
    if (i < 1) return { ok: false, error: `Spec line needs "name: value": ${line.slice(0, 40)}` };
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).trim();
    if (!k || !v)
      return { ok: false, error: `Spec line needs "name: value": ${line.slice(0, 40)}` };
    if (k.length > 60 || v.length > 200) return { ok: false, error: "Spec name or value too long" };
    value[k] = v;
  }
  return { ok: true, value };
}

/** "minQty: price" per line (also accepts comma). Quantities must strictly increase. */
export function parsePriceTiers(
  text: string,
): { ok: true; value: PriceTier[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 6) return { ok: false, error: "At most 6 price tiers" };
  const tiers: PriceTier[] = [];
  for (const line of lines) {
    const m = /^(\d+)\s*[:,]\s*(\d+(?:\.\d{1,2})?)$/.exec(line);
    if (!m) return { ok: false, error: `Tier must look like "100: 45.50": ${line.slice(0, 40)}` };
    const min_qty = Number(m[1]);
    const price_inr = Number(m[2]);
    if (min_qty < 1 || price_inr <= 0)
      return { ok: false, error: "Quantity and price must be positive" };
    const prev = tiers[tiers.length - 1];
    if (prev && min_qty <= prev.min_qty)
      return { ok: false, error: "Tier quantities must increase" };
    tiers.push({ min_qty, price_inr });
  }
  return { ok: true, value: tiers };
}

export const productSchema = z.object({
  name: z.string().trim().min(2, "Enter a product name").max(200),
  description: z.string().trim().max(5000).default(""),
  moq: z.coerce.number().int("Whole number").min(1, "MOQ must be at least 1").max(100_000_000),
  specs: z
    .string()
    .default("")
    .transform((t, ctx) => {
      const r = parseSpecs(t);
      if (!r.ok) {
        ctx.addIssue({ code: "custom", message: r.error });
        return z.NEVER;
      }
      return r.value;
    }),
  priceTiers: z
    .string()
    .default("")
    .transform((t, ctx) => {
      const r = parsePriceTiers(t);
      if (!r.ok) {
        ctx.addIssue({ code: "custom", message: r.error });
        return z.NEVER;
      }
      return r.value;
    }),
  imageKeys: z
    .string()
    .default("[]")
    .transform((t, ctx) => {
      try {
        const v = z.array(z.string()).max(8, "At most 8 images").parse(JSON.parse(t));
        return v;
      } catch {
        ctx.addIssue({ code: "custom", message: "Invalid images" });
        return z.NEVER;
      }
    }),
  cataloguePdfKey: z
    .string()
    .default("")
    .transform((v) => (v === "" ? null : v)),
});

export type ProductInput = z.infer<typeof productSchema>;

export function specsToText(specs: Record<string, string>): string {
  return Object.entries(specs)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}
export function tiersToText(tiers: PriceTier[]): string {
  return tiers.map((t) => `${t.min_qty}: ${t.price_inr}`).join("\n");
}
