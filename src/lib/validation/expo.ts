import { z } from "zod";
import { istLocalToIso } from "@/lib/expo/status";

const istDate = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const iso = istLocalToIso(v);
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date and time" });
      return z.NEVER;
    }
    return iso;
  });

export const expoSchema = z
  .object({
    title: z.string().trim().min(3, "Title is too short").max(150),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes")
      .min(3)
      .max(60),
    theme: z.string().trim().max(100).default(""),
    description: z.string().trim().max(2000).default(""),
    startsAt: istDate,
    endsAt: istDate,
    bannerKey: z
      .string()
      .default("")
      .transform((v) => (v === "" ? null : v)),
  })
  .refine((e) => new Date(e.endsAt) > new Date(e.startsAt), {
    message: "The expo must end after it starts",
    path: ["endsAt"],
  });

export const pavilionSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(100),
});
