"use server";

import { redirect } from "next/navigation";
import { done } from "@/lib/action-helpers";
import { notifyChat } from "@/lib/chat-notify";
import { createClient } from "@/lib/supabase/server";
import { messageSchema } from "@/lib/validation/deal";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

async function who() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: p } = await supabase.from("profiles").select("role").single();
  const role = p?.role as string | undefined;
  if (role !== "buyer" && role !== "exhibitor") redirect("/login");
  return { supabase, userId: data.user.id, base: `/${role}/messages` };
}

export async function startChat(formData: FormData) {
  const { supabase, base } = await who();
  const back = s(formData, "back") || base;
  const { data, error } = await supabase.rpc("start_conversation", {
    p_company: s(formData, "companyId") || null,
    p_rfq: s(formData, "rfqId") || null,
  });
  if (error) return done(back.startsWith("/") ? back : base, error);
  return redirect(`${base}/${data as string}`);
}

export async function sendMessage(formData: FormData) {
  const { supabase, userId, base } = await who();
  const p = messageSchema.safeParse(Object.fromEntries(formData));
  const id = s(formData, "conversationId");
  if (!p.success) return done(`${base}/${id}`, p.error.issues[0].message);
  const { error } = await supabase.rpc("send_message", {
    p_conv: p.data.conversationId,
    p_body: p.data.body,
  });
  if (!error) await notifyChat(p.data.conversationId, userId, "message");
  return done(`${base}/${p.data.conversationId}`, error);
}

export async function startCall(formData: FormData) {
  const { supabase, userId, base } = await who();
  const id = s(formData, "conversationId");
  const { data, error } = await supabase.rpc("start_call", { p_conv: id });
  if (!error && (data as { is_new: boolean }[] | null)?.[0]?.is_new)
    await notifyChat(id, userId, "call");
  return done(
    `${base}/${id}`,
    error,
    error ? undefined : "Call is live. Allow camera and microphone when asked.",
  );
}

export async function endCall(formData: FormData) {
  const { supabase, base } = await who();
  const id = s(formData, "conversationId");
  const { error } = await supabase.rpc("end_call", { p_call: s(formData, "callId") });
  return done(`${base}/${id}`, error, "Call ended");
}

/** Called from the thread page via a hidden form on load. */
export async function markRead(conversationId: string) {
  const supabase = await createClient();
  await supabase.rpc("mark_conversation_read", { p_conv: conversationId });
}

export async function blockConversation(formData: FormData) {
  const { supabase, base } = await who();
  const id = s(formData, "conversationId");
  const block = s(formData, "block") !== "0";
  const { error } = await supabase.rpc("block_conversation", { p_conv: id, p_block: block });
  return done(
    `${base}/${id}`,
    error,
    block ? "Blocked. No more messages or calls from them." : "Unblocked",
  );
}

const REASONS = ["spam", "harassment", "fraud", "inappropriate", "other"];

export async function reportConversation(formData: FormData) {
  const { supabase, base } = await who();
  const id = s(formData, "conversationId");
  const reason = s(formData, "reason");
  if (!REASONS.includes(reason)) return done(`${base}/${id}`, "Pick a reason");
  const { error } = await supabase.rpc("report_conversation", {
    p_conv: id,
    p_reason: reason,
    p_details: s(formData, "details").slice(0, 1000),
  });
  return done(`${base}/${id}`, error, "Reported to the admins. This conversation is now blocked.");
}
