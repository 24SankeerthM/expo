"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { keyBelongsTo } from "@/lib/storage/rules";
import { companySchema } from "@/lib/validation/company";
import { productSchema } from "@/lib/validation/product";
import { stallSchema } from "@/lib/validation/stall";

async function requireExhibitor() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").single();
  if (profile?.role !== "exhibitor") redirect("/login");
  return { supabase, userId: data.user.id };
}

async function myCompanyId(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", userId)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

export async function saveCompany(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, userId } = await requireExhibitor();
  const parsed = companySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const c = parsed.data;
  const row = {
    legal_name: c.legalName,
    city: c.city,
    state: c.state,
    country: c.country,
    gstin: c.gstin,
    iec: c.iec,
    is_manufacturer: c.isManufacturer,
    factory_lat: c.factoryLat ?? null,
    factory_lng: c.factoryLng ?? null,
  };
  const existing = await myCompanyId(supabase, userId);
  const { error } = existing
    ? await supabase.from("companies").update(row).eq("id", existing)
    : await supabase.from("companies").insert({ ...row, owner_id: userId });
  if (error) return { error: "Could not save company" };
  return { message: "Company saved" };
}

export async function saveStall(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, userId } = await requireExhibitor();
  const companyId = await myCompanyId(supabase, userId);
  if (!companyId) return { error: "Create your company profile first" };

  const parsed = stallSchema.safeParse({
    ...Object.fromEntries(formData),
    categories: formData.getAll("categories").map(String),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const s = parsed.data;

  const { data: known } = await supabase.from("categories").select("slug");
  const valid = new Set((known ?? []).map((k) => k.slug as string));
  if (s.categories.some((c) => !valid.has(c))) return { error: "Unknown category" };

  const row = {
    slug: s.slug,
    tagline: s.tagline,
    about: s.about,
    categories: s.categories,
    capacity: s.capacity ?? null,
    export_ready: s.exportReady,
    domestic_ready: s.domesticReady,
  };
  const { data: existing } = await supabase
    .from("stalls")
    .select("id")
    .eq("company_id", companyId)
    .maybeSingle();
  const { error } = existing
    ? await supabase.from("stalls").update(row).eq("id", existing.id)
    : await supabase.from("stalls").insert({ ...row, company_id: companyId });
  if (error)
    return { error: error.code === "23505" ? "That stall URL is taken" : "Could not save stall" };
  return { message: "Stall saved" };
}

export async function setPublished(formData: FormData) {
  const { supabase, userId } = await requireExhibitor();
  const companyId = await myCompanyId(supabase, userId);
  if (!companyId) return;
  const publish = formData.get("publish") === "true";
  await supabase
    .from("stalls")
    .update({ status: publish ? "published" : "draft" })
    .eq("company_id", companyId);
  redirect("/exhibitor/stall");
}

async function myStallId(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const companyId = await myCompanyId(supabase, userId);
  if (!companyId) return null;
  const { data } = await supabase
    .from("stalls")
    .select("id")
    .eq("company_id", companyId)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

export async function saveProduct(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, userId } = await requireExhibitor();
  const stallId = await myStallId(supabase, userId);
  if (!stallId) return { error: "Create your stall first" };

  const parsed = productSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  if (p.imageKeys.some((k) => !keyBelongsTo(userId, k))) return { error: "Invalid image" };
  if (p.cataloguePdfKey && !keyBelongsTo(userId, p.cataloguePdfKey))
    return { error: "Invalid PDF" };

  const row = {
    name: p.name,
    description: p.description,
    moq: p.moq,
    specs: p.specs,
    price_tiers: p.priceTiers,
    catalogue_pdf_key: p.cataloguePdfKey,
  };
  const id = String(formData.get("id") ?? "");
  let productId = id;
  if (id) {
    const { error } = await supabase
      .from("products")
      .update(row)
      .eq("id", id)
      .eq("stall_id", stallId);
    if (error) return { error: "Could not save product" };
    await supabase.from("product_images").delete().eq("product_id", id);
  } else {
    const { data, error } = await supabase
      .from("products")
      .insert({ ...row, stall_id: stallId })
      .select("id")
      .single();
    if (error)
      return {
        error: error.message.includes("limit")
          ? "Product limit reached for your plan"
          : "Could not save product",
      };
    productId = data.id;
  }
  if (p.imageKeys.length) {
    const { error } = await supabase.from("product_images").insert(
      p.imageKeys.map((storage_key, sort_order) => ({
        product_id: productId,
        storage_key,
        sort_order,
      })),
    );
    if (error) return { error: "Could not save images" };
  }
  redirect("/exhibitor/stall/products");
}

export async function deleteProduct(formData: FormData) {
  const { supabase, userId } = await requireExhibitor();
  const stallId = await myStallId(supabase, userId);
  const id = String(formData.get("id") ?? "");
  if (stallId && id) await supabase.from("products").delete().eq("id", id).eq("stall_id", stallId);
  redirect("/exhibitor/stall/products");
}
