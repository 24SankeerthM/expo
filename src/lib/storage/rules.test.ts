import { describe, expect, it } from "vitest";
import {
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  isValidKey,
  keyBelongsTo,
  makeKey,
  validateUpload,
} from "./rules";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

describe("validateUpload", () => {
  it("accepts allowed images and pdfs", () => {
    expect(validateUpload({ kind: "image", contentType: "image/png", size: 1000 })).toEqual({
      ok: true,
      ext: "png",
    });
    expect(validateUpload({ kind: "pdf", contentType: "application/pdf", size: 1000 })).toEqual({
      ok: true,
      ext: "pdf",
    });
  });
  it("rejects wrong types, including svg and mismatched kind", () => {
    expect(validateUpload({ kind: "image", contentType: "image/svg+xml", size: 10 }).ok).toBe(
      false,
    );
    expect(validateUpload({ kind: "image", contentType: "application/pdf", size: 10 }).ok).toBe(
      false,
    );
    expect(validateUpload({ kind: "pdf", contentType: "image/png", size: 10 }).ok).toBe(false);
  });
  it("enforces size limits at the boundary", () => {
    expect(
      validateUpload({ kind: "image", contentType: "image/jpeg", size: MAX_IMAGE_BYTES }).ok,
    ).toBe(true);
    expect(
      validateUpload({ kind: "image", contentType: "image/jpeg", size: MAX_IMAGE_BYTES + 1 }).ok,
    ).toBe(false);
    expect(
      validateUpload({ kind: "pdf", contentType: "application/pdf", size: MAX_PDF_BYTES + 1 }).ok,
    ).toBe(false);
    expect(validateUpload({ kind: "pdf", contentType: "application/pdf", size: 0 }).ok).toBe(false);
  });
});

describe("storage keys", () => {
  it("round-trips and binds to the user", () => {
    const key = makeKey(U1, "jpg");
    expect(isValidKey(key)).toBe(true);
    expect(keyBelongsTo(U1, key)).toBe(true);
    expect(keyBelongsTo(U2, key)).toBe(false);
  });
  it("rejects path traversal and junk", () => {
    expect(isValidKey("../etc/passwd")).toBe(false);
    expect(isValidKey(`${U1}/../${U2}/x.png`)).toBe(false);
    expect(keyBelongsTo(U1, "nope")).toBe(false);
  });
});
