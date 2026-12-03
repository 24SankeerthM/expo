import { z } from "zod";

const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

export const stallSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes")
    .min(3, "At least 3 characters")
    .max(60),
  tagline: z.string().trim().max(160, "Max 160 characters").default(""),
  about: z.string().trim().max(5000).default(""),
  categories: z.array(z.string().min(1)).max(5, "Pick at most 5 categories").default([]),
  capacity: z.preprocess(
    (v) => (v === "" || v == null ? undefined : v),
    z.coerce.number().int("Whole number").min(0).max(1_000_000).optional(),
  ),
  exportReady: checkbox,
  domesticReady: checkbox,
});

export type StallInput = z.infer<typeof stallSchema>;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
