const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const FORMAT = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Check character for the first 14 characters of a GSTIN (mod-36). Mirrors public.gstin_valid(). */
export function gstinCheckChar(first14: string): string | null {
  if (!/^[0-9A-Z]{14}$/.test(first14)) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const prod = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

export function normaliseGstin(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export type GstinResult = { formatOk: boolean; stateCodeOk: boolean; checksumOk: boolean };

export function checkGstin(raw: string): GstinResult {
  const g = normaliseGstin(raw);
  const formatOk = FORMAT.test(g);
  const state = Number(g.slice(0, 2));
  const stateCodeOk = formatOk && state >= 1 && state <= 99;
  const checksumOk = formatOk && stateCodeOk && gstinCheckChar(g.slice(0, 14)) === g[14];
  return { formatOk, stateCodeOk, checksumOk };
}

export const isValidGstin = (raw: string) => checkGstin(raw).checksumOk;

/** Mirrors public.kyb_norm(): case, punctuation and company-form words are ignored when matching names. */
export function normaliseCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\b(private|pvt|limited|ltd|llp|company|co|the|and)\b/g, " ")
    .replace(/\s+/g, "");
}

export function namesMatch(a: string, b: string): boolean {
  const x = normaliseCompanyName(a);
  return x !== "" && x === normaliseCompanyName(b);
}
