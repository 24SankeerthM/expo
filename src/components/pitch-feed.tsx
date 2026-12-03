"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { publicUrl } from "@/lib/storage/public-url";

export type FeedItem = {
  id: string;
  storageKey: string;
  posterKey: string | null;
  caption: string;
  slug: string;
  name: string;
};

function FeedVideo({ item }: { item: FeedItem }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.intersectionRatio >= 0.6) void el.play().catch(() => {});
        else el.pause();
      },
      { threshold: [0, 0.6, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <video
      ref={ref}
      src={publicUrl(item.storageKey)}
      poster={item.posterKey ? publicUrl(item.posterKey) : undefined}
      muted
      loop
      playsInline
      controls
      preload="none"
      className="h-full w-full object-contain"
    />
  );
}

/** Vertical snap-scroll feed of approved founder pitches. */
export function PitchFeed({ items }: { items: FeedItem[] }) {
  if (items.length === 0)
    return <p className="text-muted-foreground text-sm">No pitch videos yet.</p>;
  return (
    <div
      className="h-[70vh] snap-y snap-mandatory overflow-y-scroll rounded-lg bg-black"
      aria-label="Pitch video feed"
    >
      {items.map((it) => (
        <section key={it.id} className="relative h-[70vh] snap-start">
          <FeedVideo item={it} />
          <Link
            href={`/stall/${it.slug}`}
            className="absolute right-0 bottom-0 left-0 bg-gradient-to-t from-black/80 to-transparent p-4 text-white"
          >
            <p className="font-semibold">{it.name}</p>
            {it.caption && <p className="text-sm opacity-90">{it.caption}</p>}
            <p className="text-xs underline">Visit stall</p>
          </Link>
        </section>
      ))}
    </div>
  );
}
