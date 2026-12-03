import { z } from "zod";

export const EVENT_KINDS = [
  "video_view",
  "watch_time",
  "stall_visit",
  "rfq_start",
  "call_start",
] as const;

/** Session ids are random, per browser tab, and never linked to an account. */
export const sessionId = z.string().regex(/^[a-f0-9]{16,64}$/);

export const trackSchema = z
  .object({
    kind: z.enum(EVENT_KINDS),
    stallId: z.string().uuid(),
    videoId: z.string().uuid().optional(),
    seconds: z.number().int().min(0).max(600).optional(),
    session: sessionId,
  })
  .refine((e) => (e.kind === "video_view" || e.kind === "watch_time" ? Boolean(e.videoId) : true), {
    message: "videoId is required for video events",
  });
export type TrackEvent = z.infer<typeof trackSchema>;

export function newSessionId(randomBytes: (n: number) => Uint8Array): string {
  return Array.from(randomBytes(16), (b) => b.toString(16).padStart(2, "0")).join("");
}
