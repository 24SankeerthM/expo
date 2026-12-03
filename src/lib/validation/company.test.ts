import { describe, expect, it } from "vitest";
import { companySchema } from "./company";

const base = { legalName: "Acme Packaging Pvt Ltd" };

describe("companySchema", () => {
  it("accepts valid GSTIN and IEC, uppercasing them", () => {
    const r = companySchema.parse({ ...base, gstin: "27abcde1234f1z5", iec: "abcde12345" });
    expect(r.gstin).toBe("27ABCDE1234F1Z5");
    expect(r.iec).toBe("ABCDE12345");
  });
  it("treats blank ids as null", () => {
    const r = companySchema.parse({ ...base, gstin: "", iec: "" });
    expect(r.gstin).toBeNull();
    expect(r.iec).toBeNull();
  });
  it("rejects malformed ids", () => {
    expect(companySchema.safeParse({ ...base, gstin: "12345", iec: "" }).success).toBe(false);
    expect(companySchema.safeParse({ ...base, gstin: "", iec: "SHORT" }).success).toBe(false);
  });
  it("requires a legal name", () => {
    expect(companySchema.safeParse({ legalName: "A", gstin: "", iec: "" }).success).toBe(false);
  });
});

describe("companySchema factory coordinates", () => {
  const base = { legalName: "Acme Packaging", gstin: "", iec: "" };
  it("accepts a pair, or none", () => {
    expect(
      companySchema.parse({ ...base, factoryLat: "12.9716", factoryLng: "77.5946" }).factoryLat,
    ).toBeCloseTo(12.9716);
    expect(
      companySchema.parse({ ...base, factoryLat: "", factoryLng: "" }).factoryLat,
    ).toBeUndefined();
  });
  it("rejects half pairs and out-of-range values", () => {
    expect(companySchema.safeParse({ ...base, factoryLat: "12.9", factoryLng: "" }).success).toBe(
      false,
    );
    expect(companySchema.safeParse({ ...base, factoryLat: "95", factoryLng: "10" }).success).toBe(
      false,
    );
    expect(companySchema.safeParse({ ...base, factoryLat: "10", factoryLng: "190" }).success).toBe(
      false,
    );
  });
});
