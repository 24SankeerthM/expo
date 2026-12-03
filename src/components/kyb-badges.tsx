import { badgesFor, type BusinessType } from "@/lib/kyb/tiers";

const TONE = {
  good: "bg-green-100 text-green-900",
  info: "bg-blue-100 text-blue-900",
  muted: "bg-muted text-muted-foreground",
} as const;

export function KybBadges(props: {
  tier: number;
  businessType: string;
  claimsManufacturer: boolean;
  exportReady: boolean;
  iecVerified: boolean;
}) {
  const list = badgesFor({ ...props, businessType: props.businessType as BusinessType });
  return (
    <>
      {list.map((b) => (
        <span key={b.label} className={`rounded-full px-2 py-0.5 text-xs ${TONE[b.tone]}`}>
          {b.label}
        </span>
      ))}
    </>
  );
}
