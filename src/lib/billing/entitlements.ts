// TypeScript mirror of the SQL company_entitlement() / billing_on(). The database is the authority;
// this decides what the UI shows. With billing off, everything is unlimited and no upgrade UI appears.

export type PlanCode = "free" | "growth" | "pro";
export type EntitlementKey =
  "products_limit" | "analytics" | "verified_badge" | "lead_unlocks_per_month";
export type Flags = Partial<Record<string, boolean>>;

export const UNLIMITED = -1;

export const PLANS: Record<
  PlanCode,
  { name: string; priceInr: number; entitlements: Record<EntitlementKey, number> }
> = {
  free: {
    name: "Free",
    priceInr: 0,
    entitlements: { products_limit: 5, analytics: 0, verified_badge: 0, lead_unlocks_per_month: 0 },
  },
  growth: {
    name: "Growth",
    priceInr: 2999,
    entitlements: {
      products_limit: 50,
      analytics: 1,
      verified_badge: 1,
      lead_unlocks_per_month: 10,
    },
  },
  pro: {
    name: "Pro",
    priceInr: 7999,
    entitlements: {
      products_limit: UNLIMITED,
      analytics: 1,
      verified_badge: 1,
      lead_unlocks_per_month: 50,
    },
  },
};

export const billingOn = (f: Flags) => f.billing_enabled === true && f.exhibitor_plans === true;

export function entitlement(
  flags: Flags,
  plan: PlanCode | null | undefined,
  key: EntitlementKey,
): number {
  if (!billingOn(flags)) return UNLIMITED;
  return PLANS[plan ?? "free"].entitlements[key];
}

export const allowed = (flags: Flags, plan: PlanCode | null | undefined, key: EntitlementKey) =>
  entitlement(flags, plan, key) !== 0;

/** True when adding one more item would stay inside the limit. */
export function withinLimit(
  flags: Flags,
  plan: PlanCode | null | undefined,
  key: EntitlementKey,
  used: number,
) {
  const limit = entitlement(flags, plan, key);
  return limit === UNLIMITED || used < limit;
}

/** Upgrade buttons, pricing tables and "locked" hints may only render when billing is on. */
export const showUpgradeUi = (f: Flags) => billingOn(f);

export const sponsoredActive = (
  f: Flags,
  p: { enabled: boolean; startsAt: Date; endsAt: Date },
  now: Date,
) => f.sponsored_placements === true && p.enabled && now >= p.startsAt && now < p.endsAt;

export function leadUnlockAllowed(
  flags: Flags,
  plan: PlanCode | null | undefined,
  usedThisMonth: number,
) {
  if (!(flags.paid_lead_unlocks === true && billingOn(flags))) return true; // free: counted, never blocked
  return withinLimit(flags, plan, "lead_unlocks_per_month", usedThisMonth);
}
