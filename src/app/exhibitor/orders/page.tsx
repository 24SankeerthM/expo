import { redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";
import { shipOrder } from "../deal-actions";

type Row = {
  id: string;
  status: string;
  amount_inr: number;
  tracking_ref: string | null;
  created_at: string;
  items: { name: string; qty: number }[] | null;
  buyer_label: string;
  revealed: boolean;
  ship_name: string | null;
  ship_address: string | null;
  ship_phone: string | null;
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("exhibitor_sample_orders")
    .select("*")
    .order("created_at", { ascending: false })
    .returns<Row[]>();
  return (
    <div className="mt-4 grid gap-4">
      {(data ?? []).length === 0 && <p className="text-muted-foreground">No sample orders yet.</p>}
      {(data ?? []).map((o) => (
        <article key={o.id} className="rounded-lg border p-4 text-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">
              {o.buyer_label} · Rs {o.amount_inr}
            </h2>
            <span className={statusCls}>{o.status.replaceAll("_", " ")}</span>
          </div>
          <p className="text-muted-foreground text-xs">{formatIst(o.created_at)} IST</p>
          <p>{(o.items ?? []).map((i) => `${i.name} × ${i.qty}`).join(", ")}</p>
          {o.ship_address ? (
            <p className="mt-1 rounded bg-green-50 p-2">
              Ship to {o.ship_name}, {o.ship_address}, {o.ship_phone}
            </p>
          ) : (
            <p className="text-muted-foreground text-xs">
              Shipping details appear once the buyer has paid into escrow.
            </p>
          )}
          {o.status === "paid_in_escrow" && (
            <form action={shipOrder} className="mt-2 flex gap-2">
              <input type="hidden" name="orderId" value={o.id} />
              <input
                name="tracking"
                placeholder="Courier and tracking number"
                maxLength={100}
                className={inputCls + " max-w-xs"}
              />
              <Button size="sm">Mark shipped</Button>
            </form>
          )}
          {o.tracking_ref && <p className="text-xs">Tracking: {o.tracking_ref}</p>}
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
