import { redirect } from "next/navigation";
import { PageFrame, statusCls } from "@/components/page-frame";
import { startAdvance } from "@/app/payments/actions";
import { Button } from "@/components/ui/button";
import { canAcceptQuote, type QuoteStatus } from "@/lib/deal/states";
import { formatIst } from "@/lib/expo/status";
import { createClient } from "@/lib/supabase/server";
import { acceptQuote, cancelRfq, declineQuote } from "../actions";

type Quote = {
  id: string;
  price: number;
  lead_time_days: number;
  valid_till: string;
  terms: string;
  status: string;
};
type Rfq = {
  id: string;
  qty: number;
  target_price: number | null;
  spec_notes: string;
  status: string;
  created_at: string;
  stalls: { slug: string; companies: { legal_name: string } | null } | null;
  products: { name: string } | null;
  quotes: Quote[];
};

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data } = await supabase
    .from("rfqs")
    .select(
      "id, qty, target_price, spec_notes, status, created_at, stalls(slug), products(name), quotes(id, price, lead_time_days, valid_till, terms, status)",
    )
    .order("created_at", { ascending: false })
    .returns<Rfq[]>();
  const rfqs = data ?? [];
  return (
    <div className="mt-4 grid gap-4">
      {rfqs.length === 0 && (
        <p className="text-muted-foreground">No RFQs yet. Open a stall and click Request quote.</p>
      )}
      {rfqs.map((r) => (
        <article key={r.id} className="rounded-lg border p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">
              {r.products?.name ?? "General enquiry"} · qty {r.qty}
              {r.target_price ? ` · target Rs ${r.target_price}` : ""}
            </h2>
            <span className={statusCls}>{r.status}</span>
          </div>
          <p className="text-muted-foreground text-xs">Sent {formatIst(r.created_at)} IST</p>
          {r.spec_notes && <p className="mt-2 text-sm whitespace-pre-line">{r.spec_notes}</p>}
          {r.quotes
            .filter((q) => q.status !== "withdrawn")
            .map((q) => {
              const can = canAcceptQuote({
                status: q.status as QuoteStatus,
                valid_till: q.valid_till,
              });
              return (
                <div key={q.id} className="bg-muted/50 mt-3 rounded-md p-3 text-sm">
                  <p>
                    <strong>Rs {q.price}</strong> per unit · lead time {q.lead_time_days} days ·
                    valid till {formatIst(q.valid_till)} IST
                    <span className={statusCls + " ml-2"}>{q.status}</span>
                  </p>
                  {q.terms && <p className="mt-1 whitespace-pre-line">{q.terms}</p>}
                  {q.status === "accepted" && (
                    <form action={startAdvance} className="mt-2 flex flex-wrap items-center gap-2">
                      <input type="hidden" name="quoteId" value={q.id} />
                      <label className="text-xs">Advance %</label>
                      <input
                        name="percent"
                        type="number"
                        min={1}
                        max={100}
                        defaultValue={30}
                        className="border-input h-8 w-20 rounded-md border px-2 text-sm"
                      />
                      <Button size="sm">Pay advance into escrow (test mode)</Button>
                    </form>
                  )}
                  {q.status === "sent" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {can ? (
                        <form action={acceptQuote}>
                          <input type="hidden" name="quoteId" value={q.id} />
                          <Button size="sm">Accept and share my details</Button>
                        </form>
                      ) : (
                        <span className="text-xs text-red-700">Expired</span>
                      )}
                      <form action={declineQuote}>
                        <input type="hidden" name="quoteId" value={q.id} />
                        <Button size="sm" variant="outline">
                          Decline
                        </Button>
                      </form>
                    </div>
                  )}
                </div>
              );
            })}
          {(r.status === "open" || r.status === "quoted") && (
            <form action={cancelRfq} className="mt-3">
              <input type="hidden" name="rfqId" value={r.id} />
              <Button size="sm" variant="outline">
                Cancel RFQ
              </Button>
            </form>
          )}
        </article>
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="My RFQs">
      <Content />
    </PageFrame>
  );
}
