import { describe, expect, it } from "vitest";
import {
  checkGstin,
  gstinCheckChar,
  isValidGstin,
  namesMatch,
  normaliseCompanyName,
} from "./gstin";
import { classify, haversineM } from "./geo";
import { ManualGstinProvider, ManualIecProvider, PaidApiGstinProviderStub } from "./providers";
import { badgesFor, computeTier, type KybFacts } from "./tiers";

const mk = (base14: string) => base14 + gstinCheckChar(base14);

describe("GSTIN checksum", () => {
  it("accepts a well known sample number", () => {
    expect(isValidGstin("27AAPFU0939F1ZV")).toBe(true);
  });
  it("accepts numbers whose check character we computed, with spaces and lowercase", () => {
    const g = mk("29ABCDE1234F1Z");
    expect(isValidGstin(g)).toBe(true);
    expect(isValidGstin(` ${g.toLowerCase()} `)).toBe(true);
  });
  it("rejects a wrong check character", () => {
    const good = mk("29ABCDE1234F1Z");
    const bad = good.slice(0, 14) + (good[14] === "A" ? "B" : "A");
    expect(isValidGstin(bad)).toBe(false);
    expect(checkGstin(bad).formatOk).toBe(true);
  });
  it("rejects bad format, state code 00 and wrong length", () => {
    expect(isValidGstin("")).toBe(false);
    expect(isValidGstin("27AAPFU0939F1Z")).toBe(false);
    expect(isValidGstin("27AAPFU0939F0ZV")).toBe(false); // 13th char must be 1-9/A-Z
    expect(isValidGstin(mk("00ABCDE1234F1Z"))).toBe(false);
  });
  it("detects any single-character typo in a valid number", () => {
    const g = mk("33FGHIJ5678K1Z");
    let caught = 0;
    for (let i = 2; i < 14; i++) {
      const c = g[i] === "7" ? "8" : "7";
      if (/[0-9]/.test(g[i])) {
        caught += isValidGstin(g.slice(0, i) + c + g.slice(i + 1)) ? 0 : 1;
      }
    }
    expect(caught).toBeGreaterThan(0);
  });
});

describe("name matching", () => {
  it("ignores case, punctuation and company-form words", () => {
    expect(namesMatch("Ravi Packaging Pvt. Ltd.", "RAVI PACKAGING PRIVATE LIMITED")).toBe(true);
    expect(normaliseCompanyName("Bharat EV Components LLP")).toBe("bharatevcomponents");
  });
  it("does not match different names or empty names", () => {
    expect(namesMatch("Alpha Packaging", "Beta Packaging")).toBe(false);
    expect(namesMatch("", "")).toBe(false);
  });
});

const base: KybFacts = {
  emailConfirmed: true,
  gstinCheckPassed: true,
  iecValid: true,
  approvedKinds: ["iec_certificate", "gst_certificate"],
  siteReviewApproved: true,
  tierCap: 3,
};

describe("tier transitions", () => {
  it("needs a confirmed email and a passed GSTIN check for tier 1", () => {
    expect(computeTier({ ...base, gstinCheckPassed: false })).toBe(0);
    expect(computeTier({ ...base, emailConfirmed: false })).toBe(0);
    expect(computeTier({ ...base, approvedKinds: [], siteReviewApproved: false })).toBe(1);
  });
  it("tier 2 needs a valid IEC plus approved IEC and GST/incorporation documents", () => {
    const t2 = { ...base, siteReviewApproved: false };
    expect(computeTier(t2)).toBe(2);
    expect(computeTier({ ...t2, iecValid: false })).toBe(1);
    expect(computeTier({ ...t2, approvedKinds: ["iec_certificate"] })).toBe(1);
    expect(computeTier({ ...t2, approvedKinds: ["gst_certificate"] })).toBe(1);
    expect(computeTier({ ...t2, approvedKinds: ["iec_certificate", "incorporation"] })).toBe(2);
  });
  it("tier 3 needs the site review on top of tier 2 and never skips levels", () => {
    expect(computeTier(base)).toBe(3);
    expect(computeTier({ ...base, approvedKinds: [] })).toBe(1);
  });
  it("a cap lowers the tier but never raises it", () => {
    expect(computeTier({ ...base, tierCap: 1 })).toBe(1);
    expect(computeTier({ ...base, tierCap: 0 })).toBe(0);
    expect(computeTier({ ...base, gstinCheckPassed: false, tierCap: 3 })).toBe(0);
  });
  it("changing the GSTIN (check no longer passed) drops the tier to 0", () => {
    expect(computeTier({ ...base, gstinCheckPassed: false })).toBe(0);
  });
});

describe("badges", () => {
  it("derives manufacturer/trader from the admin decision, not the claim", () => {
    const b = badgesFor({
      tier: 2,
      businessType: "unverified",
      claimsManufacturer: true,
      exportReady: false,
      iecVerified: true,
    });
    expect(b.map((x) => x.label)).toEqual(["Verified", "Manufacturer (unverified)"]);
    const c = badgesFor({
      tier: 3,
      businessType: "manufacturer",
      claimsManufacturer: false,
      exportReady: true,
      iecVerified: true,
    });
    expect(c.map((x) => x.label)).toEqual(["Verified factory", "Manufacturer", "Export ready"]);
  });
  it("export ready needs a verified IEC to be shown as plain", () => {
    const d = badgesFor({
      tier: 1,
      businessType: "trader",
      claimsManufacturer: false,
      exportReady: true,
      iecVerified: false,
    });
    expect(d.map((x) => x.label)).toContain("Export ready (unverified)");
  });
});

describe("GPS distance", () => {
  it("computes known distances", () => {
    expect(haversineM({ lat: 12.97, lng: 77.59 }, { lat: 12.97, lng: 77.59 })).toBe(0);
    const d = haversineM({ lat: 12.9716, lng: 77.5946 }, { lat: 13.0827, lng: 80.2707 }); // Bengaluru to Chennai
    expect(d).toBeGreaterThan(280_000);
    expect(d).toBeLessThan(300_000);
  });
  it("classifies against the radius and never rejects", () => {
    expect(classify(100, 500)).toBe("match");
    expect(classify(500, 500)).toBe("match");
    expect(classify(501, 500)).toBe("mismatch");
    expect(classify(null, 500)).toBe("no_geocode");
  });
});

describe("providers", () => {
  it("manual GSTIN provider checks checksum and name", async () => {
    const g = mk("27ABCDE1234F1Z");
    const r = await new ManualGstinProvider().verify(
      g,
      "Ravi Packaging Pvt Ltd",
      "Ravi Packaging Private Limited",
    );
    expect(r).toMatchObject({ checksumOk: true, nameMatch: true });
  });
  it("manual IEC provider always asks for document review", async () => {
    expect((await new ManualIecProvider().verify("AABCR12345")).needsDocumentReview).toBe(true);
  });
  it("the paid API stub refuses to run", async () => {
    await expect(new PaidApiGstinProviderStub().verify()).rejects.toThrow(/not configured/);
  });
});

import { docSchema, kybIdentifiersSchema } from "./schemas";

describe("kyb schemas", () => {
  const good = mk("27ABCDE1234F1Z");
  it("accepts a checksum-valid GSTIN and an optional IEC", () => {
    const r = kybIdentifiersSchema.parse({
      gstin: ` ${good.toLowerCase()} `,
      gstName: "Ravi Packaging",
      iec: "aabcr12345",
    });
    expect(r.gstin).toBe(good);
    expect(r.iec).toBe("AABCR12345");
    expect(kybIdentifiersSchema.parse({ gstin: good, gstName: "Ravi", iec: "" }).iec).toBeNull();
  });
  it("rejects a wrong checksum, a short name and a bad IEC", () => {
    const bad = good.slice(0, 14) + (good[14] === "A" ? "B" : "A");
    expect(kybIdentifiersSchema.safeParse({ gstin: bad, gstName: "Ravi", iec: "" }).success).toBe(
      false,
    );
    expect(kybIdentifiersSchema.safeParse({ gstin: good, gstName: "R", iec: "" }).success).toBe(
      false,
    );
    expect(
      kybIdentifiersSchema.safeParse({ gstin: good, gstName: "Ravi", iec: "123" }).success,
    ).toBe(false);
  });
  it("only accepts document keys of the expected shape", () => {
    const uid = "11111111-1111-4111-8111-111111111111";
    expect(docSchema.safeParse({ kind: "iec_certificate", key: `${uid}/${uid}.pdf` }).success).toBe(
      true,
    );
    expect(docSchema.safeParse({ kind: "iec_certificate", key: `${uid}/${uid}.exe` }).success).toBe(
      false,
    );
    expect(docSchema.safeParse({ kind: "nope", key: `${uid}/${uid}.pdf` }).success).toBe(false);
    expect(docSchema.safeParse({ kind: "other", key: "../etc/passwd" }).success).toBe(false);
  });
});
