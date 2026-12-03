export interface Storage {
  /** URL the browser PUTs the file to. */
  presignPut(args: { key: string; contentType: string; size: number }): Promise<{ url: string }>;
  /** URL used to display or download the stored file. */
  publicUrl(key: string): string;
}
