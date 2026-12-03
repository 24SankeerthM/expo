import { open, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { Storage } from "./types";

export const MOCK_ROOT = path.join(process.cwd(), ".uploads");

export const MOCK_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  mp4: "video/mp4",
  webm: "video/webm",
};

/** Dev-only: files are written to ./.uploads by /api/uploads/mock. */
export const mockStorage: Storage = {
  async presignPut({ key }) {
    return { url: `/api/uploads/mock/${key}` };
  },
  publicUrl(key) {
    return `/api/uploads/mock/${key}`;
  },
  async head(key) {
    try {
      const s = await stat(path.join(MOCK_ROOT, key));
      return {
        size: s.size,
        contentType: MOCK_TYPES[key.split(".").pop() ?? ""] ?? "application/octet-stream",
      };
    } catch {
      return null;
    }
  },
  async remove(key) {
    await rm(path.join(MOCK_ROOT, key), { force: true });
  },
  async getRange(key, start, length) {
    const fh = await open(path.join(MOCK_ROOT, key), "r");
    try {
      const buf = Buffer.alloc(length);
      const { bytesRead } = await fh.read(buf, 0, length, start);
      return new Uint8Array(buf.buffer, buf.byteOffset, bytesRead);
    } finally {
      await fh.close();
    }
  },
};
