export type UploadKindClient = "image" | "pdf" | "video";

/**
 * Presign then PUT with progress. Retries network failures twice (a full re-send; true
 * multipart resume is deferred, see docs/DECISIONS.md).
 */
export async function uploadFile(
  file: Blob & { name?: string },
  kind: UploadKindClient,
  onProgress?: (pct: number) => void,
): Promise<{ key: string; publicUrl: string }> {
  const res = await fetch("/api/uploads/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, contentType: file.type, size: file.size }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Upload not allowed");

  let lastError: Error = new Error("Upload failed");
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", body.uploadUrl);
        xhr.setRequestHeader("Content-Type", file.type);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () =>
          xhr.status < 300
            ? resolve()
            : reject(Object.assign(new Error("Upload failed"), { fatal: xhr.status < 500 }));
        xhr.onerror = () => reject(new Error("Network error during upload"));
        xhr.send(file);
      });
      return { key: body.key, publicUrl: body.publicUrl };
    } catch (e) {
      lastError = e instanceof Error ? e : lastError;
      if ((e as { fatal?: boolean }).fatal) break;
      onProgress?.(0);
    }
  }
  throw lastError;
}
