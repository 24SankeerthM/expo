import { describe, expect, it } from "vitest";
import { HEARTBEAT_MS, PRESENCE_TTL_MS, isEffectivelyLive } from "./presence";

const now = Date.parse("2026-12-10T10:00:00Z");

describe("isEffectivelyLive", () => {
  it("is live while the heartbeat is fresh", () => {
    expect(isEffectivelyLive({ is_live_now: true, last_seen: new Date(now - 60_000) }, now)).toBe(
      true,
    );
  });
  it("auto-offs after the TTL even if is_live_now is still true", () => {
    expect(
      isEffectivelyLive({ is_live_now: true, last_seen: new Date(now - PRESENCE_TTL_MS - 1) }, now),
    ).toBe(false);
    expect(
      isEffectivelyLive({ is_live_now: true, last_seen: new Date(now - PRESENCE_TTL_MS) }, now),
    ).toBe(false);
  });
  it("is off when toggled off, missing or garbage", () => {
    expect(isEffectivelyLive({ is_live_now: false, last_seen: new Date(now) }, now)).toBe(false);
    expect(isEffectivelyLive(null, now)).toBe(false);
    expect(isEffectivelyLive({ is_live_now: true, last_seen: "nope" }, now)).toBe(false);
  });
  it("accepts ISO strings from Realtime payloads", () => {
    expect(isEffectivelyLive({ is_live_now: true, last_seen: "2026-12-10T09:59:30Z" }, now)).toBe(
      true,
    );
  });
  it("heartbeat is comfortably shorter than the TTL", () => {
    expect(HEARTBEAT_MS * 3).toBeLessThan(PRESENCE_TTL_MS);
  });
});
