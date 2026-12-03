"use client";

import { useEffect, useState, useTransition } from "react";
import { heartbeat, setLiveNow } from "./expo-actions";
import { Button } from "@/components/ui/button";
import { HEARTBEAT_MS } from "@/lib/presence";

export function GoLive({ initialLive, canGoLive }: { initialLive: boolean; canGoLive: boolean }) {
  const [live, setLive] = useState(initialLive);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      void heartbeat().then((r) => {
        if (!r.live) setLive(false);
      });
    }, HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [live]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant={live ? "destructive" : "default"}
        size="sm"
        disabled={pending || (!live && !canGoLive)}
        onClick={() =>
          start(async () => {
            setError("");
            const r = await setLiveNow(!live);
            setLive(r.live);
            if (r.error) setError(r.error);
          })
        }
      >
        {live ? "Stop being live" : "Go live"}
      </Button>
      {live && (
        <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
          LIVE NOW
        </span>
      )}
      {!canGoLive && (
        <span className="text-muted-foreground text-xs">Publish your stall to go live.</span>
      )}
      <span className="text-muted-foreground text-xs">
        Keep this page open. You go offline automatically after 5 minutes without a heartbeat.
      </span>
      {error && (
        <span role="alert" className="text-destructive text-sm">
          {error}
        </span>
      )}
    </div>
  );
}
