"use client";

import { useState } from "react";
import { FileUploader } from "@/components/file-uploader";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics/client";
import { sendRfq } from "@/app/buyer/actions";

const cls = "border-input bg-background h-9 w-full rounded-md border px-3 text-sm";

export function RfqForm({
  stallId,
  slug,
  productId,
  defaultQty,
  label,
}: {
  stallId: string;
  slug: string;
  productId?: string;
  defaultQty: number;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<{ key: string; name: string }[]>([]);
  if (!open)
    return (
      <Button
        size="sm"
        onClick={() => {
          track({ kind: "rfq_start", stallId });
          setOpen(true);
        }}
      >
        {label}
      </Button>
    );
  return (
    <form action={sendRfq} className="mt-3 grid max-w-md gap-2 rounded-md border p-3">
      <input type="hidden" name="stallId" value={stallId} />
      <input type="hidden" name="slug" value={slug} />
      {productId && <input type="hidden" name="productId" value={productId} />}
      <input type="hidden" name="attachments" value={JSON.stringify(files.map((f) => f.key))} />
      <label className="grid gap-1 text-sm">
        Quantity
        <input
          name="qty"
          type="number"
          min={1}
          defaultValue={defaultQty}
          required
          className={cls}
        />
      </label>
      <label className="grid gap-1 text-sm">
        Target price per unit, Rs (optional)
        <input name="targetPrice" type="number" step="0.01" min="0" className={cls} />
      </label>
      <label className="grid gap-1 text-sm">
        Specifications and notes
        <textarea name="notes" maxLength={2000} className={cls + " h-20 py-2"} />
      </label>
      {files.length < 5 && (
        <FileUploader
          kind="pdf"
          label="Attach drawing or spec (PDF)"
          onUploaded={(f) => setFiles((p) => [...p, { key: f.key, name: f.name }])}
        />
      )}
      {files.map((f) => (
        <p key={f.key} className="text-xs">
          Attached: {f.name}
        </p>
      ))}
      <p className="text-muted-foreground text-xs">
        Your identity stays hidden. They see an alias until you accept a quote.
      </p>
      <div className="flex gap-2">
        <Button size="sm">Send RFQ</Button>
        <Button size="sm" type="button" variant="outline" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
    </form>
  );
}
