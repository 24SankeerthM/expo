import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static guard: exhibitor-side code may never read buyer-PII tables directly. Exhibitors must use the
// exhibitor_* views (which hide identity until consent). This is a second line of defence behind RLS.
const FORBIDDEN_TABLES = [
  "buyer_profiles",
  "buyer_consents",
  "rfqs",
  "visit_bookings",
  "sample_orders",
  "card_exchanges",
  "escrow_orders",
  "conversations",
  "messages",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

describe("exhibitor code never reads buyer tables directly", () => {
  const files = walk(path.join(process.cwd(), "src", "app", "exhibitor"));
  it("has files to check", () => expect(files.length).toBeGreaterThan(3));
  for (const table of FORBIDDEN_TABLES) {
    it(`does not query ${table}`, () => {
      const offenders = files.filter((f) =>
        new RegExp(`from\\(\\s*["'\`]${table}["'\`]`).test(readFileSync(f, "utf8")),
      );
      expect(offenders).toEqual([]);
    });
  }
  it("does not select buyer identity columns off the base tables", () => {
    const offenders = files.filter((f) =>
      /\.from\(["']profiles["']\)[\s\S]{0,80}display_name/.test(readFileSync(f, "utf8")),
    );
    expect(offenders.filter((f) => !f.includes("dashboard"))).toEqual([]);
  });
});
