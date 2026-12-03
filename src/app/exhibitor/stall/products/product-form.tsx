"use client";

import { useActionState, useState } from "react";
import { saveProduct } from "../../actions";
import { FileUploader } from "@/components/file-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { publicUrl } from "@/lib/storage/public-url";

type Initial = {
  id?: string;
  name: string;
  description: string;
  moq: number;
  specsText: string;
  tiersText: string;
  imageKeys: string[];
  cataloguePdfKey: string | null;
};

export function ProductForm({ initial }: { initial: Initial }) {
  const [state, action, pending] = useActionState(saveProduct, undefined);
  const [images, setImages] = useState<string[]>(initial.imageKeys);
  const [pdf, setPdf] = useState<string | null>(initial.cataloguePdfKey);
  return (
    <form action={action} className="grid max-w-xl gap-3">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <div className="grid gap-1.5">
        <Label htmlFor="name">Product name</Label>
        <Input id="name" name="name" defaultValue={initial.name} required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="description">Description</Label>
        <textarea
          id="description"
          name="description"
          rows={3}
          defaultValue={initial.description}
          className="border-input rounded-md border bg-transparent px-3 py-2 text-sm"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="moq">MOQ (minimum order quantity)</Label>
        <Input id="moq" name="moq" type="number" min={1} defaultValue={initial.moq} required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="priceTiers">Price tiers, one per line, as min qty: price in Rs</Label>
        <textarea
          id="priceTiers"
          name="priceTiers"
          rows={3}
          placeholder={"100: 45.50\n500: 42"}
          defaultValue={initial.tiersText}
          className="border-input rounded-md border bg-transparent px-3 py-2 font-mono text-sm"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="specs">Specs, one per line, as name: value</Label>
        <textarea
          id="specs"
          name="specs"
          rows={4}
          placeholder={"Material: Kraft paper\nSize: 30x20 cm"}
          defaultValue={initial.specsText}
          className="border-input rounded-md border bg-transparent px-3 py-2 font-mono text-sm"
        />
      </div>

      <div className="grid gap-2">
        <span className="text-sm font-medium">Images ({images.length}/8)</span>
        <div className="flex flex-wrap gap-2">
          {images.map((k) => (
            <div key={k} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={publicUrl(k)} alt="" className="h-20 w-20 rounded object-cover" />
              <button
                type="button"
                aria-label="Remove image"
                className="absolute -top-2 -right-2 rounded-full bg-black px-1.5 text-xs text-white"
                onClick={() => setImages((l) => l.filter((x) => x !== k))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        {images.length < 8 && (
          <FileUploader
            kind="image"
            label="Add image"
            onUploaded={(f) => setImages((l) => [...l, f.key])}
          />
        )}
        <input type="hidden" name="imageKeys" value={JSON.stringify(images)} />
      </div>

      <div className="grid gap-2">
        <span className="text-sm font-medium">PDF catalogue</span>
        {pdf && (
          <p className="text-sm">
            <a className="underline" href={publicUrl(pdf)} target="_blank" rel="noreferrer">
              Current PDF
            </a>{" "}
            <button
              type="button"
              className="text-destructive underline"
              onClick={() => setPdf(null)}
            >
              remove
            </button>
          </p>
        )}
        <FileUploader
          kind="pdf"
          label={pdf ? "Replace PDF" : "Upload PDF"}
          onUploaded={(f) => setPdf(f.key)}
        />
        <input type="hidden" name="cataloguePdfKey" value={pdf ?? ""} />
      </div>

      {state?.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      <Button disabled={pending}>{pending ? "Saving…" : "Save product"}</Button>
    </form>
  );
}
