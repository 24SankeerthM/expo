// Cheap secrets scan over tracked-looking source files. Usage: node scripts/scan-secrets.mjs (exit 1 on a hit)
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SKIP = new Set([
  "node_modules",
  ".next",
  ".git",
  ".uploads",
  "test-results",
  "playwright-report",
]);
const PATTERNS = [
  ["Stripe/Razorpay live key", /\brzp_live_[A-Za-z0-9]{8,}/],
  ["Razorpay test key id (hard-coded)", /\brzp_test_[A-Za-z0-9]{10,}/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Private key block", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["Supabase service role JWT", /eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/],
  ["Resend key", /\bre_[A-Za-z0-9]{20,}/],
  [
    "Hard-coded secret assignment",
    /(?:SECRET|PASSWORD|TOKEN)\s*[:=]\s*["'][A-Za-z0-9+/_-]{16,}["']/,
  ],
];
const hits = [];
function walk(d) {
  for (const n of readdirSync(d)) {
    if (SKIP.has(n)) continue;
    const p = path.join(d, n);
    const s = statSync(p);
    if (s.isDirectory()) walk(p);
    else if (
      s.size < 1_000_000 &&
      !/\.(png|jpg|jpeg|gif|webp|ico|mp4|webm|lock)$/i.test(n) &&
      n !== "package-lock.json"
    ) {
      if (/^\.env(\.|$)/.test(n) && n !== ".env.example") {
        hits.push([p, "env file present (must be untracked)"]);
        continue;
      }
      const text = readFileSync(p, "utf8");
      for (const [label, re] of PATTERNS) if (re.test(text)) hits.push([p, label]);
    }
  }
}
walk(".");
const real = hits.filter(([, l]) => !l.startsWith("env file"));
for (const [file, l] of hits)
  console.error(`${l.startsWith("env file") ? "WARN" : "FAIL"}: ${file}: ${l}`);
console.log(hits.length ? `${hits.length} finding(s)` : "No secrets found");
process.exit(real.length ? 1 : 0);
