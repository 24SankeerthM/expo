"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";

/** Refreshes the server-rendered thread when a message or call changes. Payloads are ignored on purpose. */
export function ThreadLive({ conversationId }: { conversationId: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createBrowserSupabase();
    const refresh = () => router.refresh();
    const ch = supabase
      .channel(`thread-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "call_sessions",
          filter: `conversation_id=eq.${conversationId}`,
        },
        refresh,
      )
      .subscribe();
    const t = setInterval(refresh, 30_000); // fallback if Realtime is unavailable
    return () => {
      clearInterval(t);
      void supabase.removeChannel(ch);
    };
  }, [conversationId, router]);
  return null;
}
