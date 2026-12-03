"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { registerVideo } from "@/app/exhibitor/video-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uploadFile } from "@/lib/upload-client";
import { validateUpload } from "@/lib/storage/rules";
import { KIND_LABEL, VIDEO_LIMITS, checkDuration, type VideoKind } from "@/lib/video/rules";

function readDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(v.duration);
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("This browser cannot read that video. Use MP4 (H.264) or WebM."));
    };
    v.src = url;
  });
}

function capturePoster(file: File, duration: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = (b: Blob | null) => {
      URL.revokeObjectURL(url);
      resolve(b);
    };
    const timer = setTimeout(() => done(null), 8000);
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.onloadeddata = () => {
      v.currentTime = Math.min(1, duration / 2);
    };
    v.onseeked = () => {
      const c = document.createElement("canvas");
      const w = Math.min(640, v.videoWidth || 640);
      c.width = w;
      c.height = Math.round((w * (v.videoHeight || 360)) / (v.videoWidth || 640));
      c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
      clearTimeout(timer);
      c.toBlob((b) => done(b), "image/jpeg", 0.8);
    };
    v.onerror = () => {
      clearTimeout(timer);
      done(null);
    };
    v.src = url;
  });
}

function getPosition(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }),
      () => resolve(null),
      { timeout: 10000, maximumAge: 60000 },
    );
  });
}

export function VideoUploader({
  kind,
  products,
}: {
  kind: VideoKind;
  products?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"upload" | "link">("upload");
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [productId, setProductId] = useState(products?.[0]?.id ?? "");
  const [geo, setGeo] = useState(kind === "factory");
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const limit = VIDEO_LIMITS[kind];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNote("");
    try {
      const pid = kind === "product_demo" ? productId : undefined;
      if (mode === "link") {
        setBusy("Saving…");
        const r = await registerVideo({ mode: "link", kind, productId: pid, caption, url });
        if (r.error) throw new Error(r.error);
      } else {
        const file = fileRef.current?.files?.[0];
        if (!file) throw new Error("Choose a video file");
        const ok = validateUpload({ kind: "video", contentType: file.type, size: file.size });
        if (!ok.ok) throw new Error(ok.error);

        setBusy("Checking length…");
        const dur = await readDuration(file);
        const check = checkDuration(kind, dur);
        if (!check.ok) throw new Error(check.error);

        let pos: { lat: number; lng: number } | null = null;
        if (geo) {
          setBusy("Waiting for location permission…");
          pos = await getPosition();
          if (!pos) setNote("Location was not shared, so this video will have no GPS stamp.");
        }

        setBusy("Preparing preview…");
        const poster = await capturePoster(file, dur);
        let posterKey: string | undefined;
        if (poster) {
          try {
            posterKey = (await uploadFile(poster, "image")).key;
          } catch {
            /* poster is optional */
          }
        }

        setBusy("Uploading…");
        setProgress(0);
        const up = await uploadFile(file, "video", setProgress);
        setBusy("Verifying…");
        const r = await registerVideo({
          mode: "upload",
          kind,
          productId: pid,
          caption,
          storageKey: up.key,
          posterKey,
          lat: pos?.lat,
          lng: pos?.lng,
          geoConsent: !!pos,
          capturedAtMs: file.lastModified,
        });
        if (r.error) throw new Error(r.error);
      }
      setCaption("");
      setUrl("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="flex gap-2 text-sm">
        <button
          type="button"
          onClick={() => setMode("upload")}
          className={mode === "upload" ? "font-semibold underline" : "underline"}
        >
          Upload a file
        </button>
        <span>or</span>
        <button
          type="button"
          onClick={() => setMode("link")}
          className={mode === "link" ? "font-semibold underline" : "underline"}
        >
          Paste a YouTube/Vimeo link
        </button>
      </div>
      {kind === "product_demo" && (
        <div className="grid gap-1.5">
          <Label htmlFor={`p-${kind}`}>Product</Label>
          <select
            id={`p-${kind}`}
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="border-input h-9 rounded-md border bg-transparent px-3 text-sm"
          >
            {(products ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {mode === "upload" ? (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="video/mp4,video/webm"
            required
            className="text-sm"
          />
          <p className="text-muted-foreground text-xs">
            MP4 or WebM, up to 150 MB, {limit.min > 1 ? `${limit.min}–` : "up to "}
            {limit.max} seconds.
          </p>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={geo}
              onChange={(e) => setGeo(e.target.checked)}
              className="mt-1"
            />
            <span>
              Stamp this video with my current location (your browser will ask permission).
              {kind === "factory" &&
                " Recommended: it lets us match the video to your registered address."}{" "}
              Only you and our review team can see it.
            </span>
          </label>
        </>
      ) : (
        <div className="grid gap-1.5">
          <Label htmlFor={`u-${kind}`}>Video link</Label>
          <Input
            id={`u-${kind}`}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://youtu.be/…"
            required
          />
          <p className="text-muted-foreground text-xs">
            Link videos cannot be length- or location-checked, so they are reviewed manually.
          </p>
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`c-${kind}`}>Caption (optional)</Label>
        <Input
          id={`c-${kind}`}
          value={caption}
          maxLength={200}
          onChange={(e) => setCaption(e.target.value)}
        />
      </div>
      {busy && (
        <div className="grid gap-1 text-sm" aria-live="polite">
          <span>
            {busy}
            {busy === "Uploading…" ? ` ${progress}%` : ""}
          </span>
          {busy === "Uploading…" && <progress value={progress} max={100} className="h-2 w-full" />}
        </div>
      )}
      {note && <p className="text-sm text-amber-700">{note}</p>}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button disabled={!!busy} className="w-fit">
        {busy ? "Working…" : `Add ${KIND_LABEL[kind].toLowerCase()}`}
      </Button>
    </form>
  );
}
