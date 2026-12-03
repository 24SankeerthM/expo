import { describe, expect, it } from "vitest";
import { buildCsp, securityHeaders } from "./security-headers";

const env = {
  isProd: true,
  supabaseUrl: "https://abc.supabase.co",
  storageBase: "https://files.example.com",
  jitsiDomain: "meet.example.com",
};

describe("security headers", () => {
  it("locks down framing, objects and base", () => {
    const csp = buildCsp(env);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("default-src 'self'");
  });
  it("allow-lists Supabase (https and wss), storage, Jitsi and Razorpay only", () => {
    const csp = buildCsp(env);
    expect(csp).toContain("wss://abc.supabase.co");
    expect(csp).toContain("https://files.example.com");
    expect(csp).toContain("https://meet.example.com");
    expect(csp).toContain("https://checkout.razorpay.com");
    expect(csp).not.toMatch(/\*(?!\.r2)/); // no bare wildcard sources
  });
  it("allows eval only outside production", () => {
    expect(buildCsp({ ...env, isProd: true })).not.toContain("unsafe-eval");
    expect(buildCsp({ ...env, isProd: false })).toContain("unsafe-eval");
  });
  it("sends HSTS only in production", () => {
    const names = (p: boolean) => securityHeaders({ ...env, isProd: p }).map((h) => h.key);
    expect(names(true)).toContain("Strict-Transport-Security");
    expect(names(false)).not.toContain("Strict-Transport-Security");
  });
});
