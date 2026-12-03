import { describe, expect, it } from "vitest";
import { expoStatusAt, isoToIstLocal, istLocalToIso } from "./status";

const s = "2026-12-10T04:30:00.000Z";
const e = "2026-12-12T12:30:00.000Z";

describe("expoStatusAt", () => {
  it("is upcoming before, live inside, ended after", () => {
    expect(expoStatusAt(s, e, new Date("2026-12-10T04:29:59Z"))).toBe("upcoming");
    expect(expoStatusAt(s, e, new Date("2026-12-11T00:00:00Z"))).toBe("live");
  });
  it("start is inclusive and end is exclusive", () => {
    expect(expoStatusAt(s, e, new Date(s))).toBe("live");
    expect(expoStatusAt(s, e, new Date(e))).toBe("ended");
    expect(expoStatusAt(s, e, new Date("2026-12-12T12:29:59.999Z"))).toBe("live");
  });
});

describe("IST conversion", () => {
  it("converts local IST input to the right instant and back", () => {
    expect(istLocalToIso("2026-12-10T10:00")).toBe("2026-12-10T04:30:00.000Z");
    expect(isoToIstLocal("2026-12-10T04:30:00.000Z")).toBe("2026-12-10T10:00");
  });
  it("handles day rollover", () => {
    expect(istLocalToIso("2026-12-10T02:00")).toBe("2026-12-09T20:30:00.000Z");
  });
  it("rejects malformed and impossible dates", () => {
    expect(istLocalToIso("10/12/2026")).toBeNull();
    expect(istLocalToIso("2026-02-31T10:00")).toBeNull();
    expect(istLocalToIso("")).toBeNull();
  });
});
