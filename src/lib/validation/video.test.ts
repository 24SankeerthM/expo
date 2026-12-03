import { describe, expect, it } from "vitest";
import { registerVideoSchema } from "./video";

const U = "11111111-1111-4111-8111-111111111111";

describe("registerVideoSchema", () => {
  it("accepts an upload and a link", () => {
    expect(
      registerVideoSchema.safeParse({ mode: "upload", kind: "pitch", storageKey: "k.mp4" }).success,
    ).toBe(true);
    expect(
      registerVideoSchema.safeParse({ mode: "link", kind: "factory", url: "https://youtu.be/x" })
        .success,
    ).toBe(true);
  });
  it("requires a product for demos and forbids it otherwise", () => {
    expect(
      registerVideoSchema.safeParse({ mode: "upload", kind: "product_demo", storageKey: "k" })
        .success,
    ).toBe(false);
    expect(
      registerVideoSchema.safeParse({
        mode: "upload",
        kind: "product_demo",
        storageKey: "k",
        productId: U,
      }).success,
    ).toBe(true);
    expect(
      registerVideoSchema.safeParse({
        mode: "upload",
        kind: "pitch",
        storageKey: "k",
        productId: U,
      }).success,
    ).toBe(false);
  });
  it("requires lat and lng together, within range", () => {
    expect(
      registerVideoSchema.safeParse({ mode: "upload", kind: "pitch", storageKey: "k", lat: 12 })
        .success,
    ).toBe(false);
    expect(
      registerVideoSchema.safeParse({
        mode: "upload",
        kind: "pitch",
        storageKey: "k",
        lat: 91,
        lng: 0,
      }).success,
    ).toBe(false);
    expect(
      registerVideoSchema.safeParse({
        mode: "upload",
        kind: "pitch",
        storageKey: "k",
        lat: 12.9,
        lng: 77.5,
        geoConsent: true,
      }).success,
    ).toBe(true);
  });
  it("rejects a missing source and unknown kinds", () => {
    expect(registerVideoSchema.safeParse({ mode: "upload", kind: "pitch" }).success).toBe(false);
    expect(registerVideoSchema.safeParse({ mode: "link", kind: "pitch" }).success).toBe(false);
    expect(
      registerVideoSchema.safeParse({ mode: "upload", kind: "ad", storageKey: "k" }).success,
    ).toBe(false);
  });
});
