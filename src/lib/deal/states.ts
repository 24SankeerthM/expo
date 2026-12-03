// TypeScript mirror of the state machines enforced by database triggers (migration 0006).
// The database is the authority; this lets the UI show only legal actions and is unit-tested.

export type RfqStatus = "open" | "quoted" | "accepted" | "closed" | "cancelled";
export type QuoteStatus = "sent" | "accepted" | "declined" | "withdrawn";
export type SampleStatus =
  "requested" | "paid_in_escrow" | "shipped" | "received" | "closed" | "cancelled";

const RFQ: Record<RfqStatus, RfqStatus[]> = {
  open: ["quoted", "cancelled"],
  quoted: ["open", "accepted", "closed", "cancelled"],
  accepted: [],
  closed: [],
  cancelled: [],
};
export const canRfqTransition = (from: RfqStatus, to: RfqStatus) => RFQ[from].includes(to);

const QUOTE: Record<QuoteStatus, QuoteStatus[]> = {
  sent: ["accepted", "declined", "withdrawn"],
  accepted: [],
  declined: [],
  withdrawn: [],
};
export const canQuoteTransition = (from: QuoteStatus, to: QuoteStatus) => QUOTE[from].includes(to);

export function canAcceptQuote(
  q: { status: QuoteStatus; valid_till: string | Date },
  now: Date = new Date(),
): boolean {
  return q.status === "sent" && new Date(q.valid_till).getTime() > now.getTime();
}

export type Actor = "buyer" | "exhibitor";
const SAMPLE: { from: SampleStatus; to: SampleStatus; by: Actor }[] = [
  { from: "requested", to: "paid_in_escrow", by: "buyer" },
  { from: "requested", to: "cancelled", by: "buyer" },
  { from: "paid_in_escrow", to: "shipped", by: "exhibitor" },
  { from: "shipped", to: "received", by: "buyer" },
  { from: "received", to: "closed", by: "buyer" },
];
export const canSampleTransition = (from: SampleStatus, to: SampleStatus, by: Actor) =>
  SAMPLE.some((t) => t.from === from && t.to === to && t.by === by);
export const nextSampleActions = (from: SampleStatus, by: Actor) =>
  SAMPLE.filter((t) => t.from === from && t.by === by).map((t) => t.to);

/** Mirrors SQL buyer_alias(): "Buyer #4821, Pune, Packaging". Empty parts are skipped. */
export function formatAlias(p: {
  alias_no: number;
  city?: string | null;
  industry?: string | null;
}): string {
  return ["Buyer #" + p.alias_no, p.city?.trim(), p.industry?.trim()].filter(Boolean).join(", ");
}

/** Map a Supabase/Postgres error to a message that is safe to show. */
export function friendlyDbError(
  err: { code?: string; message?: string } | null | undefined,
): string {
  if (!err) return "";
  // P0001/P0002 are raised by our own functions with user-safe text.
  if ((err.code === "P0001" || err.code === "P0002") && err.message) return err.message;
  if (err.code === "42501") return "You are not allowed to do that";
  if (err.code === "23P01" || err.code === "23505") return "That is no longer available";
  return "Something went wrong. Please try again.";
}
