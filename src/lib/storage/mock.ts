import type { Storage } from "./types";

/** Dev-only: files are written to ./.uploads by /api/uploads/mock. */
export const mockStorage: Storage = {
  async presignPut({ key }) {
    return { url: `/api/uploads/mock/${key}` };
  },
  publicUrl(key) {
    return `/api/uploads/mock/${key}`;
  },
};
