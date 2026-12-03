// One-command quality gate used by `npm run predeploy`. Stops at the first failure.
import { spawnSync } from "node:child_process";

const steps = [
  ["lint", "npm", ["run", "lint"]],
  ["typecheck", "npm", ["run", "typecheck"]],
  ["unit tests", "npm", ["test"]],
  ["RLS audit", "node", ["scripts/audit-rls.mjs"]],
  ["secrets scan", "node", ["scripts/scan-secrets.mjs"]],
  ["build", "npm", ["run", "build"]],
];
for (const [name, cmd, args] of steps) {
  console.log(`\n== ${name} ==`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) {
    console.error(`\nPreflight FAILED at: ${name}`);
    process.exit(r.status ?? 1);
  }
}

const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "CRON_SECRET",
];
const missing = required.filter((k) => !process.env[k]);
if (process.env.STORAGE_DRIVER !== "r2") missing.push("STORAGE_DRIVER=r2");
if (process.env.RAZORPAY_KEY_ID && !process.env.RAZORPAY_KEY_ID.startsWith("rzp_test_"))
  missing.push("RAZORPAY_KEY_ID must be a rzp_test_ key");
if (missing.length) {
  console.warn(
    `\nProduction environment is incomplete in THIS shell (set them in your host's dashboard): ${missing.join(", ")}`,
  );
}
console.log("\nPreflight passed.");
