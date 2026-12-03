export interface Storage {
  /** URL the browser PUTs the file to. */
  presignPut(args: { key: string; contentType: string; size: number }): Promise<{ url: string }>;
  /** URL used to display or download the stored file. */
  publicUrl(key: string): string;
  /** Size and content type of a stored object, or null if missing. */
  head(key: string): Promise<{ size: number; contentType: string } | null>;
  /** Read a byte range of a stored object. */
  getRange(key: string, start: number, length: number): Promise<Uint8Array>;
  /** Delete a stored object (best effort). */
  remove(key: string): Promise<void>;
}
