import { describe, expect, it } from "vitest";
import { parsePriceTiers, parseSpecs, productSchema } from "./product";

describe("parsePriceTiers", () => {
  it("parses ascending tiers", () => {
    expect(parsePriceTiers("100: 45.50\n500, 42")).toEqual({
      ok: true,
      value: [
        { min_qty: 100, price_inr: 45.5 },
        { min_qty: 500, price_inr: 42 },
      ],
    });
  });
  it("allows empty", () => {
    expect(parsePriceTiers("")).toEqual({ ok: true, value: [] });
  });
  it("rejects non-increasing, zero, malformed and too many", () => {
    expect(parsePriceTiers("100: 5\n100: 4").ok).toBe(false);
    expect(parsePriceTiers("100: 5\n50: 4").ok).toBe(false);
    expect(parsePriceTiers("0: 5").ok).toBe(false);
    expect(parsePriceTiers("100: 0").ok).toBe(false);
    expect(parsePriceTiers("abc").ok).toBe(false);
    expect(parsePriceTiers(Array.from({ length: 7 }, (_, i) => `${i + 1}: 1`).join("\n")).ok).toBe(
      false,
    );
  });
});

describe("parseSpecs", () => {
  it("parses key: value lines", () => {
    expect(parseSpecs("Material: Kraft\nSize: 30x20: cm")).toEqual({
      ok: true,
      value: { Material: "Kraft", Size: "30x20: cm" },
    });
  });
  it("rejects bad lines", () => {
    expect(parseSpecs("no colon").ok).toBe(false);
    expect(parseSpecs(": value").ok).toBe(false);
    expect(parseSpecs("key:").ok).toBe(false);
  });
});

describe("productSchema", () => {
  const base = { name: "Box", moq: "10" };
  it("coerces and defaults", () => {
    const r = productSchema.parse(base);
    expect(r.moq).toBe(10);
    expect(r.priceTiers).toEqual([]);
    expect(r.imageKeys).toEqual([]);
    expect(r.cataloguePdfKey).toBeNull();
  });
  it("rejects bad moq, name and images", () => {
    expect(productSchema.safeParse({ ...base, moq: "0" }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, name: "x" }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, imageKeys: "not json" }).success).toBe(false);
    expect(
      productSchema.safeParse({ ...base, imageKeys: JSON.stringify(Array(9).fill("k")) }).success,
    ).toBe(false);
  });
});
