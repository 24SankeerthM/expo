/** Pure ledger arithmetic mirroring the SQL (paise, signed, every transaction sums to zero). */
export type Account =
  "external_in" | "escrow_held" | "exhibitor_payable" | "platform_fee" | "external_out";
export type Line = { account: Account; amount: number };
export type Txn = { key: string; kind: "fund" | "release" | "payout" | "refund"; lines: Line[] };

export const sum = (lines: Line[]) => lines.reduce((t, l) => t + l.amount, 0);
export const balanced = (lines: Line[]) => sum(lines) === 0;

export const feeFor = (amount: number, bps: number) => Math.floor((amount * bps) / 10_000);

export function fundTxn(orderId: string, amount: number): Txn {
  return {
    key: `fund:${orderId}`,
    kind: "fund",
    lines: [
      { account: "external_in", amount: -amount },
      { account: "escrow_held", amount },
    ],
  };
}
export function releaseTxns(orderId: string, amount: number, feeBps = 0): Txn[] {
  const fee = feeFor(amount, feeBps);
  const net = amount - fee;
  return [
    {
      key: `release:${orderId}`,
      kind: "release",
      lines: [
        { account: "escrow_held", amount: -amount },
        { account: "exhibitor_payable", amount: net },
        { account: "platform_fee", amount: fee },
      ],
    },
    {
      key: `payout:${orderId}`,
      kind: "payout",
      lines: [
        { account: "exhibitor_payable", amount: -net },
        { account: "external_out", amount: net },
      ],
    },
  ];
}
export function refundTxn(orderId: string, amount: number): Txn {
  return {
    key: `refund:${orderId}`,
    kind: "refund",
    lines: [
      { account: "escrow_held", amount: -amount },
      { account: "external_out", amount },
    ],
  };
}

/** In-memory ledger with the same idempotency rule as ledger_post(): a key posts once. */
export class Ledger {
  private seen = new Set<string>();
  readonly entries: (Line & { key: string })[] = [];
  post(t: Txn): boolean {
    if (!balanced(t.lines)) throw new Error(`Unbalanced transaction ${t.key}`);
    if (this.seen.has(t.key)) return false;
    this.seen.add(t.key);
    for (const l of t.lines) if (l.amount !== 0) this.entries.push({ ...l, key: t.key });
    return true;
  }
  balance(account: Account) {
    return this.entries.filter((e) => e.account === account).reduce((t, e) => t + e.amount, 0);
  }
  total() {
    return this.entries.reduce((t, e) => t + e.amount, 0);
  }
}

export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const formatInr = (paise: number) =>
  `Rs ${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
