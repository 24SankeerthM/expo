import Link from "next/link";
import { redirect } from "next/navigation";
import { EscrowUploader } from "@/components/escrow-uploader";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { formatInr } from "@/lib/payments/ledger";
import { STATUS_LABEL, type EscrowStatus } from "@/lib/payments/states";
import { createClient } from "@/lib/supabase/server";
import { startProduction, submitProof } from "../escrow-actions";

type Row = {
  id: string;
  kind: string;
  amount_paise: number;
  status: EscrowStatus;
  created_at: string;
  buyer_label: string;
  ship_name: string | null;
  ship_address: string | null;
  ship_phone: string | null;
  proof_status: string | null;
  proof_reject_reason: string | null;
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("exhibitor_escrow_orders")
    .select("*")
    .order("created_at", { ascending: false })
    .returns<Row[]>();
  return (
    <div className="mt-4 grid gap-4">
      {(data ?? []).length === 0 && <p className="text-muted-foreground">No escrow orders yet.</p>}
      {(data ?? []).map((o) => (
        <article key={o.id} className="rounded-lg border p-4 text-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">
              {o.buyer_label} · {o.kind} · {formatInr(Number(o.amount_paise))}
            </h2>
            <span className={statusCls}>{STATUS_LABEL[o.status]}</span>
          </div>
          <p className="text-muted-foreground text-xs">{formatIst(o.created_at)} IST</p>
          {o.ship_address && (
            <p className="mt-1 rounded bg-green-50 p-2">
              Ship to {o.ship_name}, {o.ship_address}, {o.ship_phone}
            </p>
          )}
          {o.proof_status === "rejected" && (
            <p className="mt-1 text-xs text-red-700">
              Last proof was rejected: {o.proof_reject_reason}. Submit a new one.
            </p>
          )}
          {o.status === "funded" && (
            <form action={startProduction} className="mt-2">
              <input type="hidden" name="orderId" value={o.id} />
              <Button size="sm" variant="outline">
                Mark in production
              </Button>
            </form>
          )}
          {(o.status === "funded" || o.status === "in_production") &&
            o.proof_status !== "pending" && (
              <form action={submitProof} className="mt-3 grid max-w-md gap-2">
                <input type="hidden" name="orderId" value={o.id} />
                <EscrowUploader
                  name="key"
                  kind="video"
                  accept="video/mp4,video/webm"
                  label="Pre-dispatch video (packed goods, labels visible)"
                />
                <input
                  name="courier"
                  placeholder="Courier"
                  maxLength={100}
                  required
                  className={inputCls}
                />
                <input
                  name="tracking"
                  placeholder="Tracking number"
                  maxLength={100}
                  required
                  className={inputCls}
                />
                <input name="dispatchedOn" type="date" required className={inputCls} />
                <textarea
                  name="notes"
                  maxLength={1000}
                  rows={2}
                  className={inputCls + " h-auto py-2"}
                  placeholder="Notes (optional)"
                />
                <Button size="sm" className="w-fit">
                  Submit dispatch proof
                </Button>
              </form>
            )}
          {o.proof_status === "pending" && (
            <p className="mt-2 text-xs">Waiting for an admin to verify your proof.</p>
          )}
          {o.status === "disputed" && (
            <p className="mt-2 text-xs">
              This order is in dispute. See{" "}
              <Link href="/exhibitor/messages" className="underline">
                messages
              </Link>{" "}
              and the dispute page from your notification.
            </p>
          )}
        </article>
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="Escrow orders">
      <Content />
    </PageFrame>
  );
}
