import { formatAlias } from "@/lib/deal/states";
import { notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

type Event = "message" | "call";

/**
 * Tells the other participant about a message or a call. Text to an exhibitor carries the buyer's
 * alias only. Message content is never put in an email; emails are throttled to one per 15 minutes.
 */
export async function notifyChat(convId: string, senderId: string, event: Event) {
  const admin = createAdminClient();
  if (!admin) return;
  try {
    const { data: c } = await admin
      .from("conversations")
      .select("buyer_id, company_id")
      .eq("id", convId)
      .maybeSingle();
    if (!c) return;
    const [{ data: company }, { data: bp }] = await Promise.all([
      admin.from("companies").select("legal_name, owner_id").eq("id", c.company_id).maybeSingle(),
      admin
        .from("buyer_profiles")
        .select("alias_no, city, industry")
        .eq("user_id", c.buyer_id)
        .maybeSingle(),
    ]);
    if (!company || !bp) return;
    const toExhibitor = senderId === c.buyer_id;
    const recipient = toExhibitor ? (company.owner_id as string) : (c.buyer_id as string);
    const from = toExhibitor ? formatAlias(bp) : (company.legal_name as string);
    const link = toExhibitor ? `/exhibitor/messages/${convId}` : `/buyer/messages/${convId}`;

    let email = true;
    if (event === "message") {
      const { count } = await admin
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", convId)
        .eq("sender_id", senderId)
        .gt("created_at", new Date(Date.now() - 15 * 60_000).toISOString());
      email = (count ?? 0) <= 1; // only the first message of a burst
    }
    await notify(recipient, {
      kind: event === "call" ? "call" : "message",
      title: event === "call" ? `${from} started a video call` : `New message from ${from}`,
      link,
      email: email
        ? {
            text:
              event === "call"
                ? `${from} started a video call. Open the conversation to join.`
                : `You have a new message from ${from}.`,
          }
        : false,
    });
  } catch {
    /* best effort */
  }
}
