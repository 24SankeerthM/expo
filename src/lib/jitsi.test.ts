import { describe, expect, it } from "vitest";
import { isValidRoom, jitsiDomain, jitsiUrl } from "./jitsi";

const ROOM = "expo-" + "a1".repeat(16);

describe("jitsi", () => {
  it("accepts only database-style room names", () => {
    expect(isValidRoom(ROOM)).toBe(true);
    for (const bad of [
      "",
      "expo-123",
      "room",
      ROOM + "x",
      ROOM.toUpperCase(),
      "../" + ROOM,
      ROOM + "/x",
    ])
      expect(isValidRoom(bad)).toBe(false);
  });
  it("builds an https url with an encoded label", () => {
    const u = jitsiUrl(ROOM, 'Buyer #4821 "x"', "meet.jit.si")!;
    expect(u.startsWith(`https://meet.jit.si/${ROOM}#`)).toBe(true);
    expect(u).not.toContain('"x"');
    expect(decodeURIComponent(u.split("displayName=")[1].split("&")[0])).toBe(
      '"Buyer #4821 \\"x\\""',
    );
  });
  it("refuses a malformed room", () => expect(jitsiUrl("x", "a")).toBeNull());
  it("falls back to the public domain for odd values", () => {
    expect(jitsiDomain("jitsi.example.com")).toBe("jitsi.example.com");
    expect(jitsiDomain("evil.com/path")).toBe("meet.jit.si");
    expect(jitsiDomain("https://evil.com")).toBe("meet.jit.si");
    expect(jitsiDomain("")).toBe("meet.jit.si");
    expect(jitsiDomain(undefined)).toBe("meet.jit.si");
  });
});
