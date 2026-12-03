"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createBrowserSupabase } from "@/lib/supabase/client";

/** Re-renders the server page when a call request changes (Realtime) and every 3s as a fallback. */
export function CallWatcher({ callId }: { callId: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createBrowserSupabase();
    const refresh = () => router.refresh();
    const ch = supabase
      .channel(`call-${callId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "call_requests", filter: `id=eq.${callId}` },
        refresh,
      )
      .subscribe();
    const t = setInterval(refresh, 3000);
    return () => {
      clearInterval(t);
      void supabase.removeChannel(ch);
    };
  }, [callId, router]);
  return null;
}
