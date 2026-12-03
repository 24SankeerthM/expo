import { describe, expect, it } from "vitest";
import { expoSchema, pavilionSchema } from "./expo";

const ok = {
  title: "Packaging Expo",
  slug: "Packaging-Expo",
  startsAt: "2026-12-10T10:00",
  endsAt: "2026-12-12T18:00",
};

describe("expoSchema", () => {
  it("converts IST dates and normalises slug", () => {
    const r = expoSchema.parse(ok);
    expect(r.slug).toBe("packaging-expo");
    expect(r.startsAt).toBe("2026-12-10T04:30:00.000Z");
    expect(r.bannerKey).toBeNull();
  });
  it("rejects end before or equal to start", () => {
    expect(expoSchema.safeParse({ ...ok, endsAt: "2026-12-10T10:00" }).success).toBe(false);
    expect(expoSchema.safeParse({ ...ok, endsAt: "2026-12-09T10:00" }).success).toBe(false);
  });
  it("rejects bad dates and slugs", () => {
    expect(expoSchema.safeParse({ ...ok, startsAt: "tomorrow" }).success).toBe(false);
    expect(expoSchema.safeParse({ ...ok, slug: "Bad Slug" }).success).toBe(false);
  });
});

describe("pavilionSchema", () => {
  it("needs a name", () => {
    expect(pavilionSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(pavilionSchema.safeParse({ name: "Food Packaging" }).success).toBe(true);
  });
});
