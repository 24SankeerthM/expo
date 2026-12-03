import { describe, expect, it } from "vitest";
import {
  canTransition,
  checkDuration,
  clampCapturedAt,
  haversineKm,
  parseExternalVideoUrl,
} from "./rules";

describe("checkDuration", () => {
  it("enforces pitch <= 60s", () => {
    expect(checkDuration("pitch", 60)).toEqual({ ok: true, seconds: 60 });
    expect(checkDuration("pitch", 60.4).ok).toBe(false); // rounds up to 61
    expect(checkDuration("pitch", 59.2)).toEqual({ ok: true, seconds: 60 });
  });
  it("enforces factory <= 90s", () => {
    expect(checkDuration("factory", 90).ok).toBe(true);
    expect(checkDuration("factory", 91).ok).toBe(false);
  });
  it("enforces product demo 15-30s", () => {
    expect(checkDuration("product_demo", 14).ok).toBe(false);
    expect(checkDuration("product_demo", 15).ok).toBe(true);
    expect(checkDuration("product_demo", 30).ok).toBe(true);
    expect(checkDuration("product_demo", 31).ok).toBe(false);
  });
  it("rejects unreadable durations", () => {
    for (const bad of [0, -1, NaN, Infinity]) expect(checkDuration("pitch", bad).ok).toBe(false);
  });
});

describe("canTransition", () => {
  it("allows moderation moves", () => {
    expect(canTransition("pending", "approved")).toBe(true);
    expect(canTransition("pending", "rejected")).toBe(true);
    expect(canTransition("approved", "rejected")).toBe(true);
    expect(canTransition("rejected", "approved")).toBe(true);
  });
  it("never returns to pending and never no-ops", () => {
    expect(canTransition("approved", "pending")).toBe(false);
    expect(canTransition("rejected", "pending")).toBe(false);
    expect(canTransition("pending", "pending")).toBe(false);
    expect(canTransition("approved", "approved")).toBe(false);
  });
});

describe("clampCapturedAt", () => {
  const now = Date.parse("2026-06-01T00:00:00Z");
  it("keeps plausible times", () => {
    const t = now - 3 * 24 * 3600 * 1000;
    expect(clampCapturedAt(t, now).getTime()).toBe(t);
  });
  it("falls back to now for future, ancient or missing", () => {
    expect(clampCapturedAt(now + 3600_000, now).getTime()).toBe(now);
    expect(clampCapturedAt(now - 400 * 24 * 3600 * 1000, now).getTime()).toBe(now);
    expect(clampCapturedAt(undefined, now).getTime()).toBe(now);
    expect(clampCapturedAt(NaN, now).getTime()).toBe(now);
  });
});

describe("haversineKm", () => {
  it("is zero for the same point and roughly right for Bengaluru-Chennai", () => {
    expect(haversineKm({ lat: 12.97, lng: 77.59 }, { lat: 12.97, lng: 77.59 })).toBeCloseTo(0);
    const d = haversineKm({ lat: 12.9716, lng: 77.5946 }, { lat: 13.0827, lng: 80.2707 });
    expect(d).toBeGreaterThan(280);
    expect(d).toBeLessThan(300);
  });
});

describe("parseExternalVideoUrl", () => {
  const yt = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";
  it("normalises YouTube forms", () => {
    for (const u of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?t=5",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    ]) {
      expect(parseExternalVideoUrl(u)).toEqual({ source: "youtube", embedUrl: yt });
    }
  });
  it("normalises Vimeo including unlisted hash", () => {
    expect(parseExternalVideoUrl("https://vimeo.com/123456")).toEqual({
      source: "vimeo",
      embedUrl: "https://player.vimeo.com/video/123456",
    });
    expect(parseExternalVideoUrl("https://vimeo.com/123456/abcdef1234")?.embedUrl).toBe(
      "https://player.vimeo.com/video/123456?h=abcdef1234",
    );
    expect(parseExternalVideoUrl("https://player.vimeo.com/video/123456?h=abc123")?.embedUrl).toBe(
      "https://player.vimeo.com/video/123456?h=abc123",
    );
  });
  it("rejects other hosts, http, lookalikes and junk", () => {
    for (const u of [
      "http://youtu.be/dQw4w9WgXcQ",
      "https://evil.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=short",
      "https://vimeo.com/channels/staffpicks",
      "javascript:alert(1)",
      "not a url",
    ]) {
      expect(parseExternalVideoUrl(u)).toBeNull();
    }
  });
});
