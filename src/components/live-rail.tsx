"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isEffectivelyLive } from "@/lib/presence";
import { fetchStallCards, type StallCardData } from "@/lib/queries";
import { createBrowserSupabase } from "@/lib/supabase/client";

type Entry = { card: StallCardData | null; lastSeen: string; live: boolean };

export function LiveRail({ initial }: { initial: { card: StallCardData; lastSeen: string }[] }) {
  const [entries, setEntries] = useState<Record<string, Entry>>(() =>
    Object.fromEntries(
      initial.map((i) => [i.card.stallId, { card: i.card, lastSeen: i.lastSeen, live: true }]),
    ),
  );
  const [now, setNow] = useState<number | null>(null);

  // Re-evaluate staleness every 30s: nothing is pushed when a heartbeat simply stops.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    const channel = supabase
      .channel("stall-presence")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "stall_presence" },
        async (payload) => {
          const row = (payload.eventType === "DELETE" ? payload.old : payload.new) as {
            stall_id?: string;
            is_live_now?: boolean;
            last_seen?: string;
          };
          const id = row.stall_id;
          if (!id) return;
          const live = payload.eventType !== "DELETE" && !!row.is_live_now;
          let card: StallCardData | null = null;
          if (live) card = (await fetchStallCards(supabase, [id]))[0] ?? null;
          setEntries((prev) => ({
            ...prev,
            [id]: {
              card: card ?? prev[id]?.card ?? null,
              lastSeen: row.last_seen ?? new Date().toISOString(),
              live,
            },
          }));
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const visible = Object.values(entries).filter(
    (e): e is Entry & { card: StallCardData } =>
      e.live &&
      !!e.card &&
      (now === null || isEffectivelyLive({ is_live_now: true, last_seen: e.lastSeen }, now)),
  );

  if (visible.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No stalls are live right now. Check back soon.
      </p>
    );
  }
  return (
    <ul className="flex gap-3 overflow-x-auto pb-2">
      {visible.map(({ card }) => (
        <li key={card.stallId} className="w-56 shrink-0">
          <Link
            href={`/stall/${card.slug}`}
            className="hover:bg-muted/50 block rounded-lg border p-3"
          >
            <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              LIVE NOW
            </span>
            <p className="mt-2 truncate font-medium">{card.name}</p>
            <p className="text-muted-foreground truncate text-sm">{card.tagline || card.city}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
