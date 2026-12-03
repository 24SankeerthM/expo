"use client";

import { useActionState, useState } from "react";
import { saveExpo } from "../expo-actions";
import { FileUploader } from "@/components/file-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { publicUrl } from "@/lib/storage/public-url";

export type ExpoRow = {
  id: string;
  title: string;
  slug: string;
  theme: string;
  description: string;
  startsLocal: string;
  endsLocal: string;
  bannerKey: string | null;
};

export function ExpoForm({ expo }: { expo?: ExpoRow }) {
  const [state, action, pending] = useActionState(saveExpo, undefined);
  const [banner, setBanner] = useState(expo?.bannerKey ?? "");
  return (
    <form action={action} className="grid max-w-xl gap-3">
      {expo && <input type="hidden" name="id" value={expo.id} />}
      <div className="grid gap-1.5">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" defaultValue={expo?.title} required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="slug">URL slug</Label>
        <Input id="slug" name="slug" defaultValue={expo?.slug} required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="theme">Theme</Label>
        <Input id="theme" name="theme" defaultValue={expo?.theme} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="description">Description</Label>
        <textarea
          id="description"
          name="description"
          rows={3}
          defaultValue={expo?.description}
          className="border-input rounded-md border bg-transparent px-3 py-2 text-sm"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="startsAt">Starts (IST)</Label>
          <Input
            id="startsAt"
            name="startsAt"
            type="datetime-local"
            defaultValue={expo?.startsLocal}
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="endsAt">Ends (IST)</Label>
          <Input
            id="endsAt"
            name="endsAt"
            type="datetime-local"
            defaultValue={expo?.endsLocal}
            required
          />
        </div>
      </div>
      <div className="grid gap-2">
        <span className="text-sm font-medium">Banner</span>
        {banner && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={publicUrl(banner)} alt="" className="h-24 w-full rounded object-cover" />
        )}
        <FileUploader
          kind="image"
          label={banner ? "Replace banner" : "Upload banner"}
          onUploaded={(f) => setBanner(f.key)}
        />
        <input type="hidden" name="bannerKey" value={banner} />
      </div>
      <p className="text-muted-foreground text-xs">
        Status (upcoming, live, ended) follows the dates automatically.
      </p>
      {state?.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state?.message && <p className="text-sm text-green-700">{state.message}</p>}
      <Button disabled={pending}>{pending ? "Saving…" : "Save expo"}</Button>
    </form>
  );
}
