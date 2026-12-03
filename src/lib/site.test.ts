import { describe, expect, it } from "vitest";
import { safeJsonLd } from "./site";

describe("safeJsonLd", () => {
  it("cannot break out of the script tag", () => {
    const out = safeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("</script>");
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)</script>");
  });
});
