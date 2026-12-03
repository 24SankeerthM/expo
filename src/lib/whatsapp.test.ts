import { describe, expect, it } from "vitest";
import { waDigits, waLink } from "./whatsapp";

describe("whatsapp", () => {
  it("adds the India code to 10 digit numbers", () => {
    expect(waDigits("98765 43210")).toBe("919876543210");
    expect(waDigits("09876543210")).toBe("919876543210");
  });
  it("keeps international numbers", () => {
    expect(waDigits("+91 98765-43210")).toBe("919876543210");
    expect(waDigits("00919876543210")).toBe("919876543210");
  });
  it("rejects junk", () => {
    expect(waDigits("")).toBeNull();
    expect(waDigits(null)).toBeNull();
    expect(waDigits("12345")).toBeNull();
    expect(waDigits("1".repeat(16))).toBeNull();
  });
  it("builds a link with an encoded message", () => {
    expect(waLink("9876543210", "Hi & hello")).toBe(
      "https://wa.me/919876543210?text=Hi%20%26%20hello",
    );
    expect(waLink("9876543210")).toBe("https://wa.me/919876543210");
    expect(waLink("x")).toBeNull();
  });
});
