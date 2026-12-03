import { z } from "zod";
import { VIDEO_KINDS } from "@/lib/video/rules";

export const registerVideoSchema = z
  .object({
    mode: z.enum(["upload", "link"]),
    kind: z.enum(VIDEO_KINDS),
    productId: z.string().uuid().optional(),
    caption: z.string().trim().max(200, "Caption max 200 characters").default(""),
    storageKey: z.string().optional(),
    posterKey: z.string().optional(),
    url: z.string().trim().max(300).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    geoConsent: z.boolean().default(false),
    capturedAtMs: z.number().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === "upload" && !v.storageKey)
      ctx.addIssue({ code: "custom", message: "Missing file" });
    if (v.mode === "link" && !v.url)
      ctx.addIssue({ code: "custom", message: "Paste a YouTube or Vimeo link" });
    if (v.kind === "product_demo" && !v.productId)
      ctx.addIssue({ code: "custom", message: "Choose a product" });
    if (v.kind !== "product_demo" && v.productId)
      ctx.addIssue({ code: "custom", message: "Unexpected product" });
    if ((v.lat === undefined) !== (v.lng === undefined))
      ctx.addIssue({ code: "custom", message: "Bad location" });
  });

export type RegisterVideoInput = z.input<typeof registerVideoSchema>;
