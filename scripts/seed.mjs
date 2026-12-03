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
    await seedKyb(id, u);
    await seedStall(id, u);
  }
  console.log(`ok  ${u.role.padEnd(9)} ${u.email}`);
}
console.log("Seed complete. All accounts use SEED_PASSWORD.");

// GSTIN check digit (mod 36), same algorithm as public.gstin_valid().
function gstin14to15(base) {
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const prod = chars.indexOf(base[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  return base + chars[(36 - (sum % 36)) % 36];
}

// Gives the demo exhibitors real KYB facts: ex1 reaches tier 2 through the same rules as production, ex2 tier 1.
async function seedKyb(ownerId, u) {
  const level = { "exhibitor1@expo.test": 2, "exhibitor2@expo.test": 1 }[u.email] ?? 0;
  if (!level) return;
  const gstin = gstin14to15(level === 2 ? "27ABCDE1234F1Z" : "33FGHIJ5678K1Z");
  const { data: company } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", ownerId)
    .single();
  const patch = { gstin, gst_registered_name: u.company.legal_name, gstin_check_passed: true };
  if (level === 2) patch.iec = "AABCR12345";
  await supabase.from("companies").update(patch).eq("id", company.id);
  if (level === 2) {
    await supabase.from("kyb_documents").delete().eq("company_id", company.id);
    for (const kind of ["gst_certificate", "iec_certificate"]) {
      await supabase.from("kyb_documents").insert({
        company_id: company.id,
        kind,
        status: "approved",
        storage_key: `${ownerId}/${crypto.randomUUID()}.pdf`,
        reviewed_at: new Date().toISOString(),
      });
    }
    await supabase
      .from("companies")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", company.id);
  }
}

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

// ---- Phase 4: expos, pavilions, placements, one live stall ----
async function seedExpos() {
  const day = 24 * 3600 * 1000;
  const now = Date.now();
  const defs = [
    {
      slug: "packaging-machinery-expo",
      title: "Packaging & Machinery Expo",
      theme: "Packaging",
      starts: now - day,
      ends: now + 7 * day,
      pavilions: ["Packaging", "Machinery"],
    },
    {
      slug: "ev-industrial-components-fair",
      title: "EV & Industrial Components Fair",
      theme: "EV",
      starts: now + 30 * day,
      ends: now + 33 * day,
      pavilions: ["EV Components"],
    },
  ];
  const ids = {};
  for (const d of defs) {
    const { data: expo, error } = await supabase
      .from("expos")
      .upsert(
        {
          slug: d.slug,
          title: d.title,
          theme: d.theme,
          starts_at: new Date(d.starts).toISOString(),
          ends_at: new Date(d.ends).toISOString(),
        },
        { onConflict: "slug" },
      )
      .select("id")
      .single();
    if (error) throw error;
    for (const [i, name] of d.pavilions.entries()) {
      const { data: existing } = await supabase
        .from("pavilions")
        .select("id")
        .eq("expo_id", expo.id)
        .eq("name", name)
        .maybeSingle();
      let pid = existing?.id;
      if (!pid) {
        const { data: p, error: pe } = await supabase
          .from("pavilions")
          .insert({ expo_id: expo.id, name, sort_order: i })
          .select("id")
          .single();
        if (pe) throw pe;
        pid = p.id;
      }
      ids[`${d.slug}:${name}`] = pid;
    }
    ids[d.slug] = expo.id;
  }
  const place = [
    ["demo-stall-1", "packaging-machinery-expo", "Packaging"],
    ["demo-stall-2", "packaging-machinery-expo", "Machinery"],
  ];
  for (const [slug, expoSlug, pav] of place) {
    const { data: stall } = await supabase
      .from("stalls")
      .select("id, status")
      .eq("slug", slug)
      .maybeSingle();
    if (!stall || stall.status !== "published") continue;
    await supabase
      .from("expo_stalls")
      .upsert({ expo_id: ids[expoSlug], stall_id: stall.id }, { onConflict: "expo_id,stall_id" });
    await supabase
      .from("expo_stalls")
      .update({ status: "approved", pavilion_id: ids[`${expoSlug}:${pav}`] })
      .eq("expo_id", ids[expoSlug])
      .eq("stall_id", stall.id);
  }
  const { data: s1 } = await supabase
    .from("stalls")
    .select("id")
    .eq("slug", "demo-stall-1")
    .maybeSingle();
  if (s1)
    await supabase
      .from("stall_presence")
      .upsert(
        { stall_id: s1.id, is_live_now: true, last_seen: new Date().toISOString() },
        { onConflict: "stall_id" },
      );
  console.log("ok  expos, pavilions, placements (demo-stall-1 is live for 5 minutes)");
}
await seedExpos();
