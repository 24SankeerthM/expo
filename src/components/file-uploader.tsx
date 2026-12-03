"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/upload-client";

export type Uploaded = { key: string; url: string; name: string };

export function FileUploader({
  kind,
  label,
  onUploaded,
}: {
  kind: "image" | "pdf";
  label: string;
  onUploaded: (f: Uploaded) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    setProgress(0);
    try {
      const r = await uploadFile(file, kind, setProgress);
      onUploaded({ key: r.key, url: r.publicUrl, name: file.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setProgress(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-1.5">
      <input
        ref={input}
        type="file"
        hidden
        accept={kind === "image" ? "image/jpeg,image/png,image/webp" : "application/pdf"}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={progress !== null}
        onClick={() => input.current?.click()}
      >
        {progress !== null ? `Uploading ${progress}%` : label}
      </Button>
      {progress !== null && <progress value={progress} max={100} className="h-2 w-full" />}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
