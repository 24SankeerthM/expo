import Link from "next/link";
import { redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { formatInr } from "@/lib/payments/ledger";
import { STATUS_LABEL, type EscrowStatus } from "@/lib/payments/states";
import { companyNameMap } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import { cancelEscrow, confirmDelivery, openDispute, releaseFunds } from "@/app/payments/actions";

type Row = {
  id: string;
  kind: string;
  amount_paise: number;
  status: EscrowStatus;
  company_id: string;
  created_at: string;
  release_after: string | null;
  dispatch_proofs: { courier: string; tracking_no: string; status: string }[];
  disputes: { id: string; status: string }[];
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("escrow_orders")
    .select(
      "id, kind, amount_paise, status, company_id, created_at, release_after, dispatch_proofs(courier, tracking_no, status), disputes(id, status)",
    )
    .order("created_at", { ascending: false })
    .returns<Row[]>();
  const names = await companyNameMap(
    supabase,
    (data ?? []).map((o) => o.company_id),
  );
  return (
    <div className="mt-4 grid gap-4">
      {(data ?? []).length === 0 && <p className="text-muted-foreground">No escrow orders yet.</p>}
      {(data ?? []).map((o) => {
        const proof = o.dispatch_proofs.find((p) => p.status === "verified");
        return (
          <article key={o.id} className="rounded-lg border p-4 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">
                {names[o.company_id] ?? "Exhibitor"} · {o.kind} order ·{" "}
                {formatInr(Number(o.amount_paise))}
              </h2>
              <span className={statusCls}>{STATUS_LABEL[o.status]}</span>
            </div>
            <p className="text-muted-foreground text-xs">{formatIst(o.created_at)} IST</p>
            {proof && (
              <p className="text-xs">
                Dispatched via {proof.courier}, tracking {proof.tracking_no} (verified by admin).
              </p>
            )}
            {o.release_after && o.status === "delivered" && (
              <p className="text-xs">
                Auto-release after {formatIst(o.release_after)} IST unless you dispute.
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {o.status === "created" && (
                <>
                  <Link
                    href={`/buyer/pay/${o.id}`}
                    className="bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-xs"
                  >
                    Pay now
                  </Link>
                  <form action={cancelEscrow}>
                    <input type="hidden" name="orderId" value={o.id} />
                    <Button size="sm" variant="outline">
                      Cancel
                    </Button>
                  </form>
                </>
              )}
              {o.status === "dispatch_verified" && (
                <form action={confirmDelivery}>
                  <input type="hidden" name="orderId" value={o.id} />
                  <Button size="sm">Confirm delivery</Button>
                </form>
              )}
              {o.status === "delivered" && (
                <form action={releaseFunds}>
                  <input type="hidden" name="orderId" value={o.id} />
                  <Button size="sm">Release funds now</Button>
                </form>
              )}
              {o.disputes.map((d) => (
                <Link key={d.id} href={`/disputes/${d.id}`} className="text-xs underline">
                  Dispute ({d.status})
                </Link>
              ))}
            </div>
            {[
              "funded",
              "in_production",
              "dispatch_proof_submitted",
              "dispatch_verified",
              "delivered",
            ].includes(o.status) && (
              <form action={openDispute} className="mt-3 grid max-w-md gap-1">
                <input type="hidden" name="orderId" value={o.id} />
                <textarea
                  name="reason"
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={2}
                  className={inputCls + " h-auto py-2"}
                  placeholder="Something wrong? Describe the problem (10+ characters)"
                />
                <Button size="sm" variant="outline" className="w-fit">
                  Open a dispute
                </Button>
              </form>
            )}
          </article>
        );
      })}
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
