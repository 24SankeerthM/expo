import { describe, expect, it } from "vitest";
import { generateSlots, hhmmToMin, minToHhmm, overlaps } from "./slots";

// Monday 2026-12-07 06:30 UTC = 12:00 IST
const now = new Date("2026-12-07T06:30:00Z");
const rules = [{ weekday: 2, start_min: 10 * 60, end_min: 13 * 60, slot_minutes: 60 }]; // Tuesdays 10-13 IST

describe("generateSlots", () => {
  it("creates aligned slots on the right weekday in IST", () => {
    const s = generateSlots(rules, [], now, { days: 3, noticeHours: 0 });
    expect(Object.keys(s)).toEqual(["2026-12-08"]);
    expect(s["2026-12-08"].map((x) => x.start)).toEqual([
      "2026-12-08T04:30:00.000Z", // 10:00 IST
      "2026-12-08T05:30:00.000Z",
      "2026-12-08T06:30:00.000Z",
    ]);
  });
  it("drops slots inside the notice window (boundary is inclusive)", () => {
    // now = Mon 12:00 IST. Tue 10:00 is 22h away, 11:00 is 23h, 12:00 is exactly 24h.
    const s = generateSlots(rules, [], now, { days: 3, noticeHours: 24 });
    expect(s["2026-12-08"].map((x) => x.start)).toEqual(["2026-12-08T06:30:00.000Z"]);
  });
  it("marks booked slots unavailable, including partial overlaps", () => {
    const busy = [{ starts_at: "2026-12-08T05:00:00Z", ends_at: "2026-12-08T06:00:00Z" }]; // 10:30-11:30 IST
    const s = generateSlots(rules, busy, now, { days: 3, noticeHours: 0 })["2026-12-08"];
    expect(s.map((x) => x.available)).toEqual([false, false, true]);
  });
  it("treats back-to-back bookings as free (end is exclusive)", () => {
    const busy = [{ starts_at: "2026-12-08T04:30:00Z", ends_at: "2026-12-08T05:30:00Z" }];
    const s = generateSlots(rules, busy, now, { days: 3, noticeHours: 0 })["2026-12-08"];
    expect(s.map((x) => x.available)).toEqual([false, true, true]);
  });
  it("does not emit a slot that would overrun the window", () => {
    const r = [{ weekday: 2, start_min: 600, end_min: 700, slot_minutes: 60 }];
    expect(generateSlots(r, [], now, { days: 3, noticeHours: 0 })["2026-12-08"]).toHaveLength(1);
  });
  it("uses the IST date near midnight UTC", () => {
    // 2026-12-07T20:00Z is already Tuesday 01:30 IST
    const late = new Date("2026-12-07T20:00:00Z");
    const s = generateSlots(
      [{ weekday: 2, start_min: 600, end_min: 660, slot_minutes: 60 }],
      [],
      late,
      { days: 1, noticeHours: 0 },
    );
    expect(Object.keys(s)).toEqual(["2026-12-08"]);
  });
});

describe("overlaps", () => {
  it("detects overlap and allows adjacency", () => {
    const a = { start: "2026-12-08T04:00:00Z", end: "2026-12-08T05:00:00Z" };
    expect(overlaps(a, { start: "2026-12-08T04:30:00Z", end: "2026-12-08T05:30:00Z" })).toBe(true);
    expect(overlaps(a, { start: "2026-12-08T05:00:00Z", end: "2026-12-08T06:00:00Z" })).toBe(false);
    expect(overlaps(a, { start: "2026-12-08T04:10:00Z", end: "2026-12-08T04:20:00Z" })).toBe(true);
  });
});

describe("time helpers", () => {
  it("round-trips HH:MM", () => {
    expect(hhmmToMin("09:30")).toBe(570);
    expect(minToHhmm(570)).toBe("09:30");
    expect(hhmmToMin("25:00")).toBeNull();
    expect(hhmmToMin("9:30")).toBeNull();
  });
});
