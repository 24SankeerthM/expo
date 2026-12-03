// Client-safe URL builder. NEXT_PUBLIC_STORAGE_BASE_URL is the R2 public URL in prod;
// empty in dev, where the mock route serves files.
export function publicUrl(key: string): string {
  const base = (process.env.NEXT_PUBLIC_STORAGE_BASE_URL ?? "").replace(/\/$/, "");
  return base ? `${base}/${key}` : `/api/uploads/mock/${key}`;
}
