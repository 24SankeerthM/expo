/** Mirrors public.guard_escrow_update() and the action functions in migration 0010. */
export type EscrowStatus =
  | "created"
  | "funded"
  | "in_production"
  | "dispatch_proof_submitted"
  | "dispatch_verified"
  | "delivered"
  | "released"
  | "disputed"
  | "refunded"
  | "cancelled";

export type EscrowActor = "buyer" | "exhibitor" | "admin" | "system";

type Edge = { from: EscrowStatus; to: EscrowStatus; by: EscrowActor[] };

export const EDGES: Edge[] = [
  { from: "created", to: "funded", by: ["system"] }, // only a verified payment (webhook or signed callback)
  { from: "created", to: "cancelled", by: ["buyer"] },
  { from: "funded", to: "in_production", by: ["exhibitor"] },
  { from: "funded", to: "dispatch_proof_submitted", by: ["exhibitor"] },
  { from: "funded", to: "disputed", by: ["buyer"] },
  { from: "funded", to: "refunded", by: ["system"] }, // proof deadline passed
  { from: "in_production", to: "dispatch_proof_submitted", by: ["exhibitor"] },
  { from: "in_production", to: "disputed", by: ["buyer"] },
  { from: "in_production", to: "refunded", by: ["system"] },
  { from: "dispatch_proof_submitted", to: "dispatch_verified", by: ["admin"] },
  { from: "dispatch_proof_submitted", to: "in_production", by: ["admin"] }, // proof rejected
  { from: "dispatch_proof_submitted", to: "disputed", by: ["buyer"] },
  { from: "dispatch_verified", to: "delivered", by: ["buyer", "system"] },
  { from: "dispatch_verified", to: "disputed", by: ["buyer"] },
  { from: "delivered", to: "released", by: ["buyer", "system"] },
  { from: "delivered", to: "disputed", by: ["buyer"] },
  { from: "disputed", to: "released", by: ["admin"] },
  { from: "disputed", to: "refunded", by: ["admin"] },
];

export const TERMINAL: EscrowStatus[] = ["released", "refunded", "cancelled"];

export const canMove = (from: EscrowStatus, to: EscrowStatus, by: EscrowActor) =>
  EDGES.some((e) => e.from === from && e.to === to && e.by.includes(by));

export const isLegal = (from: EscrowStatus, to: EscrowStatus) =>
  EDGES.some((e) => e.from === from && e.to === to);

export const nextFor = (from: EscrowStatus, by: EscrowActor) =>
  EDGES.filter((e) => e.from === from && e.by.includes(by)).map((e) => e.to);

export const MONEY_HELD: EscrowStatus[] = [
  "funded",
  "in_production",
  "dispatch_proof_submitted",
  "dispatch_verified",
  "delivered",
  "disputed",
];

export const STATUS_LABEL: Record<EscrowStatus, string> = {
  created: "Awaiting payment",
  funded: "Funded (held in escrow)",
  in_production: "In production",
  dispatch_proof_submitted: "Dispatch proof submitted",
  dispatch_verified: "Dispatch verified",
  delivered: "Delivered",
  released: "Released to exhibitor",
  disputed: "In dispute",
  refunded: "Refunded",
  cancelled: "Cancelled",
};
