import { describe, expect, it } from "vitest";
import { PAGE_SIZE, parseSearchParams, toQueryString, toRpcArgs } from "./search";

describe("parseSearchParams", () => {
  it("parses all filters", () => {
    const f = parseSearchParams({
      q: " packaging ",
      category: "packaging",
      city: "Peenya",
      type: "manufacturer",
      export: "1",
      verified: "1",
      minMoq: "100",
      maxMoq: "5000",
      page: "3",
    });
    expect(f).toMatchObject({
      q: "packaging",
      category: "packaging",
      city: "Peenya",
      type: "manufacturer",
      exportReady: true,
      verified: true,
      minMoq: 100,
      maxMoq: 5000,
      page: 3,
    });
  });
  it("drops junk instead of throwing", () => {
    const f = parseSearchParams({
      category: "Bad Cat!",
      type: "wholesaler",
      export: "yes",
      minMoq: "-5",
      maxMoq: "abc",
      page: "0",
      q: "x".repeat(300),
    });
    expect(f.category).toBeUndefined();
    expect(f.type).toBeUndefined();
    expect(f.exportReady).toBe(false);
    expect(f.minMoq).toBeUndefined();
    expect(f.maxMoq).toBeUndefined();
    expect(f.page).toBe(1);
    expect(f.q).toBeUndefined();
  });
  it("swaps a reversed MOQ range and caps the page", () => {
    const f = parseSearchParams({ minMoq: "900", maxMoq: "100", page: "99999" });
    expect([f.minMoq, f.maxMoq]).toEqual([100, 900]);
    expect(f.page).toBe(500);
  });
  it("takes the first of repeated params and ignores blanks", () => {
    expect(parseSearchParams({ city: ["Surat", "Pune"], q: "" }).city).toBe("Surat");
    expect(parseSearchParams({ q: "" }).q).toBeUndefined();
  });
});

describe("toRpcArgs", () => {
  it("maps manufacturer/trader and flags to nullable booleans", () => {
    const base = parseSearchParams({});
    expect(toRpcArgs(base).p_manufacturer).toBeNull();
    expect(toRpcArgs(base).p_export_ready).toBeNull();
    expect(
      toRpcArgs(parseSearchParams({ type: "trader", export: "1", verified: "1" })),
    ).toMatchObject({
      p_manufacturer: false,
      p_export_ready: true,
      p_verified: true,
    });
  });
  it("paginates with one extra row", () => {
    const a = toRpcArgs(parseSearchParams({ page: "3" }));
    expect(a.p_limit).toBe(PAGE_SIZE + 1);
    expect(a.p_offset).toBe(2 * PAGE_SIZE);
  });
  it("passes the expo scope", () => {
    expect(toRpcArgs(parseSearchParams({}), "abc").p_expo).toBe("abc");
  });
});

describe("toQueryString", () => {
  it("round-trips filters", () => {
    const f = parseSearchParams({ q: "box", city: "Surat", verified: "1", minMoq: "10" });
    const qs = toQueryString(f, 2);
    expect(qs).toBe("?q=box&city=Surat&verified=1&minMoq=10&page=2");
    const back = parseSearchParams(Object.fromEntries(new URLSearchParams(qs)));
    expect(back).toMatchObject({ q: "box", city: "Surat", verified: true, minMoq: 10, page: 2 });
  });
  it("is empty with no filters on page 1", () => {
    expect(toQueryString(parseSearchParams({}), 1)).toBe("");
  });
});
