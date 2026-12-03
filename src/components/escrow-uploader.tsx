"use client";

import { useState } from "react";
import { uploadFile, type UploadKindClient } from "@/lib/upload-client";

/** Uploads one file to storage and puts its key into a hidden input named `name`. */
export function EscrowUploader({
  name,
  kind,
  label,
  accept,
}: {
  name: string;
  kind: UploadKindClient;
  label: string;
  accept: string;
}) {
  const [key, setKey] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPct(0);
    try {
      const r = await uploadFile(file, kind, setPct);
      setKey(r.key);
      setFileName(file.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setPct(null);
    }
  }

  return (
    <div className="grid gap-1 text-sm">
      <label className="text-xs font-medium">{label}</label>
      <input type="file" accept={accept} onChange={(e) => pick(e.target.files?.[0])} />
      <input type="hidden" name={name} value={key} />
      {pct !== null && <p className="text-xs">Uploading {pct}%</p>}
      {fileName && !error && <p className="text-xs text-green-700">Ready: {fileName}</p>}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
