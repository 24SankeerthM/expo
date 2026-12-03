import { notFound, redirect } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { RazorpayCheckout } from "@/components/razorpay-checkout";
import { Button } from "@/components/ui/button";
import { formatInr } from "@/lib/payments/ledger";
import { createClient } from "@/lib/supabase/server";
import { cancelEscrow, simulatePayment } from "@/app/payments/actions";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: o } = await supabase
    .from("escrow_orders")
    .select("id, kind, amount_paise, status")
    .eq("id", id)
    .maybeSingle();
  if (!o) notFound();
  if (o.status !== "created") redirect("/buyer/escrow");
  const hasKeys = Boolean(process.env.RAZORPAY_KEY_ID);
  const canSimulate = !hasKeys && process.env.NODE_ENV !== "production";
  return (
    <div className="mt-4 grid max-w-md gap-4 text-sm">
      <p>
        Pay <strong>{formatInr(Number(o.amount_paise))}</strong> for this {o.kind} order. The money
        is held in escrow and only released when the milestones are met.
      </p>
      <p className="rounded bg-amber-50 p-2 text-xs">
        Test mode: use Razorpay test card 4111 1111 1111 1111, any future expiry, any CVV. No real
        money moves.
      </p>
      {hasKeys && <RazorpayCheckout escrowId={o.id} label={`${o.kind} order`} />}
      {canSimulate && (
        <form action={simulatePayment} className="grid gap-1">
          <input type="hidden" name="escrowId" value={o.id} />
          <Button variant="outline">Simulate a test payment (dev, no Razorpay keys)</Button>
        </form>
      )}
      {!hasKeys && !canSimulate && <p className="text-red-700">Payments are not configured.</p>}
      <form action={cancelEscrow}>
        <input type="hidden" name="orderId" value={o.id} />
        <Button variant="outline" size="sm">
          Cancel this order
        </Button>
      </form>
    </div>
  );
}

export default function Page(props: PageProps<"/buyer/pay/[id]">) {
  return (
    <PageFrame title="Pay into escrow">
      <Content params={props.params} />
    </PageFrame>
  );
}
