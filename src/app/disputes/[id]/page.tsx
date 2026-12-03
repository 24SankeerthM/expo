import { notFound, redirect } from "next/navigation";
import { EscrowUploader } from "@/components/escrow-uploader";
import { PageFrame, inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { publicUrl } from "@/lib/storage/public-url";
import { createClient } from "@/lib/supabase/server";
import { addEvidence } from "@/app/payments/actions";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: d } = await supabase
    .from("disputes")
    .select(
      "id, reason, status, outcome, resolution_note, created_at, dispute_evidence(id, uploader_id, storage_key, note, created_at)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!d) notFound();
  const ev = (d.dispute_evidence ?? []) as {
    id: string;
    uploader_id: string;
    storage_key: string;
    note: string;
    created_at: string;
  }[];
  return (
    <div className="mt-4 grid max-w-2xl gap-3 text-sm">
      <p className="whitespace-pre-line">
        <strong>Reason:</strong> {d.reason}
      </p>
      <p className="text-muted-foreground text-xs">
        Opened {formatIst(d.created_at)} IST · {d.status}
      </p>
      {d.status === "resolved" && (
        <p className="rounded bg-green-50 p-2">
          Resolved:{" "}
          {d.outcome === "release" ? "funds released to the exhibitor" : "refunded to the buyer"}.{" "}
          {d.resolution_note}
        </p>
      )}
      <h2 className="font-medium">Evidence</h2>
      {ev.length === 0 && <p className="text-muted-foreground">None yet.</p>}
      <ul className="grid gap-1">
        {ev.map((e) => (
          <li key={e.id} className="rounded border p-2">
            <a
              href={publicUrl(e.storage_key)}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              {e.uploader_id === auth.user!.id ? "Your file" : "Other party's file"}
            </a>{" "}
            <span className="text-muted-foreground text-xs">{formatIst(e.created_at)} IST</span>
            {e.note && <p className="text-xs">{e.note}</p>}
          </li>
        ))}
      </ul>
      {d.status === "open" && (
        <form action={addEvidence} className="grid max-w-md gap-2">
          <input type="hidden" name="disputeId" value={d.id} />
          <EscrowUploader
            name="key"
            kind="pdf"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            label="Add a PDF or image"
          />
          <textarea
            name="note"
            maxLength={1000}
            rows={2}
            className={inputCls + " h-auto py-2"}
            placeholder="What does this show?"
          />
          <Button size="sm" className="w-fit">
            Add evidence
          </Button>
        </form>
      )}
    </div>
  );
}

export default function Page(props: PageProps<"/disputes/[id]">) {
  return (
    <PageFrame title="Dispute">
      <Content params={props.params} />
    </PageFrame>
  );
}
