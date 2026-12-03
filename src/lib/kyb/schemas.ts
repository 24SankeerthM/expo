import { z } from "zod";
import { isValidGstin, normaliseGstin } from "./gstin";

export const kybIdentifiersSchema = z.object({
  gstin: z
    .string()
    .trim()
    .transform(normaliseGstin)
    .refine((g) => isValidGstin(g), "That GSTIN is not valid (format or check character is wrong)"),
  gstName: z.string().trim().min(2, "Enter the name registered on your GST certificate").max(200),
  iec: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => (v === "" ? null : v))
    .pipe(
      z
        .string()
        .regex(/^[A-Z0-9]{10}$/, "IEC must be 10 letters or digits")
        .nullable(),
    ),
});

export const DOC_KINDS = [
  ["gst_certificate", "GST registration certificate"],
  ["iec_certificate", "IEC certificate"],
  ["incorporation", "Incorporation / partnership deed"],
  ["factory_license", "Factory licence"],
  ["address_proof", "Address proof"],
  ["other", "Other"],
] as const;

export const docSchema = z.object({
  kind: z.enum(DOC_KINDS.map((d) => d[0]) as [string, ...string[]]),
  key: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|png|jpg|jpeg|webp)$/i, "Invalid file"),
});

export const decisionSchema = z.object({
  reason: z.string().trim().max(500).default(""),
});
