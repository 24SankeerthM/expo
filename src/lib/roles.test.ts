import { describe, expect, it } from "vitest";
import { guard, isRole } from "./roles";

describe("guard", () => {
  it("sends signed-out users to login", () => {
    expect(guard("/buyer", null)).toEqual({ action: "redirect", to: "/login" });
    expect(guard("/admin/users", null)).toEqual({ action: "redirect", to: "/login" });
  });
  it("blocks cross-role access", () => {
    expect(guard("/admin", "buyer")).toEqual({ action: "redirect", to: "/buyer" });
    expect(guard("/exhibitor", "buyer")).toEqual({ action: "redirect", to: "/buyer" });
  });
  it("allows own area and admin everywhere", () => {
    expect(guard("/buyer", "buyer")).toEqual({ action: "allow" });
    expect(guard("/exhibitor", "admin")).toEqual({ action: "allow" });
  });
  it("redirects signed-in users away from auth pages", () => {
    expect(guard("/login", "exhibitor")).toEqual({ action: "redirect", to: "/exhibitor" });
  });
  it("does not match lookalike prefixes", () => {
    expect(guard("/buyers-guide", null)).toEqual({ action: "allow" });
  });
  it("isRole validates", () => {
    expect(isRole("admin")).toBe(true);
    expect(isRole("root")).toBe(false);
  });
});
