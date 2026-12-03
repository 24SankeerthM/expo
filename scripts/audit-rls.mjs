// Static audit of supabase/migrations: every table has RLS, every SECURITY DEFINER function pins search_path.
// Usage: node scripts/audit-rls.mjs [--table]   (exit 1 on a failure)
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const dir = "supabase/migrations";
const sql = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(dir, f), "utf8"))
  .join("\n");
const clean = sql.replace(/--.*$/gm, "");

const tables = [...clean.matchAll(/create table (?:if not exists )?public\.(\w+)/gi)].map(
  (m) => m[1],
);
const rls = new Set(
  [...clean.matchAll(/alter table public\.(\w+) enable row level security/gi)].map((m) => m[1]),
);
const policies = {};
for (const m of clean.matchAll(/create policy \w+ on public\.(\w+)/gi))
  policies[m[1]] = (policies[m[1]] ?? 0) + 1;

let failed = false;
const rows = tables.map((t) => ({ table: t, rls: rls.has(t), policies: policies[t] ?? 0 }));
for (const r of rows) {
  if (!r.rls) {
    console.error(`FAIL: public.${r.table} has no row level security`);
    failed = true;
  }
}
const denyAll = rows.filter((r) => r.rls && r.policies === 0).map((r) => r.table);

// definer functions
const fns = [
  ...clean.matchAll(/create (?:or replace )?function public\.(\w+)\s*\(([\s\S]*?)\$\$/gi),
];
const weak = [];
for (const m of fns) {
  const head = m[0];
  if (/security definer/i.test(head) && !/set search_path/i.test(head)) weak.push(m[1]);
}
for (const f of weak) {
  console.error(`FAIL: SECURITY DEFINER function ${f} has no fixed search_path`);
  failed = true;
}

if (process.argv.includes("--table")) console.table(rows);
console.log(
  `${tables.length} tables, ${rows.filter((r) => r.rls).length} with RLS, ${fns.length} functions, ${weak.length} definer functions without search_path`,
);
console.log(
  `RLS on with no policy (deny-all to clients, written only by definer functions or service role): ${denyAll.join(", ") || "none"}`,
);
process.exit(failed ? 1 : 0);
