import { describe, expect, it } from "vitest";
import { buildIcs } from "./ics";

const base = {
  uid: "abc-123",
  start: "2026-12-08T04:30:00Z",
  end: "2026-12-08T05:30:00Z",
  summary: "Factory audit, Acme",
  now: new Date("2026-12-01T00:00:00Z"),
};

describe("buildIcs", () => {
  it("emits a valid VEVENT with UTC times and CRLF endings", () => {
    const ics = buildIcs({ ...base, location: "Plot 4, Peenya" });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART:20261208T043000Z");
    expect(ics).toContain("DTEND:20261208T053000Z");
    expect(ics).toContain("DTSTAMP:20261201T000000Z");
    expect(ics).toContain("UID:abc-123@video-expo");
    expect(ics).toContain("SUMMARY:Factory audit\\, Acme");
    expect(ics).toContain("LOCATION:Plot 4\\, Peenya");
    expect(ics).toContain("STATUS:CONFIRMED");
    expect(ics).not.toMatch(/[^\r]\n/);
  });
  it("marks cancellations with METHOD:CANCEL", () => {
    const ics = buildIcs({ ...base, status: "CANCELLED", sequence: 2 });
    expect(ics).toContain("METHOD:CANCEL");
    expect(ics).toContain("STATUS:CANCELLED");
    expect(ics).toContain("SEQUENCE:2");
  });
  it("escapes newlines and folds long lines to 75 octets", () => {
    const ics = buildIcs({ ...base, description: "line one\nline two " + "x".repeat(200) });
    expect(ics).toContain("line one\\nline two");
    for (const line of ics.split("\r\n"))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
  it("does not let user text inject extra properties", () => {
    const ics = buildIcs({ ...base, summary: "Hi\r\nATTENDEE:mailto:evil@x.com" });
    expect(ics).not.toMatch(/^ATTENDEE:/m);
  });
});
