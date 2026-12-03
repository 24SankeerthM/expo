"use client";

import { useState } from "react";
import { addDocument } from "@/app/exhibitor/kyb-actions";
import { FileUploader } from "@/components/file-uploader";
import { inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { DOC_KINDS } from "@/lib/kyb/schemas";

export function KybDocForm() {
  const [key, setKey] = useState<{ key: string; name: string } | null>(null);
  return (
    <form action={addDocument} className="mt-3 grid max-w-md gap-2">
      <select name="kind" className={inputCls}>
        {DOC_KINDS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      <input type="hidden" name="key" value={key?.key ?? ""} />
      <FileUploader
        kind="pdf"
        label="Upload PDF or image"
        onUploaded={(f) => setKey({ key: f.key, name: f.name })}
      />
      {key && <p className="text-xs">Ready: {key.name}</p>}
      <Button size="sm" className="w-fit" disabled={!key}>
        Submit for review
      </Button>
    </form>
  );
}
