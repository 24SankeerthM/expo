"use client";

import { useActionState, useState } from "react";
import { saveStall } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { slugify } from "@/lib/validation/stall";

type Stall = {
  slug: string;
  tagline: string;
  about: string;
  categories: string[];
  capacity: number | null;
  export_ready: boolean;
  domestic_ready: boolean;
} | null;

export function StallForm({
  stall,
  categories,
  companyName,
}: {
  stall: Stall;
  categories: { slug: string; name: string }[];
  companyName: string;
}) {
  const [state, action, pending] = useActionState(saveStall, undefined);
  const [slug, setSlug] = useState(stall?.slug ?? slugify(companyName));
  return (
    <form action={action} className="grid max-w-xl gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="slug">Stall URL: /stall/{slug || "…"}</Label>
        <Input
          id="slug"
          name="slug"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          required
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="tagline">Tagline</Label>
        <Input id="tagline" name="tagline" defaultValue={stall?.tagline} maxLength={160} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="about">About</Label>
        <textarea
          id="about"
          name="about"
          rows={5}
          maxLength={5000}
          defaultValue={stall?.about}
          className="border-input rounded-md border bg-transparent px-3 py-2 text-sm"
        />
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="text-sm font-medium">Categories (max 5)</legend>
        <div className="flex flex-wrap gap-3">
          {categories.map((c) => (
            <label key={c.slug} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                name="categories"
                value={c.slug}
                defaultChecked={stall?.categories.includes(c.slug)}
              />
              {c.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-1.5">
        <Label htmlFor="capacity">Monthly capacity (units, optional)</Label>
        <Input
          id="capacity"
          name="capacity"
          type="number"
          min={0}
          defaultValue={stall?.capacity ?? ""}
        />
      </div>
      <div className="flex gap-6 text-sm">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" name="exportReady" defaultChecked={stall?.export_ready} /> Export
          ready
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            name="domesticReady"
            defaultChecked={stall?.domestic_ready ?? true}
          />{" "}
          Domestic ready
        </label>
      </div>
      {state?.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state?.message && <p className="text-sm text-green-700">{state.message}</p>}
      <Button disabled={pending}>{pending ? "Saving…" : "Save stall"}</Button>
    </form>
  );
}
