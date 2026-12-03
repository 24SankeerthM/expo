import { redirect } from "next/navigation";
import { PageFrame, inputCls, statusCls } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { formatIst, isoToIstLocal } from "@/lib/expo/status";
import { publicUrl } from "@/lib/storage/public-url";
import { createClient } from "@/lib/supabase/server";
import { startChat } from "@/app/messages/actions";
import { reviseQuote, sendQuote, withdrawQuote } from "../deal-actions";

type Row = {
  id: string;
  product_id: string | null;
  qty: number;
  target_price: number | null;
  spec_notes: string;
  attachments: string[];
  status: string;
  created_at: string;
  buyer_label: string;
  revealed: boolean;
  buyer_name: string | null;
  buyer_company: string | null;
  buyer_phone: string | null;
  buyer_email: string | null;
};
type Quote = {
  id: string;
  rfq_id: string;
  price: number;
  lead_time_days: number;
  valid_till: string;
  terms: string;
  status: string;
};

function QuoteFields({ q }: { q?: Quote }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <input
        name="price"
        type="number"
        step="0.01"
        min="0"
        placeholder="Price per unit (Rs)"
        defaultValue={q?.price}
        required
        className={inputCls}
      />
      <input
        name="leadTimeDays"
        type="number"
        min="0"
        max="365"
        placeholder="Lead time (days)"
        defaultValue={q?.lead_time_days}
        required
        className={inputCls}
      />
      <label className="grid gap-1 text-xs">
        Valid till (IST)
        <input
          name="validTill"
          type="datetime-local"
          defaultValue={q ? isoToIstLocal(q.valid_till) : undefined}
          required
          className={inputCls}
        />
      </label>
      <label className="grid gap-1 text-xs">
        Terms
        <input name="terms" maxLength={2000} defaultValue={q?.terms} className={inputCls} />
      </label>
    </div>
  );
}

async function Content() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  // Only the alias-aware view: base buyer tables are never queried from exhibitor code.
  const { data } = await supabase
    .from("exhibitor_rfq_inbox")
    .select("*")
    .order("created_at", { ascending: false })
    .returns<Row[]>();
  const rows = data ?? [];
  const { data: qs } = rows.length
    ? await supabase
        .from("quotes")
        .select("*")
        .in(
          "rfq_id",
          rows.map((r) => r.id),
        )
        .returns<Quote[]>()
    : { data: [] as Quote[] };
  return (
    <div className="mt-4 grid gap-4">
      {rows.length === 0 && <p className="text-muted-foreground">No RFQs yet.</p>}
      {rows.map((r) => {
        const live = (qs ?? []).find(
          (q) => q.rfq_id === r.id && (q.status === "sent" || q.status === "accepted"),
        );
        return (
          <article key={r.id} className="rounded-lg border p-4 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">
                {r.buyer_label} · qty {r.qty}
                {r.target_price ? ` · target Rs ${r.target_price}` : ""}
              </h2>
              <span className={statusCls}>{r.status}</span>
            </div>
            <p className="text-muted-foreground text-xs">{formatIst(r.created_at)} IST</p>
            {r.spec_notes && <p className="mt-2 whitespace-pre-line">{r.spec_notes}</p>}
            {r.attachments.map((k) => (
              <a
                key={k}
                className="mr-3 text-xs underline"
                href={publicUrl(k)}
                target="_blank"
                rel="noreferrer"
              >
                Attachment
              </a>
            ))}
            {r.revealed ? (
              <p className="mt-2 rounded bg-green-50 p-2">
                {r.buyer_name} · {r.buyer_company} · {r.buyer_phone} · {r.buyer_email}
              </p>
            ) : (
              <p className="text-muted-foreground mt-2 text-xs">
                Buyer identity unlocks when they accept your quote, book a visit, pay for samples or
                approve a card exchange.
              </p>
            )}
            <form action={startChat} className="mt-2">
              <input type="hidden" name="rfqId" value={r.id} />
              <input type="hidden" name="back" value="/exhibitor/rfqs" />
              <Button size="sm" variant="outline">
                Message buyer
              </Button>
            </form>
            {r.status === "open" && (
              <form action={sendQuote} className="mt-3 grid gap-2">
                <input type="hidden" name="rfqId" value={r.id} />
                <QuoteFields />
                <Button size="sm" className="w-fit">
                  Send quote
                </Button>
              </form>
            )}
            {live?.status === "sent" && r.status === "quoted" && (
              <div className="mt-3 grid gap-2">
                <form action={reviseQuote} className="grid gap-2">
                  <input type="hidden" name="rfqId" value={r.id} />
                  <input type="hidden" name="quoteId" value={live.id} />
                  <QuoteFields q={live} />
                  <Button size="sm" variant="outline" className="w-fit">
                    Update quote
                  </Button>
                </form>
                <form action={withdrawQuote}>
                  <input type="hidden" name="quoteId" value={live.id} />
                  <Button size="sm" variant="outline">
                    Withdraw quote
                  </Button>
                </form>
              </div>
            )}
            {live?.status === "accepted" && (
              <p className="mt-2">
                Accepted: Rs {live.price}, {live.lead_time_days} days.
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}

export default function Page() {
  return (
    <PageFrame title="RFQ inbox">
      <Content />
    </PageFrame>
  );
}
