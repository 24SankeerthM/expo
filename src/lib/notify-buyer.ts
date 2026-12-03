import { notify } from "@/lib/notify";
import { createAdminClient } from "@/lib/supabase/admin";

const TABLE = {
  rfq: "rfqs",
  order: "sample_orders",
  card: "card_exchanges",
  escrow: "escrow_orders",
} as const;

/**
 * Notifies the buyer behind an RFQ, sample order or card exchange. The buyer id is resolved here, with
 * the service role, so exhibitor code never has to read buyer tables or learn who the buyer is.
 */
export async function notifyBuyerOf(
  kind: keyof typeof TABLE,
  recordId: string,
  n: { title: string; link: string },
) {
  const admin = createAdminClient();
  if (!admin) return;
  const { data } = await admin
    .from(TABLE[kind])
    .select("buyer_id")
    .eq("id", recordId)
    .maybeSingle();
  if (data) {
    await notify(data.buyer_id as string, {
      kind:
        kind === "rfq"
          ? "quote"
          : kind === "order"
            ? "sample"
            : kind === "escrow"
              ? "escrow"
              : "card",
      title: n.title,
      link: n.link,
      email: true,
    });
  }
}
