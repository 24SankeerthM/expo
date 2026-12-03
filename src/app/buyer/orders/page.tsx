import { redirect } from "next/navigation";
import { PageFrame, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import type { SampleStatus } from "@/lib/deal/states";
import { formatIst } from "@/lib/expo/status";
import { companyNameMap } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import { orderAction } from "../actions";
import { startSamplePayment } from "@/app/payments/actions";
import Link from "next/link";

type Order = {
  id: string;
  status: SampleStatus;
  amount_inr: number;
  tracking_ref: string | null;
  escrow_ref: string | null;
  created_at: string;
  company_id: string;
  sample_order_items: { product_name: string; qty: number }[];
};
async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("sample_orders")
    .select(
      "id, status, amount_inr, tracking_ref, escrow_ref, created_at, company_id, sample_order_items(product_name, qty)",
    )
    .order("created_at", { ascending: false })
    .returns<Order[]>();
  const names = await companyNameMap(
    supabase,
    (data ?? []).map((o) => o.company_id),
  );
  return (
    <div className="mt-4 grid gap-4">
      {(data ?? []).length === 0 && <p className="text-muted-foreground">No sample orders yet.</p>}
      {(data ?? []).map((o) => (
        <article key={o.id} className="rounded-lg border p-4 text-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">
              {names[o.company_id] ?? "Exhibitor"} · Rs {o.amount_inr}
            </h2>
            <span className={statusCls}>{o.status.replaceAll("_", " ")}</span>
          </div>
          <p className="text-muted-foreground text-xs">{formatIst(o.created_at)} IST</p>
          <p className="mt-1">
            {o.sample_order_items.map((i) => `${i.product_name} × ${i.qty}`).join(", ")}
          </p>
          {o.tracking_ref && <p className="text-xs">Tracking: {o.tracking_ref}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {o.status === "requested" && (
              <>
                <form action={startSamplePayment}>
                  <input type="hidden" name="sampleId" value={o.id} />
                  <Button size="sm">Pay into escrow (test mode)</Button>
                </form>
                <form action={orderAction}>
                  <input type="hidden" name="orderId" value={o.id} />
                  <input type="hidden" name="act" value="cancel" />
                  <Button size="sm" variant="outline">
                    Cancel
                  </Button>
                </form>
              </>
            )}
            {o.status !== "requested" && o.status !== "cancelled" && (
              <Link href="/buyer/escrow" className="text-xs underline">
                Track payment and delivery
              </Link>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="Sample orders">
      <Content />
    </PageFrame>
  );
}
