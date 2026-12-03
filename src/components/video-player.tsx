"use client";

import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics/client";
import { publicUrl } from "@/lib/storage/public-url";

export type ShowcaseVideo = {
  id: string;
  source: "upload" | "youtube" | "vimeo";
  storageKey: string | null;
  externalUrl: string | null;
  posterKey: string | null;
  caption: string;
  title: string;
};

/** Mounts media only when rendered (active tab), and never preloads video bytes. */
export function VideoPlayer({ video, stallId }: { video: ShowcaseVideo; stallId?: string }) {
  const viewed = useRef(false);
  const lastT = useRef(0);
  const pending = useRef(0);
  const flush = () => {
    const secs = Math.round(pending.current);
    if (stallId && secs >= 1)
      track({ kind: "watch_time", stallId, videoId: video.id, seconds: Math.min(secs, 600) });
    pending.current = 0;
  };
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <figure className="grid gap-2">
      <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
        {video.source === "upload" && video.storageKey ? (
          <video
            controls
            playsInline
            preload="none"
            poster={video.posterKey ? publicUrl(video.posterKey) : undefined}
            src={publicUrl(video.storageKey)}
            className="h-full w-full"
            aria-label={video.title}
            onPlay={() => {
              if (stallId && !viewed.current) {
                viewed.current = true;
                track({ kind: "video_view", stallId, videoId: video.id });
              }
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              const d = t - lastT.current;
              lastT.current = t;
              if (d > 0 && d < 2) pending.current += d; // ignore seeks
              if (pending.current >= 10) flush();
            }}
            onPause={flush}
            onEnded={flush}
          />
        ) : (
          <iframe
            src={video.externalUrl ?? undefined}
            title={video.title}
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            allow="fullscreen; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            className="h-full w-full border-0"
          />
        )}
      </div>
      <figcaption className="text-sm">
        <span className="font-medium">{video.title}</span>
        {video.caption && <span className="text-muted-foreground"> — {video.caption}</span>}
      </figcaption>
    </figure>
  );
}

type Tab = "pitch" | "factory" | "products";

export function ShowcaseTabs({
  pitch,
  factory,
  demos,
  stallId,
}: {
  stallId?: string;
  pitch: ShowcaseVideo | null;
  factory: ShowcaseVideo | null;
  demos: ShowcaseVideo[];
}) {
  const first: Tab = pitch ? "pitch" : factory ? "factory" : "products";
  const [tab, setTab] = useState<Tab>(first);
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "pitch", label: "Pitch", count: pitch ? 1 : 0 },
    { id: "factory", label: "Factory", count: factory ? 1 : 0 },
    { id: "products", label: "Products", count: demos.length },
  ];
  return (
    <section aria-label="Video showcase" className="mt-8">
      <div role="tablist" className="flex gap-1 border-b">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm ${
              tab === t.id
                ? "border-foreground font-medium"
                : "text-muted-foreground border-transparent"
            }`}
          >
            {t.label}
            {t.count > 0 && <span className="text-muted-foreground ml-1">({t.count})</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-4">
        {tab === "pitch" &&
          (pitch ? (
            <VideoPlayer video={pitch} stallId={stallId} />
          ) : (
            <Empty>No founder pitch yet.</Empty>
          ))}
        {tab === "factory" &&
          (factory ? (
            <VideoPlayer video={factory} stallId={stallId} />
          ) : (
            <Empty>No factory walkthrough yet.</Empty>
          ))}
        {tab === "products" &&
          (demos.length ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {demos.map((d) => (
                <VideoPlayer key={d.id} video={d} stallId={stallId} />
              ))}
            </div>
          ) : (
            <Empty>No product demos yet.</Empty>
          ))}
      </div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground py-8 text-center text-sm">{children}</p>;
}
