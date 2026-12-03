"use server";

import { done, requireRole } from "@/lib/action-helpers";
import { formatAlias } from "@/lib/deal/states";
import { istLocalToIso } from "@/lib/expo/status";
import { notify, companyOwnerId, stallOwnerId } from "@/lib/notify";
import { keyBelongsTo } from "@/lib/storage/rules";
import {
  bookingSchema,
  buyerProfileSchema,
  rfqSchema,
  shippingSchema,
} from "@/lib/validation/deal";
import { notifyVisit } from "@/lib/visit-notify";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

async function myAlias(
  supabase: Awaited<ReturnType<typeof requireRole>>["supabase"],
  userId: string,
) {
  const { data } = await supabase
    .from("buyer_profiles")
    .select("alias_no, city, industry")
    .eq("user_id", userId)
    .maybeSingle();
  return data ? formatAlias(data) : "A buyer";
}

export async function saveBuyerProfile(formData: FormData) {
  const { supabase, userId } = await requireRole("buyer");
  const p = buyerProfileSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/buyer/profile", p.error.issues[0].message);
  const d = p.data;
  if (d.shareWhatsapp && d.phone.replace(/\D/g, "").length < 7)
    return done("/buyer/profile", "Add your phone number to share it on WhatsApp");
  const [a, b] = await Promise.all([
    supabase.from("profiles").update({ display_name: d.displayName }).eq("id", userId),
    supabase
      .from("buyer_profiles")
      .update({
        company_name: d.companyName,
        city: d.city,
        state: d.state,
        industry: d.industry,
        phone: d.phone,
        contact_email: d.contactEmail,
        share_whatsapp: d.shareWhatsapp,
      })
      .eq("user_id", userId),
  ]);
  return done("/buyer/profile", a.error ?? b.error, "Profile saved");
}

export async function sendRfq(formData: FormData) {
  const { supabase, userId } = await requireRole("buyer");
  const back = `/stall/${s(formData, "slug")}`;
  const p = rfqSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done(back, p.error.issues[0].message);
  const d = p.data;
  if (!d.attachments.every((k) => keyBelongsTo(userId, k))) return done(back, "Invalid attachment");
  const { error } = await supabase.from("rfqs").insert({
    buyer_id: userId,
    stall_id: d.stallId,
    product_id: d.productId ?? null,
    qty: d.qty,
    target_price: d.targetPrice ?? null,
    spec_notes: d.notes,
    attachments: d.attachments,
  });
  if (error) return done(back, error);
  const owner = await stallOwnerId(d.stallId);
  if (owner) {
    await notify(owner, {
      kind: "rfq",
      title: `New RFQ from ${await myAlias(supabase, userId)}`,
      body: `Quantity ${d.qty}`,
      link: "/exhibitor/rfqs",
      email: true,
    });
  }
  return done(
    "/buyer/rfqs",
    null,
    "RFQ sent. Your identity stays hidden until you accept a quote.",
  );
}

async function rfqOwnerNotice(quoteId: string, title: string) {
  // Exhibitor-facing: alias only, resolved via the exhibitor's own page link.
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();
  if (!admin) return;
  const { data: q } = await admin.from("quotes").select("rfq_id").eq("id", quoteId).maybeSingle();
  const { data: r } = q
    ? await admin.from("rfqs").select("stall_id, buyer_id").eq("id", q.rfq_id).maybeSingle()
    : { data: null };
  if (!r) return;
  const owner = await stallOwnerId(r.stall_id);
  const { data: bp } = await admin
    .from("buyer_profiles")
    .select("alias_no, city, industry")
    .eq("user_id", r.buyer_id)
    .maybeSingle();
  if (owner)
    await notify(owner, {
      kind: "quote",
      title: `${title} (${bp ? formatAlias(bp) : "Buyer"})`,
      link: "/exhibitor/rfqs",
      email: true,
    });
}

export async function acceptQuote(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const id = s(formData, "quoteId");
  const { error } = await supabase.rpc("accept_quote", { p_quote: id });
  if (!error) await rfqOwnerNotice(id, "Quote accepted: buyer details are now visible");
  return done(
    "/buyer/rfqs",
    error,
    "Quote accepted. The exhibitor can now see your contact details.",
  );
}

export async function declineQuote(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const id = s(formData, "quoteId");
  const { error } = await supabase.rpc("decline_quote", { p_quote: id });
  if (!error) await rfqOwnerNotice(id, "Quote declined");
  return done("/buyer/rfqs", error, "Quote declined");
}

export async function cancelRfq(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const { error } = await supabase.rpc("cancel_rfq", { p_rfq: s(formData, "rfqId") });
  return done("/buyer/rfqs", error, "RFQ cancelled");
}

export async function addToCart(formData: FormData) {
  const { supabase, userId } = await requireRole("buyer");
  const back = `/stall/${s(formData, "slug")}`;
  const qty = Math.min(10, Math.max(1, Number(formData.get("qty") ?? 1) || 1));
  const { error } = await supabase
    .from("sample_cart_items")
    .upsert({ buyer_id: userId, product_id: s(formData, "productId"), qty });
  return done(back, error, "Added to sample cart");
}

export async function removeFromCart(formData: FormData) {
  const { supabase, userId } = await requireRole("buyer");
  const { error } = await supabase
    .from("sample_cart_items")
    .delete()
    .eq("buyer_id", userId)
    .eq("product_id", s(formData, "productId"));
  return done("/buyer/cart", error);
}

export async function checkout(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const p = shippingSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done("/buyer/cart", p.error.issues[0].message);
  const { error } = await supabase.rpc("checkout_samples", {
    p_name: p.data.name,
    p_address: p.data.address,
    p_phone: p.data.phone,
    p_notes: p.data.notes,
  });
  return done("/buyer/orders", error, "Sample order created. Pay to move the money into escrow.");
}

const ORDER_TO = {
  pay: "paid_in_escrow",
  receive: "received",
  close: "closed",
  cancel: "cancelled",
} as const;

export async function orderAction(formData: FormData) {
  const { supabase, userId } = await requireRole("buyer");
  const act = s(formData, "act") as keyof typeof ORDER_TO;
  const to = ORDER_TO[act];
  if (!to) return done("/buyer/orders", "Unknown action");
  const orderId = s(formData, "orderId");
  const { error } = await supabase.rpc("sample_transition", { p_order: orderId, p_to: to });
  if (!error && (to === "paid_in_escrow" || to === "received")) {
    const { data: o } = await supabase
      .from("sample_orders")
      .select("company_id")
      .eq("id", orderId)
      .maybeSingle();
    const owner = o ? await companyOwnerId(o.company_id) : null;
    if (owner) {
      await notify(owner, {
        kind: "sample",
        title:
          to === "paid_in_escrow"
            ? `Sample paid in escrow by ${await myAlias(supabase, userId)}: ship it`
            : `Sample received by ${await myAlias(supabase, userId)}`,
        link: "/exhibitor/orders",
        email: true,
      });
    }
  }
  return done(
    "/buyer/orders",
    error,
    to === "paid_in_escrow" ? "Payment held in escrow (test mode)" : "Order updated",
  );
}

export async function bookVisit(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const back = `/stall/${s(formData, "slug")}/visit`;
  const p = bookingSchema.safeParse(Object.fromEntries(formData));
  if (!p.success) return done(back, p.error.issues[0].message);
  const { data, error } = await supabase.rpc("book_visit", {
    p_company: p.data.companyId,
    p_kind: p.data.kind,
    p_start: p.data.start,
    p_notes: p.data.notes,
  });
  if (error) return done(back, error);
  await notifyVisit(data as string, "booked");
  return done("/buyer/visits", null, "Visit booked. A calendar invite is on its way.");
}

export async function rescheduleVisit(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const id = s(formData, "bookingId");
  const start = s(formData, "start");
  const iso = istLocalToIso(start);
  if (!iso) return done("/buyer/visits", "Pick a new time");
  const { error } = await supabase.rpc("reschedule_visit", { p_booking: id, p_start: iso });
  if (!error) await notifyVisit(id, "rescheduled");
  return done("/buyer/visits", error, "Visit rescheduled");
}

export async function cancelVisit(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const id = s(formData, "bookingId");
  const { error } = await supabase.rpc("cancel_visit", { p_booking: id });
  if (!error) await notifyVisit(id, "cancelled");
  return done("/buyer/visits", error, "Visit cancelled");
}

export async function requestCard(formData: FormData) {
  const { supabase, userId } = await requireRole("buyer");
  const back = `/stall/${s(formData, "slug")}`;
  const company = s(formData, "companyId");
  const { error } = await supabase.rpc("request_card_exchange", { p_company: company });
  if (!error) {
    const owner = await companyOwnerId(company);
    if (owner)
      await notify(owner, {
        kind: "card",
        title: `${await myAlias(supabase, userId)} asked to exchange visiting cards`,
        link: "/exhibitor/card",
        email: true,
      });
  }
  return done(back, error, "Request sent. You will see their card once they approve.");
}

export async function revokeConsent(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const { error } = await supabase.rpc("revoke_consent", { p_consent: s(formData, "consentId") });
  return done("/buyer/privacy", error, "Access withdrawn. They see your alias again.");
}
