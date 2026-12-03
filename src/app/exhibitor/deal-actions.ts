"use server";

import { done, requireRole } from "@/lib/action-helpers";
import { hhmmToMin } from "@/lib/deal/slots";
import { istLocalToIso } from "@/lib/expo/status";
import { notifyBuyerOf } from "@/lib/notify-buyer";
import {
  availabilitySchema,
  cardSchema,
  quoteSchema,
  visitSettingsSchema,
} from "@/lib/validation/deal";
import { notifyVisit } from "@/lib/visit-notify";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

async function myCompany(
  supabase: Awaited<ReturnType<typeof requireRole>>["supabase"],
  userId: string,
) {
  const { data } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", userId)
    .maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

export async function sendQuote(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const p = quoteSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/exhibitor/rfqs", p.error.issues[0].message);
  const rfqId = s(formData, "rfqId");
  const q = p.data;
  const { error } = await supabase.rpc("send_quote", {
    p_rfq: rfqId,
    p_price: q.price,
    p_lead: q.leadTimeDays,
    p_valid_till: q.validTill,
    p_terms: q.terms,
  });
  if (!error)
    await notifyBuyerOf("rfq", rfqId, { title: "You received a quote", link: "/buyer/rfqs" });
  return done("/exhibitor/rfqs", error, "Quote sent");
}

export async function reviseQuote(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const p = quoteSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/exhibitor/rfqs", p.error.issues[0].message);
  const q = p.data;
  const { error } = await supabase.rpc("revise_quote", {
    p_quote: s(formData, "quoteId"),
    p_price: q.price,
    p_lead: q.leadTimeDays,
    p_valid_till: q.validTill,
    p_terms: q.terms,
  });
  if (!error)
    await notifyBuyerOf("rfq", s(formData, "rfqId"), {
      title: "A quote was updated",
      link: "/buyer/rfqs",
    });
  return done("/exhibitor/rfqs", error, "Quote updated");
}

export async function withdrawQuote(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const { error } = await supabase.rpc("withdraw_quote", { p_quote: s(formData, "quoteId") });
  return done("/exhibitor/rfqs", error, "Quote withdrawn");
}

export async function shipOrder(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const id = s(formData, "orderId");
  const { error } = await supabase.rpc("sample_transition", {
    p_order: id,
    p_to: "shipped",
    p_tracking: s(formData, "tracking").slice(0, 100),
  });
  if (!error)
    await notifyBuyerOf("order", id, { title: "Your sample has shipped", link: "/buyer/orders" });
  return done("/exhibitor/orders", error, "Marked as shipped");
}

export async function saveVisitSettings(formData: FormData) {
  const { supabase, userId } = await requireRole("exhibitor");
  const p = visitSettingsSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/exhibitor/visits", p.error.issues[0].message);
  const company = await myCompany(supabase, userId);
  if (!company) return done("/exhibitor/visits", "Create your company profile first");
  const { error } = await supabase.from("visit_settings").upsert({
    company_id: company,
    factory_address: p.data.factoryAddress,
    min_notice_hours: p.data.minNoticeHours,
  });
  return done("/exhibitor/visits", error, "Visit settings saved");
}

export async function addAvailability(formData: FormData) {
  const { supabase, userId } = await requireRole("exhibitor");
  const p = availabilitySchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/exhibitor/visits", p.error.issues[0].message);
  const company = await myCompany(supabase, userId);
  if (!company) return done("/exhibitor/visits", "Create your company profile first");
  const { error } = await supabase.from("availability_rules").insert({
    company_id: company,
    weekday: p.data.weekday,
    start_min: hhmmToMin(p.data.start),
    end_min: hhmmToMin(p.data.end),
    slot_minutes: p.data.slotMinutes,
  });
  // 23P01 = overlapping window on the same weekday
  return done(
    "/exhibitor/visits",
    error?.code === "23P01" ? "That window overlaps one you already have" : error,
    "Availability added",
  );
}

export async function removeAvailability(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const { error } = await supabase
    .from("availability_rules")
    .delete()
    .eq("id", s(formData, "ruleId"));
  return done("/exhibitor/visits", error, "Removed");
}

export async function exhibitorReschedule(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const id = s(formData, "bookingId");
  const iso = istLocalToIso(s(formData, "start"));
  if (!iso) return done("/exhibitor/visits", "Pick a new time");
  const { error } = await supabase.rpc("reschedule_visit", { p_booking: id, p_start: iso });
  if (!error) await notifyVisit(id, "rescheduled");
  return done("/exhibitor/visits", error, "Visit rescheduled");
}

export async function exhibitorCancelVisit(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const id = s(formData, "bookingId");
  const { error } = await supabase.rpc("cancel_visit", { p_booking: id });
  if (!error) await notifyVisit(id, "cancelled");
  return done("/exhibitor/visits", error, "Visit cancelled");
}

export async function saveCard(formData: FormData) {
  const { supabase, userId } = await requireRole("exhibitor");
  const p = cardSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/exhibitor/card", p.error.issues[0].message);
  const company = await myCompany(supabase, userId);
  if (!company) return done("/exhibitor/card", "Create your company profile first");
  const d = p.data;
  const { error } = await supabase.from("company_cards").upsert({
    company_id: company,
    contact_name: d.contactName,
    designation: d.designation,
    phone: d.phone,
    email: d.email,
    address: d.address,
    updated_at: new Date().toISOString(),
  });
  return done("/exhibitor/card", error, "Card saved");
}

export async function decideCard(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const id = s(formData, "exchangeId");
  const approve = s(formData, "decision") === "approve";
  const { error } = await supabase.rpc("decide_card_exchange", {
    p_exchange: id,
    p_approve: approve,
  });
  if (!error) {
    await notifyBuyerOf("card", id, {
      title: approve ? "Visiting card shared with you" : "Card exchange declined",
      link: "/buyer/cards",
    });
  }
  return done(
    "/exhibitor/card",
    error,
    approve ? "Approved. Contact details are now exchanged." : "Declined",
  );
}
