import { describe, expect, it } from "vitest";
import { slugify, stallSchema } from "./stall";

describe("stallSchema", () => {
  it("normalises slug and checkboxes", () => {
    const r = stallSchema.parse({
      slug: " Ravi-Packaging ",
      exportReady: "on",
      domesticReady: undefined,
    });
    expect(r.slug).toBe("ravi-packaging");
    expect(r.exportReady).toBe(true);
    expect(r.domesticReady).toBe(false);
  });
  it("rejects bad slugs, long taglines and too many categories", () => {
    expect(stallSchema.safeParse({ slug: "Bad Slug!" }).success).toBe(false);
    expect(stallSchema.safeParse({ slug: "ab" }).success).toBe(false);
    expect(stallSchema.safeParse({ slug: "good-slug", tagline: "x".repeat(161) }).success).toBe(
      false,
    );
    expect(
      stallSchema.safeParse({ slug: "good-slug", categories: ["a", "b", "c", "d", "e", "f"] })
        .success,
    ).toBe(false);
  });
  it("handles optional capacity", () => {
    expect(stallSchema.parse({ slug: "good-slug", capacity: "" }).capacity).toBeUndefined();
    expect(stallSchema.parse({ slug: "good-slug", capacity: "500" }).capacity).toBe(500);
    expect(stallSchema.safeParse({ slug: "good-slug", capacity: "-1" }).success).toBe(false);
  });
});

describe("slugify", () => {
  it("makes url-safe slugs", () => {
    expect(slugify("Ravi Packaging Pvt. Ltd.")).toBe("ravi-packaging-pvt-ltd");
  });
});
