/** TypeScript mirror of public.kyb_tier_for(). The database is the authority; this powers UI and tests. */
export type KybFacts = {
  emailConfirmed: boolean;
  gstinCheckPassed: boolean;
  iecValid: boolean;
  approvedKinds: string[]; // kinds of approved documents
  siteReviewApproved: boolean;
  tierCap: number;
};

export type KybTier = 0 | 1 | 2 | 3;

export function computeTier(f: KybFacts): KybTier {
  if (!f.gstinCheckPassed || !f.emailConfirmed) return 0;
  let t: KybTier = 1;
  const has = (k: string) => f.approvedKinds.includes(k);
  if (f.iecValid && has("iec_certificate") && (has("gst_certificate") || has("incorporation"))) {
    t = 2;
    if (f.siteReviewApproved) t = 3;
  }
  return Math.min(t, f.tierCap) as KybTier;
}

export const TIER_LABEL: Record<KybTier, string> = {
  0: "Email verified",
  1: "GSTIN verified",
  2: "Documents verified",
  3: "Factory verified",
};

export const isVerified = (tier: number) => tier >= 2;

export type BusinessType = "unverified" | "manufacturer" | "trader";

/** Badge set shown on stalls, cards and search results. */
export function badgesFor(p: {
  tier: number;
  businessType: BusinessType;
  claimsManufacturer: boolean;
  exportReady: boolean;
  iecVerified: boolean;
}): { label: string; tone: "good" | "info" | "muted" }[] {
  const out: { label: string; tone: "good" | "info" | "muted" }[] = [];
  if (p.tier >= 3) out.push({ label: "Verified factory", tone: "good" });
  else if (p.tier >= 2) out.push({ label: "Verified", tone: "good" });
  else if (p.tier === 1) out.push({ label: "GSTIN verified", tone: "info" });
  if (p.businessType === "manufacturer") out.push({ label: "Manufacturer", tone: "good" });
  else if (p.businessType === "trader") out.push({ label: "Trader", tone: "info" });
  else
    out.push({
      label: p.claimsManufacturer ? "Manufacturer (unverified)" : "Trader (unverified)",
      tone: "muted",
    });
  if (p.exportReady && p.iecVerified) out.push({ label: "Export ready", tone: "good" });
  else if (p.exportReady) out.push({ label: "Export ready (unverified)", tone: "muted" });
  return out;
}
