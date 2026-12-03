import { mockStorage } from "./mock";
import { createR2Storage } from "./r2";
import type { Storage } from "./types";

let cached: Storage | undefined;

/** STORAGE_DRIVER=r2 uses Cloudflare R2; anything else uses the local mock. */
export function getStorage(): Storage {
  if (process.env.STORAGE_DRIVER === "r2") return (cached ??= createR2Storage());
  return mockStorage;
}
