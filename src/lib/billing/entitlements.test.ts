import { describe, expect, it } from "vitest";
import {
  PLANS,
  allowed,
  billingOn,
  entitlement,
  leadUnlockAllowed,
  showUpgradeUi,
  sponsoredActive,
  withinLimit,
} from "./entitlements";

const off = { billing_enabled: false, exhibitor_plans: false };
const on = { billing_enabled: true, exhibitor_plans: true };

describe("entitlements", () => {
  it("plans cost what the spec says", () => {
    expect([PLANS.free.priceInr, PLANS.growth.priceInr, PLANS.pro.priceInr]).toEqual([
      0, 2999, 7999,
    ]);
  });
  it("everything is unlimited while billing is off", () => {
    expect(entitlement(off, "free", "products_limit")).toBe(-1);
    expect(allowed(off, "free", "analytics")).toBe(true);
    expect(withinLimit(off, "free", "products_limit", 10_000)).toBe(true);
  });
  it("needs both switches", () => {
    expect(billingOn({ billing_enabled: true })).toBe(false);
    expect(billingOn({ exhibitor_plans: true })).toBe(false);
    expect(billingOn(on)).toBe(true);
  });
  it("applies plan limits once billing is on", () => {
    expect(allowed(on, "free", "analytics")).toBe(false);
    expect(allowed(on, "growth", "analytics")).toBe(true);
    expect(withinLimit(on, "free", "products_limit", 4)).toBe(true);
    expect(withinLimit(on, "free", "products_limit", 5)).toBe(false);
    expect(withinLimit(on, "pro", "products_limit", 100000)).toBe(true);
    expect(entitlement(on, null, "products_limit")).toBe(5);
  });
  it("hides upgrade UI unless billing is on", () => {
    expect(showUpgradeUi(off)).toBe(false);
    expect(showUpgradeUi({ billing_enabled: true })).toBe(false);
    expect(showUpgradeUi(on)).toBe(true);
  });
  it("never blocks lead unlocks while the paid flag is off", () => {
    expect(leadUnlockAllowed(on, "free", 999)).toBe(true);
    expect(leadUnlockAllowed({ ...on, paid_lead_unlocks: true }, "free", 0)).toBe(false);
    expect(leadUnlockAllowed({ ...on, paid_lead_unlocks: true }, "growth", 9)).toBe(true);
    expect(leadUnlockAllowed({ ...on, paid_lead_unlocks: true }, "growth", 10)).toBe(false);
  });
  it("sponsored placements need the flag and the date window", () => {
    const p = { enabled: true, startsAt: new Date("2026-12-01"), endsAt: new Date("2026-12-31") };
    const now = new Date("2026-12-10");
    expect(sponsoredActive({ sponsored_placements: false }, p, now)).toBe(false);
    expect(sponsoredActive({ sponsored_placements: true }, p, now)).toBe(true);
    expect(sponsoredActive({ sponsored_placements: true }, p, new Date("2027-01-01"))).toBe(false);
    expect(sponsoredActive({ sponsored_placements: true }, { ...p, enabled: false }, now)).toBe(
      false,
    );
  });
});
