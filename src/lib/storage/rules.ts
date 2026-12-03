import { MAX_VIDEO_BYTES, VIDEO_TYPES } from "@/lib/video/rules";

export type UploadKind = "image" | "pdf" | "video";

export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
export const PDF_TYPES: Record<string, string> = { "application/pdf": "pdf" };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_BYTES = 20 * 1024 * 1024;

export type UploadCheck = { ok: true; ext: string } | { ok: false; error: string };

export function validateUpload(input: {
  kind: UploadKind;
  contentType: string;
  size: number;
}): UploadCheck {
  const types =
    input.kind === "image" ? IMAGE_TYPES : input.kind === "video" ? VIDEO_TYPES : PDF_TYPES;
  const max =
    input.kind === "image"
      ? MAX_IMAGE_BYTES
      : input.kind === "video"
        ? MAX_VIDEO_BYTES
        : MAX_PDF_BYTES;
  const ext = types[input.contentType];
  if (!ext) {
    return {
      ok: false,
      error:
        input.kind === "image"
          ? "Use a JPG, PNG or WebP image"
          : input.kind === "video"
            ? "Use an MP4 or WebM video"
            : "Use a PDF file",
    };
  }
  if (!Number.isInteger(input.size) || input.size <= 0) return { ok: false, error: "Empty file" };
  if (input.size > max) {
    return { ok: false, error: `File too large (max ${Math.round(max / 1024 / 1024)} MB)` };
  }
  return { ok: true, ext };
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const KEY_RE = new RegExp(`^(${UUID})/(${UUID})\\.(jpg|png|webp|pdf|mp4|webm)$`);

/** Keys are `<userId>/<uuid>.<ext>`, so a key proves who it was issued to. */
export function makeKey(userId: string, ext: string, id: string = crypto.randomUUID()) {
  return `${userId}/${id}.${ext}`;
}

export function isValidKey(key: string): boolean {
  return KEY_RE.test(key);
}

export function keyBelongsTo(userId: string, key: string): boolean {
  const m = KEY_RE.exec(key);
  return !!m && m[1] === userId.toLowerCase();
}
