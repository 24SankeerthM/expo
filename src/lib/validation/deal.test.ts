import { describe, expect, it } from "vitest";
import {
  availabilitySchema,
  bookingSchema,
  buyerProfileSchema,
  cardSchema,
  quoteSchema,
  rfqSchema,
  shippingSchema,
} from "./deal";

const U = "11111111-1111-4111-8111-111111111111";

describe("rfqSchema", () => {
  it("accepts a one-click RFQ with defaults", () => {
    const r = rfqSchema.parse({ stallId: U, qty: "500" });
    expect(r.qty).toBe(500);
    expect(r.targetPrice).toBeUndefined();
    expect(r.attachments).toEqual([]);
  });
  it("rejects bad quantity, price and attachments", () => {
    expect(rfqSchema.safeParse({ stallId: U, qty: "0" }).success).toBe(false);
    expect(rfqSchema.safeParse({ stallId: U, qty: "5", targetPrice: "-1" }).success).toBe(false);
    expect(rfqSchema.safeParse({ stallId: "x", qty: "5" }).success).toBe(false);
    expect(
      rfqSchema.safeParse({ stallId: U, qty: "5", attachments: JSON.stringify(Array(6).fill("k")) })
        .success,
    ).toBe(false);
  });
});

describe("quoteSchema", () => {
  it("converts the IST expiry", () => {
    const q = quoteSchema.parse({
      price: "45.5",
      leadTimeDays: "14",
      validTill: "2026-12-20T18:00",
    });
    expect(q.validTill).toBe("2026-12-20T12:30:00.000Z");
  });
  it("rejects zero price, long lead time and bad dates", () => {
    expect(
      quoteSchema.safeParse({ price: "0", leadTimeDays: "1", validTill: "2026-12-20T18:00" })
        .success,
    ).toBe(false);
    expect(
      quoteSchema.safeParse({ price: "5", leadTimeDays: "400", validTill: "2026-12-20T18:00" })
        .success,
    ).toBe(false);
    expect(
      quoteSchema.safeParse({ price: "5", leadTimeDays: "1", validTill: "soon" }).success,
    ).toBe(false);
  });
});

describe("buyerProfileSchema / cardSchema", () => {
  it("validates phone and email but allows blanks", () => {
    expect(
      buyerProfileSchema.safeParse({
        displayName: "Asha",
        phone: "+91 98765 43210",
        contactEmail: "A@B.com",
      }).success,
    ).toBe(true);
    expect(buyerProfileSchema.parse({ displayName: "Asha" }).phone).toBe("");
    expect(buyerProfileSchema.safeParse({ displayName: "Asha", phone: "abc" }).success).toBe(false);
    expect(cardSchema.safeParse({ email: "not-an-email" }).success).toBe(false);
    expect(cardSchema.parse({ email: "X@Y.COM" }).email).toBe("x@y.com");
  });
});

describe("shippingSchema", () => {
  it("requires a real address and phone", () => {
    expect(
      shippingSchema.safeParse({
        name: "Asha",
        address: "12 MG Road, Pune 411001",
        phone: "9876543210",
      }).success,
    ).toBe(true);
    expect(
      shippingSchema.safeParse({ name: "Asha", address: "Pune", phone: "9876543210" }).success,
    ).toBe(false);
    expect(
      shippingSchema.safeParse({ name: "Asha", address: "12 MG Road, Pune 411001", phone: "123" })
        .success,
    ).toBe(false);
  });
});

describe("availabilitySchema", () => {
  it("needs a window that fits a slot", () => {
    expect(
      availabilitySchema.safeParse({
        weekday: "2",
        start: "10:00",
        end: "13:00",
        slotMinutes: "60",
      }).success,
    ).toBe(true);
    expect(
      availabilitySchema.safeParse({
        weekday: "2",
        start: "10:00",
        end: "10:30",
        slotMinutes: "60",
      }).success,
    ).toBe(false);
    expect(
      availabilitySchema.safeParse({
        weekday: "9",
        start: "10:00",
        end: "13:00",
        slotMinutes: "60",
      }).success,
    ).toBe(false);
    expect(
      availabilitySchema.safeParse({
        weekday: "2",
        start: "10:00",
        end: "13:00",
        slotMinutes: "50",
      }).success,
    ).toBe(false);
  });
});

describe("bookingSchema", () => {
  it("accepts only the two visit kinds and ISO starts", () => {
    expect(
      bookingSchema.safeParse({
        companyId: U,
        kind: "factory_audit",
        start: "2026-12-08T04:30:00.000Z",
      }).success,
    ).toBe(true);
    expect(
      bookingSchema.safeParse({ companyId: U, kind: "party", start: "2026-12-08T04:30:00.000Z" })
        .success,
    ).toBe(false);
    expect(
      bookingSchema.safeParse({ companyId: U, kind: "coffee_meeting", start: "tomorrow" }).success,
    ).toBe(false);
  });
});

import { messageSchema } from "./deal";

describe("messageSchema", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("trims and accepts normal text", () => {
    expect(messageSchema.parse({ conversationId: id, body: "  hello  " }).body).toBe("hello");
  });
  it("rejects empty, whitespace-only and oversized bodies", () => {
    expect(messageSchema.safeParse({ conversationId: id, body: "   " }).success).toBe(false);
    expect(messageSchema.safeParse({ conversationId: id, body: "a".repeat(2001) }).success).toBe(
      false,
    );
    expect(messageSchema.safeParse({ conversationId: id, body: "a".repeat(2000) }).success).toBe(
      true,
    );
  });
  it("rejects a bad conversation id", () => {
    expect(messageSchema.safeParse({ conversationId: "x", body: "hi" }).success).toBe(false);
  });
});
