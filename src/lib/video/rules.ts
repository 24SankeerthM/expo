export const VIDEO_KINDS = ["pitch", "factory", "product_demo"] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number];
export type VideoStatus = "pending" | "approved" | "rejected";

/** Seconds. Keep in sync with the video_duration_limits constraint in migration 0004. */
export const VIDEO_LIMITS: Record<VideoKind, { min: number; max: number }> = {
  pitch: { min: 1, max: 60 },
  factory: { min: 1, max: 90 },
  product_demo: { min: 15, max: 30 },
};

export const VIDEO_TYPES: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm" };
export const MAX_VIDEO_BYTES = 150 * 1024 * 1024;

export const KIND_LABEL: Record<VideoKind, string> = {
  pitch: "Founder pitch",
  factory: "Factory walkthrough",
  product_demo: "Product demo",
};

export type DurationCheck = { ok: true; seconds: number } | { ok: false; error: string };

/** Rounds up to whole seconds so 60.4s counts as 61s (over the limit). */
export function checkDuration(kind: VideoKind, rawSeconds: number): DurationCheck {
  if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) {
    return { ok: false, error: "Could not read the video length" };
  }
  const seconds = Math.ceil(rawSeconds);
  const { min, max } = VIDEO_LIMITS[kind];
  if (seconds > max) {
    return {
      ok: false,
      error: `${KIND_LABEL[kind]} must be ${max}s or shorter (this one is ${seconds}s)`,
    };
  }
  if (seconds < min) {
    return { ok: false, error: `${KIND_LABEL[kind]} must be at least ${min}s long` };
  }
  return { ok: true, seconds };
}

const ALLOWED: Record<VideoStatus, VideoStatus[]> = {
  pending: ["approved", "rejected"],
  approved: ["rejected"],
  rejected: ["approved"],
};

/** Moderation transitions. Nothing returns to pending. */
export function canTransition(from: VideoStatus, to: VideoStatus): boolean {
  return ALLOWED[from].includes(to);
}

/** File mtime is a claim, not proof. Accept it only if plausible, else use "now". */
export function clampCapturedAt(claimedMs: number | undefined, nowMs: number = Date.now()): Date {
  const YEAR = 365 * 24 * 3600 * 1000;
  if (
    claimedMs &&
    Number.isFinite(claimedMs) &&
    claimedMs <= nowMs + 5 * 60_000 &&
    claimedMs >= nowMs - YEAR
  ) {
    return new Date(claimedMs);
  }
  return new Date(nowMs);
}

/** Great-circle distance in km. Used to compare video GPS with the claimed factory address. */
export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type ExternalVideo = { source: "youtube" | "vimeo"; embedUrl: string };

/** Accepts public/unlisted YouTube and Vimeo links; returns a canonical embed URL. */
export function parseExternalVideoUrl(input: string): ExternalVideo | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const YT = /^[A-Za-z0-9_-]{11}$/;
  if (host === "youtu.be") {
    const id = u.pathname.slice(1).split("/")[0];
    return YT.test(id)
      ? { source: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}` }
      : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    const id =
      u.pathname === "/watch"
        ? (u.searchParams.get("v") ?? "")
        : ["embed", "shorts", "live"].includes(parts[0])
          ? (parts[1] ?? "")
          : "";
    return YT.test(id)
      ? { source: "youtube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}` }
      : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const parts = u.pathname.split("/").filter(Boolean);
    const idIdx = parts[0] === "video" ? 1 : 0;
    const id = parts[idIdx] ?? "";
    if (!/^\d+$/.test(id)) return null;
    // Unlisted videos carry a hash: vimeo.com/123/abcdef or ?h=abcdef
    const hash =
      u.searchParams.get("h") ??
      (/^[A-Za-z0-9]+$/.test(parts[idIdx + 1] ?? "") ? parts[idIdx + 1] : "");
    return {
      source: "vimeo",
      embedUrl: `https://player.vimeo.com/video/${id}${hash ? `?h=${hash}` : ""}`,
    };
  }
  return null;
}
