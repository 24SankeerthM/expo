"use client";

import { useEffect, useState } from "react";
import { answerCall } from "@/app/calls/actions";
import { createBrowserSupabase } from "@/lib/supabase/client";

export type Ring = { id: string; conversation_id: string; buyer_label: string; created_at: string };

/** Rings an exhibitor in real time: shows Accept/Decline while a call request is ringing. */
export function IncomingCalls({ initial, companyId }: { initial: Ring[]; companyId: string }) {
  const [rings, setRings] = useState<Ring[]>(initial);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    const ch = supabase
      .channel("incoming-calls")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "call_requests",
          filter: `company_id=eq.${companyId}`,
        },
        async (p) => {
          // The row has the buyer id; the alias comes from the alias-only view.
          const { data } = await supabase
            .from("exhibitor_call_requests")
            .select("id, conversation_id, buyer_label, created_at")
            .eq("id", (p.new as { id: string }).id)
            .maybeSingle();
          if (data) setRings((r) => [...r.filter((x) => x.id !== data.id), data as Ring]);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "call_requests",
          filter: `company_id=eq.${companyId}`,
        },
        (p) => {
          const row = p.new as { id: string; status: string };
          if (row.status !== "ringing") setRings((r) => r.filter((x) => x.id !== row.id));
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [companyId]);

  const live = rings.filter((r) => now === null || now - new Date(r.created_at).getTime() < 45_000);
  if (live.length === 0) return null;
  return (
    <div className="fixed right-4 bottom-4 z-50 grid gap-2" role="alert">
      {live.map((r) => (
        <div key={r.id} className="bg-background rounded-lg border p-4 shadow-lg">
          <p className="font-medium">Incoming video call</p>
          <p className="text-muted-foreground text-sm">{r.buyer_label}</p>
          <form action={answerCall} className="mt-2 flex gap-2">
            <input type="hidden" name="callId" value={r.id} />
            <input type="hidden" name="conversationId" value={r.conversation_id} />
            <button
              name="decision"
              value="accept"
              className="rounded-md bg-green-600 px-3 py-1.5 text-sm text-white"
            >
              Accept
            </button>
            <button
              name="decision"
              value="decline"
              className="rounded-md border px-3 py-1.5 text-sm"
            >
              Decline
            </button>
          </form>
        </div>
      ))}
    </div>
  );
}
