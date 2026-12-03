import { notFound, redirect } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { ThreadView, type ActiveCall, type Msg } from "@/components/thread-view";
import { waLink } from "@/lib/whatsapp";
import { createClient } from "@/lib/supabase/server";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  // Alias-aware views only: the exhibitor never reads the conversations or messages tables.
  const { data: conv } = await supabase
    .from("exhibitor_conversations")
    .select(
      "id, buyer_label, revealed, buyer_name, buyer_company, company_id, blocked, blocked_by_me, buyer_whatsapp",
    )
    .eq("id", id)
    .maybeSingle();
  if (!conv) notFound();
  const [{ data: msgs }, { data: call }, { data: company }] = await Promise.all([
    supabase
      .from("exhibitor_messages")
      .select("id, mine, body, created_at")
      .eq("conversation_id", id)
      .order("created_at"),
    supabase
      .from("call_sessions")
      .select("id, room")
      .eq("conversation_id", id)
      .is("ended_at", null)
      .maybeSingle(),
    supabase.from("companies").select("legal_name").eq("id", conv.company_id).maybeSingle(),
  ]);
  return (
    <ThreadView
      conversationId={id}
      title={
        conv.revealed ? `${conv.buyer_name} · ${conv.buyer_company}` : (conv.buyer_label as string)
      }
      subtitle={
        conv.revealed
          ? undefined
          : "Identity is hidden until the buyer replies, accepts a quote or books."
      }
      messages={(msgs ?? []) as Msg[]}
      call={(call as ActiveCall) ?? null}
      blocked={!!conv.blocked}
      blockedByMe={!!conv.blocked_by_me}
      whatsappUrl={waLink(
        conv.buyer_whatsapp as string | null,
        "Hello from " + ((company?.legal_name as string) ?? "our stall"),
      )}
      callLabel={(company?.legal_name as string) ?? "Exhibitor"}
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
