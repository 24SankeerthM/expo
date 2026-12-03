import { z } from "zod";
import { istLocalToIso } from "@/lib/expo/status";
import { hhmmToMin } from "@/lib/deal/slots";

const optionalNumber = (schema: z.ZodType<number>) =>
  z.preprocess((v) => (v === "" || v == null ? undefined : v), schema.optional());

const phone = z
  .string()
  .trim()
  .max(30)
  .refine((v) => v === "" || /^\+?[0-9][0-9\s-]{6,19}$/.test(v), "Enter a valid phone number")
  .default("");
const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(200)
  .refine((v) => v === "" || z.string().email().safeParse(v).success, "Enter a valid email")
  .default("");

export const rfqSchema = z.object({
  stallId: z.string().uuid(),
  productId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
  qty: z.coerce.number().int("Whole number").min(1, "Quantity must be at least 1").max(100_000_000),
  targetPrice: optionalNumber(z.coerce.number().positive("Target price must be positive").max(1e9)),
  notes: z.string().trim().max(2000, "Notes are too long").default(""),
  attachments: z
    .string()
    .default("[]")
    .transform((t, ctx) => {
      try {
        return z.array(z.string()).max(5, "At most 5 attachments").parse(JSON.parse(t));
      } catch {
        ctx.addIssue({ code: "custom", message: "Invalid attachments" });
        return z.NEVER;
      }
    }),
});

export const quoteSchema = z.object({
  price: z.coerce.number().positive("Price must be positive").max(1e9),
  leadTimeDays: z.coerce
    .number()
    .int("Whole days")
    .min(0)
    .max(365, "Lead time is at most 365 days"),
  validTill: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const iso = istLocalToIso(v);
      if (!iso) {
        ctx.addIssue({ code: "custom", message: "Enter a valid expiry date and time" });
        return z.NEVER;
      }
      return iso;
    }),
  terms: z.string().trim().max(2000).default(""),
});

export const buyerProfileSchema = z.object({
  displayName: z.string().trim().min(2, "Enter your name").max(100),
  companyName: z.string().trim().max(200).default(""),
  city: z.string().trim().max(100).default(""),
  state: z.string().trim().max(100).default(""),
  industry: z.string().trim().max(100).default(""),
  phone,
  contactEmail: optionalEmail,
  shareWhatsapp: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

export const shippingSchema = z.object({
  name: z.string().trim().min(2, "Enter the recipient name").max(100),
  address: z.string().trim().min(10, "Enter the full shipping address").max(500),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9\s-]{6,19}$/, "Enter a valid phone number"),
  notes: z.string().trim().max(1000).default(""),
});

export const availabilitySchema = z
  .object({
    weekday: z.coerce.number().int().min(0).max(6),
    start: z.string().refine((v) => hhmmToMin(v) !== null, "Enter a start time"),
    end: z.string().refine((v) => hhmmToMin(v) !== null, "Enter an end time"),
    slotMinutes: z.coerce
      .number()
      .refine((v) => [30, 45, 60, 90, 120].includes(v), "Pick a slot length"),
  })
  .refine((a) => hhmmToMin(a.end)! - hhmmToMin(a.start)! >= a.slotMinutes, {
    message: "The window must fit at least one slot",
    path: ["end"],
  });

export const visitSettingsSchema = z.object({
  factoryAddress: z.string().trim().max(500).default(""),
  minNoticeHours: z.coerce.number().int().min(0).max(720).default(24),
});

export const cardSchema = z.object({
  contactName: z.string().trim().max(100).default(""),
  designation: z.string().trim().max(100).default(""),
  phone,
  email: optionalEmail,
  address: z.string().trim().max(500).default(""),
});

export const bookingSchema = z.object({
  companyId: z.string().uuid(),
  kind: z.enum(["factory_audit", "coffee_meeting"]),
  start: z.string().datetime(),
  notes: z.string().trim().max(500).default(""),
});

export const messageSchema = z.object({
  conversationId: z.string().uuid(),
  body: z
    .string()
    .trim()
    .min(1, "Write a message first")
    .max(2000, "Messages are limited to 2000 characters"),
});
