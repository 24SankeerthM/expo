import Link from "next/link";

const links: [string, string][] = [
  ["/legal/terms", "Terms"],
  ["/legal/privacy", "Privacy"],
  ["/legal/refund-escrow", "Refund and escrow"],
  ["/legal/grievance", "Grievance officer"],
];

export function SiteFooter() {
  return (
    <footer className="text-muted-foreground border-t py-6 text-center text-sm">
      <nav aria-label="Legal" className="mb-2 flex flex-wrap justify-center gap-4">
        {links.map(([href, label]) => (
          <Link key={href} href={href} className="underline-offset-2 hover:underline">
            {label}
          </Link>
        ))}
      </nav>
      � Video Expo. Free for buyers.
    </footer>
  );
}
