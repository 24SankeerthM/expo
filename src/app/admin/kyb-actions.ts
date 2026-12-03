"use server";

import { done, requireRole } from "@/lib/action-helpers";
import { classify, defaultGeocoder, haversineM } from "@/lib/kyb/geo";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const back = (id: string) => `/admin/kyb/${id}`;

export async function reviewDocument(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const company = s(formData, "companyId");
  const approve = s(formData, "decision") === "approve";
  const { error } = await supabase.rpc("kyb_review_document", {
    p_doc: s(formData, "docId"),
    p_approve: approve,
    p_reason: s(formData, "reason").slice(0, 500),
  });
  return done(back(company), error, approve ? "Document approved" : "Document rejected");
}

export async function setBusinessType(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const company = s(formData, "companyId");
  const { error } = await supabase.rpc("kyb_set_business_type", {
    p_company: company,
    p_type: s(formData, "type"),
    p_reason: s(formData, "reason").slice(0, 500),
  });
  return done(back(company), error, "Business type saved");
}

export async function runGpsCheck(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const id = s(formData, "companyId");
  const { data: c } = await supabase
    .from("companies")
    .select("legal_name, city, state")
    .eq("id", id)
    .maybeSingle();
  if (!c) return done(back(id), "Company not found");
  const { data: stall } = await supabase
    .from("stalls")
    .select("id")
    .eq("company_id", id)
    .maybeSingle();
  const { data: video } = stall
    ? await supabase
        .from("stall_videos")
        .select("id")
        .eq("stall_id", stall.id)
        .eq("kind", "factory")
        .neq("status", "rejected")
        .maybeSingle()
    : { data: null };
  const { data: vs } = await supabase
    .from("visit_settings")
    .select("factory_address")
    .eq("company_id", id)
    .maybeSingle();
  const address =
    (vs?.factory_address as string | undefined)?.trim() ||
    [c.legal_name, c.city, c.state, "India"].filter(Boolean).join(", ");

  const geocoder = defaultGeocoder();
  let distance: number | null = null;
  let result: string = "no_video_gps";
  if (video) {
    const { data: geo } = await supabase.rpc("video_geo", { vid: video.id });
    const g = (geo as { lat: number; lng: number }[] | null)?.[0];
    if (g && g.lat !== null) {
      const at = await geocoder.geocode(address);
      if (at) {
        distance = haversineM({ lat: Number(g.lat), lng: Number(g.lng) }, at);
        result = classify(distance, 500); // the database re-classifies against the configured radius
      } else {
        result = "no_geocode";
      }
    }
  }
  const { error } = await supabase.rpc("kyb_record_gps_check", {
    p_company: id,
    p_video: video?.id ?? null,
    p_address: address,
    p_geocoder: geocoder.name,
    p_distance_m: distance,
    p_result: result,
  });
  return done(
    back(id),
    error,
    "GPS check recorded. A mismatch only flags the company for your review.",
  );
}

export async function siteReview(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const company = s(formData, "companyId");
  const approve = s(formData, "decision") === "approve";
  const { error } = await supabase.rpc("kyb_site_review", {
    p_company: company,
    p_approve: approve,
    p_note: s(formData, "note").slice(0, 500),
  });
  return done(
    back(company),
    error,
    approve ? "Site review approved (Tier 3)" : "Site review withdrawn",
  );
}

export async function setTierCap(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const company = s(formData, "companyId");
  const { error } = await supabase.rpc("kyb_set_cap", {
    p_company: company,
    p_cap: Number(s(formData, "cap")),
    p_reason: s(formData, "reason").slice(0, 500),
  });
  return done(back(company), error, "Tier limit updated");
}

export async function saveGpsRadius(formData: FormData) {
  const { supabase } = await requireRole("admin");
  const r = Math.round(Number(s(formData, "radius")));
  if (!Number.isFinite(r) || r < 50 || r > 50000)
    return done("/admin/kyb", "Radius must be 50 to 50000 metres");
  const { error } = await supabase
    .from("app_settings")
    .upsert({ key: "kyb_gps_radius_m", value: r, updated_at: new Date().toISOString() });
  return done("/admin/kyb", error, "Radius saved");
}
