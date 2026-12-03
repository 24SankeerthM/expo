"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { done, requireRole } from "@/lib/action-helpers";
import { formatAlias } from "@/lib/deal/states";
import { companyOwnerId, notify } from "@/lib/notify";
import { createClient } from "@/lib/supabase/server";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function requestCall(formData: FormData) {
  const { supabase, userId } = await requireRole("buyer");
  const back = s(formData, "back") || "/buyer";
  const { data, error } = await supabase.rpc("request_call", { p_stall: s(formData, "stallId") });
  if (error) return done(back, error);
  await supabase.rpc("track_event", {
    p_kind: "call_start",
    p_stall: s(formData, "stallId"),
    p_video: null,
    p_seconds: 0,
    p_session: randomBytes(16).toString("hex"),
  });
  const row = (data as { id: string; conversation_id: string }[])[0];
  // The exhibitor gets a live ring via Realtime; the notification is the fallback (alias only).
  const { data: bp } = await supabase
    .from("buyer_profiles")
    .select("alias_no, city, industry")
    .eq("user_id", userId)
    .maybeSingle();
  const owner = await companyOwnerId(s(formData, "companyId"));
  if (owner) {
    await notify(owner, {
      kind: "call",
      title: `Incoming call from ${bp ? formatAlias(bp) : "a buyer"}`,
      link: "/exhibitor/messages",
      email: false,
    });
  }
  return redirect(`/buyer/calls/${row.id}`);
}

export async function cancelCallRequest(formData: FormData) {
  const { supabase } = await requireRole("buyer");
  const { error } = await supabase.rpc("cancel_call", { p_call: s(formData, "callId") });
  return done("/buyer", error, "Call cancelled");
}

export async function answerCall(formData: FormData) {
  const { supabase } = await requireRole("exhibitor");
  const accept = s(formData, "decision") === "accept";
  const convId = s(formData, "conversationId");
  const { error } = await supabase.rpc("answer_call", {
    p_call: s(formData, "callId"),
    p_accept: accept,
  });
  if (error) return done("/exhibitor/messages", error);
  return redirect(accept ? `/exhibitor/messages/${convId}` : "/exhibitor/messages");
}

export async function missedCalls() {
  const supabase = await createClient();
  await supabase.rpc("expire_calls");
}
