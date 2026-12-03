import { z } from "zod";

// Must match the CHECK constraints in supabase/migrations/0002_*.sql.
export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const IEC_RE = /^[A-Z0-9]{10}$/;

const optionalId = (re: RegExp, msg: string) =>
  z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.string().regex(re, msg).nullable());

const optionalCoord = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v == null ? undefined : v),
    z.coerce
      .number()
      .min(min, `${label} out of range`)
      .max(max, `${label} out of range`)
      .optional(),
  );

export const companySchema = z
  .object({
    legalName: z.string().trim().min(2, "Enter the legal name").max(200),
    city: z.string().trim().max(100).default(""),
    state: z.string().trim().max(100).default(""),
    country: z.string().trim().min(2).max(100).default("India"),
    gstin: optionalId(GSTIN_RE, "Invalid GSTIN"),
    iec: optionalId(IEC_RE, "Invalid IEC"),
    isManufacturer: z.coerce.boolean().default(false),
    factoryLat: optionalCoord(-90, 90, "Latitude"),
    factoryLng: optionalCoord(-180, 180, "Longitude"),
  })
  .refine((c) => (c.factoryLat === undefined) === (c.factoryLng === undefined), {
    message: "Enter both latitude and longitude, or neither",
    path: ["factoryLat"],
  });
