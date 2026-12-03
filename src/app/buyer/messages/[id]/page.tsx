import { notFound, redirect } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { ThreadView, type ActiveCall, type Msg } from "@/components/thread-view";
import { formatAlias } from "@/lib/deal/states";
import { companyNameMap } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: conv } = await supabase
    .from("conversations")
    .select("id, company_id, blocked_by")
    .eq("id", id)
    .maybeSingle();
  if (!conv) notFound();
  const [names, { data: msgs }, { data: call }, { data: bp }] = await Promise.all([
    companyNameMap(supabase, [conv.company_id as string]),
    supabase
      .from("messages")
      .select("id, sender_id, body, created_at")
      .eq("conversation_id", id)
      .order("created_at"),
    supabase
      .from("call_sessions")
      .select("id, room")
      .eq("conversation_id", id)
      .is("ended_at", null)
      .maybeSingle(),
    supabase
      .from("buyer_profiles")
      .select("alias_no, city, industry")
      .eq("user_id", auth.user.id)
      .maybeSingle(),
  ]);
  const messages: Msg[] = (msgs ?? []).map((m) => ({
    id: m.id as string,
    mine: m.sender_id === auth.user.id,
    body: m.body as string,
    created_at: m.created_at as string,
  }));
  return (
    <ThreadView
      conversationId={id}
      title={names[conv.company_id as string] ?? "Exhibitor"}
      messages={messages}
      call={(call as ActiveCall) ?? null}
      callLabel={bp ? formatAlias(bp) : "Buyer"}
      blocked={!!conv.blocked_by}
      blockedByMe={conv.blocked_by === auth.user.id}
    />
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <PageFrame title="Conversation">
      <Content params={params} />
    </PageFrame>
  );
}
