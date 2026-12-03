import { describe, expect, it } from "vitest";
import {
  canAcceptQuote,
  canQuoteTransition,
  canRfqTransition,
  canSampleTransition,
  formatAlias,
  friendlyDbError,
  nextSampleActions,
  type RfqStatus,
  type SampleStatus,
} from "./states";

describe("RFQ state machine", () => {
  it("allows the documented moves", () => {
    expect(canRfqTransition("open", "quoted")).toBe(true);
    expect(canRfqTransition("quoted", "accepted")).toBe(true);
    expect(canRfqTransition("quoted", "open")).toBe(true); // quote withdrawn
    expect(canRfqTransition("quoted", "closed")).toBe(true); // quote declined
  });
  it("makes accepted, closed and cancelled terminal", () => {
    const all: RfqStatus[] = ["open", "quoted", "accepted", "closed", "cancelled"];
    for (const from of ["accepted", "closed", "cancelled"] as RfqStatus[]) {
      for (const to of all) expect(canRfqTransition(from, to)).toBe(false);
    }
  });
  it("cannot accept without a quote", () => {
    expect(canRfqTransition("open", "accepted")).toBe(false);
    expect(canRfqTransition("open", "closed")).toBe(false);
  });
});

describe("quote state machine", () => {
  it("only a sent quote can move", () => {
    expect(canQuoteTransition("sent", "accepted")).toBe(true);
    expect(canQuoteTransition("sent", "declined")).toBe(true);
    expect(canQuoteTransition("sent", "withdrawn")).toBe(true);
    for (const from of ["accepted", "declined", "withdrawn"] as const) {
      for (const to of ["sent", "accepted", "declined", "withdrawn"] as const) {
        expect(canQuoteTransition(from, to)).toBe(false);
      }
    }
  });
  it("cannot accept an expired or non-sent quote", () => {
    const now = new Date("2026-12-10T10:00:00Z");
    expect(canAcceptQuote({ status: "sent", valid_till: "2026-12-11T00:00:00Z" }, now)).toBe(true);
    expect(canAcceptQuote({ status: "sent", valid_till: "2026-12-10T10:00:00Z" }, now)).toBe(false);
    expect(canAcceptQuote({ status: "sent", valid_till: "2026-12-09T00:00:00Z" }, now)).toBe(false);
    expect(canAcceptQuote({ status: "withdrawn", valid_till: "2027-01-01T00:00:00Z" }, now)).toBe(
      false,
    );
  });
});

describe("sample order state machine", () => {
  it("follows the escrow path with the right actor at each step", () => {
    expect(canSampleTransition("requested", "paid_in_escrow", "buyer")).toBe(true);
    expect(canSampleTransition("paid_in_escrow", "shipped", "exhibitor")).toBe(true);
    expect(canSampleTransition("shipped", "received", "buyer")).toBe(true);
    expect(canSampleTransition("received", "closed", "buyer")).toBe(true);
  });
  it("blocks wrong actors and skipped steps", () => {
    expect(canSampleTransition("requested", "paid_in_escrow", "exhibitor")).toBe(false);
    expect(canSampleTransition("paid_in_escrow", "shipped", "buyer")).toBe(false);
    expect(canSampleTransition("requested", "shipped", "exhibitor")).toBe(false);
    expect(canSampleTransition("paid_in_escrow", "closed", "buyer")).toBe(false);
  });
  it("cannot cancel once paid, and terminal states are final", () => {
    expect(canSampleTransition("paid_in_escrow", "cancelled", "buyer")).toBe(false);
    const all: SampleStatus[] = [
      "requested",
      "paid_in_escrow",
      "shipped",
      "received",
      "closed",
      "cancelled",
    ];
    for (const to of all) {
      expect(canSampleTransition("closed", to, "buyer")).toBe(false);
      expect(canSampleTransition("cancelled", to, "buyer")).toBe(false);
    }
  });
  it("lists next actions per actor", () => {
    expect(nextSampleActions("requested", "buyer")).toEqual(["paid_in_escrow", "cancelled"]);
    expect(nextSampleActions("requested", "exhibitor")).toEqual([]);
  });
});

describe("formatAlias", () => {
  it("builds the anonymous label and never needs a name", () => {
    expect(formatAlias({ alias_no: 4821, city: "Pune", industry: "Packaging" })).toBe(
      "Buyer #4821, Pune, Packaging",
    );
    expect(formatAlias({ alias_no: 4000, city: "", industry: " " })).toBe("Buyer #4000");
    expect(formatAlias({ alias_no: 4001, city: "Surat", industry: null })).toBe(
      "Buyer #4001, Surat",
    );
  });
});

describe("friendlyDbError", () => {
  it("passes through our own messages only", () => {
    expect(friendlyDbError({ code: "P0001", message: "This quote has expired" })).toBe(
      "This quote has expired",
    );
    expect(
      friendlyDbError({ code: "XX000", message: 'relation "secret_table" does not exist' }),
    ).not.toContain("secret_table");
    expect(friendlyDbError({ code: "23P01" })).toBe("That is no longer available");
    expect(friendlyDbError(null)).toBe("");
  });
});
