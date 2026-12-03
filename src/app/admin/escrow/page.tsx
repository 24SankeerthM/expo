import { redirect } from "next/navigation";
import { PageFrame, inputCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { formatInr } from "@/lib/payments/ledger";
import { publicUrl } from "@/lib/storage/public-url";
import { createClient } from "@/lib/supabase/server";
import { resolveDispute, reviewProof } from "../escrow-actions";

type Proof = {
  id: string;
  order_id: string;
  video_key: string;
  courier: string;
  tracking_no: string;
  dispatched_on: string;
  notes: string;
  created_at: string;
};
type Dispute = { id: string; order_id: string; reason: string; created_at: string };
type Bal = { account: string; balance_paise: number };

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const [{ data: proofs }, { data: disputes }, { data: bal }] = await Promise.all([
    supabase
      .from("dispatch_proofs")
      .select("*")
      .eq("status", "pending")
      .order("created_at")
      .returns<Proof[]>(),
    supabase
      .from("disputes")
      .select("id, order_id, reason, created_at")
      .eq("status", "open")
      .order("created_at")
      .returns<Dispute[]>(),
    supabase.from("ledger_balances").select("*").returns<Bal[]>(),
  ]);
  return (
    <div className="mt-4 grid gap-6 text-sm">
      <section>
        <h2 className="font-medium">Ledger totals (all accounts sum to zero)</h2>
        <ul className="mt-1 grid gap-0.5">
          {(bal ?? []).map((b) => (
            <li key={b.account}>
              {b.account}: {formatInr(Number(b.balance_paise))}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="font-medium">Dispatch proofs to verify ({proofs?.length ?? 0})</h2>
        {(proofs ?? []).map((p) => (
          <article key={p.id} className="mt-2 rounded border p-3">
            <video
              src={publicUrl(p.video_key)}
              controls
              preload="metadata"
              className="max-h-64 rounded"
            />
            <p>
              {p.courier} · {p.tracking_no} · dispatched {p.dispatched_on} · submitted{" "}
              {formatIst(p.created_at)} IST
            </p>
            {p.notes && <p className="text-xs">{p.notes}</p>}
            <form action={reviewProof} className="mt-2 flex flex-wrap gap-2">
              <input type="hidden" name="proofId" value={p.id} />
              <input type="hidden" name="orderId" value={p.order_id} />
              <input
                name="reason"
                maxLength={500}
                placeholder="Reason (needed to reject)"
                className={inputCls + " max-w-xs"}
              />
              <Button name="decision" value="approve" size="sm">
                Verify dispatch
              </Button>
              <Button name="decision" value="reject" size="sm" variant="outline">
                Reject
              </Button>
            </form>
          </article>
        ))}
      </section>
      <section>
        <h2 className="font-medium">Open disputes ({disputes?.length ?? 0})</h2>
        {(disputes ?? []).map((d) => (
          <article key={d.id} className="mt-2 rounded border p-3">
            <p className="whitespace-pre-line">{d.reason}</p>
            <p className="text-muted-foreground text-xs">
              Opened {formatIst(d.created_at)} IST ·{" "}
              <a className="underline" href={`/disputes/${d.id}`}>
                view evidence
              </a>
            </p>
            <form action={resolveDispute} className="mt-2 flex flex-wrap gap-2">
              <input type="hidden" name="disputeId" value={d.id} />
              <input type="hidden" name="orderId" value={d.order_id} />
              <select name="outcome" className={inputCls + " max-w-[10rem]"}>
                <option value="release">Release to exhibitor</option>
                <option value="refund">Refund buyer</option>
              </select>
              <input
                name="note"
                maxLength={1000}
                placeholder="Resolution note"
                className={inputCls + " max-w-xs"}
              />
              <Button size="sm">Resolve</Button>
            </form>
          </article>
        ))}
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="Escrow: proofs, disputes, ledger">
      <Content />
    </PageFrame>
  );
}
