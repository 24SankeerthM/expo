import { describe, expect, it } from "vitest";
import { loginSchema, magicLinkSchema, signupSchema } from "./auth";

const ok = { email: "A@B.com ", password: "abcdefg1", displayName: "Asha K", role: "buyer" };

describe("signupSchema", () => {
  it("normalises email", () => {
    expect(signupSchema.parse(ok).email).toBe("a@b.com");
  });
  it("rejects admin role", () => {
    expect(signupSchema.safeParse({ ...ok, role: "admin" }).success).toBe(false);
  });
  it("rejects weak passwords", () => {
    expect(signupSchema.safeParse({ ...ok, password: "short1" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...ok, password: "abcdefgh" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...ok, password: "12345678" }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("requires fields", () => {
    expect(loginSchema.safeParse({ email: "x", password: "" }).success).toBe(false);
  });
});

describe("magicLinkSchema", () => {
  it("defaults role to buyer and rejects admin", () => {
    expect(magicLinkSchema.parse({ email: "a@b.com" }).role).toBe("buyer");
    expect(magicLinkSchema.safeParse({ email: "a@b.com", role: "admin" }).success).toBe(false);
  });
});
