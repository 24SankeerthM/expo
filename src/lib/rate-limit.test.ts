import { describe, expect, it } from "vitest";
import { rateLimit } from "./rate-limit";

describe("rateLimit", () => {
  it("allows up to the limit then blocks until the window resets", () => {
    const k = "t1";
    expect([1, 2, 3].map(() => rateLimit(k, 3, 1000, 0))).toEqual([true, true, true]);
    expect(rateLimit(k, 3, 1000, 10)).toBe(false);
    expect(rateLimit(k, 3, 1000, 1001)).toBe(true);
  });
  it("keeps keys separate", () => {
    expect(rateLimit("a", 1, 1000, 0)).toBe(true);
    expect(rateLimit("b", 1, 1000, 0)).toBe(true);
  });
});
