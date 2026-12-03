import { describe, expect, it } from "vitest";
import { funnelRows, pct, ratio, suppressSmall, watchThrough } from "./funnel";
import { newSessionId, trackSchema } from "./events";

const uuid = "11111111-1111-4111-8111-111111111111";

describe("tracking schema", () => {
  it("accepts a stall visit and rejects junk", () => {
    expect(
      trackSchema.safeParse({ kind: "stall_visit", stallId: uuid, session: "a".repeat(32) })
        .success,
    ).toBe(true);
    expect(
      trackSchema.safeParse({ kind: "stall_visit", stallId: "x", session: "a".repeat(32) }).success,
    ).toBe(false);
    expect(
      trackSchema.safeParse({ kind: "stall_visit", stallId: uuid, session: "NOT-HEX" }).success,
    ).toBe(false);
    expect(
      trackSchema.safeParse({ kind: "other", stallId: uuid, session: "a".repeat(32) }).success,
    ).toBe(false);
  });
  it("needs a video for video events and bounds the seconds", () => {
    expect(
      trackSchema.safeParse({ kind: "video_view", stallId: uuid, session: "a".repeat(32) }).success,
    ).toBe(false);
    expect(
      trackSchema.safeParse({
        kind: "watch_time",
        stallId: uuid,
        videoId: uuid,
        seconds: 601,
        session: "a".repeat(32),
      }).success,
    ).toBe(false);
    expect(
      trackSchema.safeParse({
        kind: "watch_time",
        stallId: uuid,
        videoId: uuid,
        seconds: 10,
        session: "a".repeat(32),
      }).success,
    ).toBe(true);
  });
  it("builds random hex session ids", () => {
    expect(newSessionId((n) => new Uint8Array(n).fill(171))).toBe("ab".repeat(16));
  });
});

describe("funnel maths", () => {
  it("computes step and top conversions", () => {
    const rows = funnelRows([
      { stage: "a", n: 200 },
      { stage: "b", n: 20 },
      { stage: "c", n: 5 },
    ]);
    expect(rows[1].fromPrev).toBe(0.1);
    expect(rows[2].fromPrev).toBe(0.25);
    expect(rows[2].fromTop).toBe(0.025);
  });
  it("handles zero denominators and caps at 100%", () => {
    expect(ratio(1, 0)).toBeNull();
    expect(ratio(9, 3)).toBe(1);
    expect(pct(null)).toBe("n/a");
    expect(pct(0.256)).toBe("26%");
  });
  it("watch-through is capped and safe", () => {
    expect(watchThrough(30, 2, 30)).toBe(0.5);
    expect(watchThrough(500, 2, 30)).toBe(1);
    expect(watchThrough(10, 0, 30)).toBe(0);
  });
  it("suppresses tiny counts", () => {
    expect(suppressSmall(0)).toBe(0);
    expect(suppressSmall(3)).toBeNull();
    expect(suppressSmall(5)).toBe(5);
  });
});
