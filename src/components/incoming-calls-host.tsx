import { IncomingCalls, type Ring } from "@/components/incoming-calls";
import { createClient } from "@/lib/supabase/server";

/** Mounted once in the layout; renders only for exhibitors with a company. */
export async function IncomingCallsHost() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: company } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", auth.user.id)
    .maybeSingle();
  if (!company) return null;
  await supabase.rpc("expire_calls");
  const { data } = await supabase
    .from("exhibitor_call_requests")
    .select("id, conversation_id, buyer_label, created_at")
    .eq("status", "ringing");
  return <IncomingCalls initial={(data ?? []) as Ring[]} companyId={company.id as string} />;
}
