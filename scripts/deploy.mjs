// `npm run deploy`: preflight, push database migrations, deploy to Vercel (production).
// Needs the Supabase CLI (linked project) and the Vercel CLI (logged in and linked). Pass --skip-db to skip migrations.
import { spawnSync } from "node:child_process";

const run = (cmd, args) => {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) {
    console.error(`Deploy stopped: ${cmd} ${args[0]} failed`);
    process.exit(r.status ?? 1);
  }
};

run("node", ["scripts/preflight.mjs"]);
if (!process.argv.includes("--skip-db")) run("npx", ["supabase", "db", "push"]);
run("npx", ["vercel", "deploy", "--prod"]);
console.log("\nDeployed. Now follow the post-deploy checks in docs/PRODUCTION.md.");
