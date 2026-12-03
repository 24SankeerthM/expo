import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cancelCallRequest } from "@/app/calls/actions";
import { CallWatcher } from "@/components/call-watcher";
import { PageFrame } from "@/components/page-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { companyNameMap } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  await supabase.rpc("expire_calls");
  const { data: call } = await supabase
    .from("call_requests")
    .select("id, status, company_id, conversation_id")
    .eq("id", id)
    .eq("buyer_id", auth.user.id)
    .maybeSingle();
  if (!call) notFound();
  if (call.status === "accepted") redirect(`/buyer/messages/${call.conversation_id}`);
  const names = await companyNameMap(supabase, [call.company_id as string]);
  const name = names[call.company_id as string] ?? "the exhibitor";
  return (
    <div className="mt-6">
      {call.status === "ringing" ? (
        <>
          <CallWatcher callId={id} />
          <p className="text-lg">Calling {name}…</p>
          <p className="text-muted-foreground text-sm">They have 45 seconds to answer.</p>
          <form action={cancelCallRequest} className="mt-4">
            <input type="hidden" name="callId" value={id} />
            <Button variant="outline">Cancel call</Button>
          </form>
        </>
      ) : (
        <>
          <p className="text-lg">
            {call.status === "declined" && `${name} could not take your call.`}
            {call.status === "missed" && `${name} did not answer. They will see a missed call.`}
            {call.status === "cancelled" && "Call cancelled."}
          </p>
          <p className="text-muted-foreground mt-1 text-sm">You can leave a message instead.</p>
          <div className="mt-4 flex gap-2">
            <Link className={buttonVariants()} href={`/buyer/messages/${call.conversation_id}`}>
              Message them
            </Link>
            <Link className={buttonVariants({ variant: "outline" })} href="/buyer">
              Back
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <PageFrame title="Call">
      <Content params={params} />
    </PageFrame>
  );
}
