// Seeds 1 admin, 3 exhibitors, 3 buyers (+ a company per exhibitor).
// Usage: npm run seed   (needs SUPABASE_SERVICE_ROLE_KEY and SEED_PASSWORD in .env.local)
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.SEED_PASSWORD;
if (!url || !key || !password) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SEED_PASSWORD in .env.local",
  );
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

const users = [
  { email: "admin@expo.test", role: "admin", name: "Admin" },
  {
    email: "exhibitor1@expo.test",
    role: "exhibitor",
    name: "Ravi Packaging",
    company: {
      legal_name: "Ravi Packaging Pvt Ltd",
      city: "Pune",
      state: "Maharashtra",
      is_manufacturer: true,
      kyb_status: "verified",
    },
  },
  {
    email: "exhibitor2@expo.test",
    role: "exhibitor",
    name: "Bharat EV Parts",
    company: {
      legal_name: "Bharat EV Components LLP",
      city: "Chennai",
      state: "Tamil Nadu",
      is_manufacturer: true,
      kyb_status: "submitted",
    },
  },
  {
    email: "exhibitor3@expo.test",
    role: "exhibitor",
    name: "Sunrise Traders",
    company: {
      legal_name: "Sunrise Industrial Traders",
      city: "Surat",
      state: "Gujarat",
      is_manufacturer: false,
      kyb_status: "pending",
    },
  },
  { email: "buyer1@expo.test", role: "buyer", name: "Asha Buyer" },
  { email: "buyer2@expo.test", role: "buyer", name: "Kiran Buyer" },
  { email: "buyer3@expo.test", role: "buyer", name: "Meera Buyer" },
];

async function findUserId(email) {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
}

for (const u of users) {
  // The signup trigger makes admin -> buyer; we promote explicitly below.
  const meta = { role: u.role === "exhibitor" ? "exhibitor" : "buyer", display_name: u.name };
  let id;
  const { data, error } = await supabase.auth.admin.createUser({
    email: u.email,
    password,
    email_confirm: true,
    user_metadata: meta,
  });
  if (error) {
    id = await findUserId(u.email);
    if (!id) throw error;
  } else {
    id = data.user.id;
  }
  const { error: pErr } = await supabase
    .from("profiles")
    .update({ role: u.role, display_name: u.name })
    .eq("id", id);
  if (pErr) throw pErr;
  if (u.company) {
    const { error: cErr } = await supabase
      .from("companies")
      .upsert({ owner_id: id, country: "India", ...u.company }, { onConflict: "owner_id" });
    if (cErr) throw cErr;
    await seedStall(id, u);
  }
  console.log(`ok  ${u.role.padEnd(9)} ${u.email}`);
}
console.log("Seed complete. All accounts use SEED_PASSWORD.");

async function seedStall(ownerId, u) {
  const { data: company } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", ownerId)
    .single();
  const slug = u.email.split("@")[0].replace("exhibitor", "demo-stall-");
  const { data: stall, error } = await supabase
    .from("stalls")
    .upsert(
      {
        company_id: company.id,
        slug,
        tagline: `${u.name}: quality you can visit`,
        about: "Demo stall created by the seed script.",
        categories: u.email.startsWith("exhibitor1")
          ? ["packaging"]
          : ["ev-components", "machinery"],
        export_ready: u.email !== "exhibitor3@expo.test",
        status: u.email === "exhibitor3@expo.test" ? "draft" : "published",
      },
      { onConflict: "company_id" },
    )
    .select("id")
    .single();
  if (error) throw error;
  const { count } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("stall_id", stall.id);
  if (count === 0) {
    const { error: pErr } = await supabase.from("products").insert([
      {
        stall_id: stall.id,
        name: "Standard Item A",
        moq: 100,
        specs: { Material: "Steel" },
        price_tiers: [
          { min_qty: 100, price_inr: 50 },
          { min_qty: 1000, price_inr: 42 },
        ],
      },
      {
        stall_id: stall.id,
        name: "Premium Item B",
        moq: 50,
        specs: { Finish: "Matte" },
        price_tiers: [{ min_qty: 50, price_inr: 120 }],
      },
    ]);
    if (pErr) throw pErr;
  }
}
