import { checkGstin, namesMatch, normaliseGstin } from "./gstin";

/** What a provider can tell us about a registration. `registeredName` is null when the provider can't look it up. */
export type GstinLookup = {
  provider: string;
  formatOk: boolean;
  checksumOk: boolean;
  registeredName: string | null;
  nameMatch: boolean | null; // null = needs a human
};
export type IecLookup = {
  provider: string;
  formatOk: boolean;
  holderName: string | null;
  needsDocumentReview: boolean;
};

export interface GstinProvider {
  readonly name: string;
  verify(gstin: string, declaredName: string, legalName: string): Promise<GstinLookup>;
}
export interface IecProvider {
  readonly name: string;
  verify(iec: string, legalName: string): Promise<IecLookup>;
}

/**
 * Manual / admin-review implementation (what ships now): checksum and format are computed here and in the
 * database; the registered name is the one the exhibitor declares, compared with the legal name. Documents
 * are reviewed by an admin. This mirrors public.kyb_run_gstin_check(), which is the authority.
 */
export class ManualGstinProvider implements GstinProvider {
  readonly name = "manual_self_declared";
  async verify(gstin: string, declaredName: string, legalName: string): Promise<GstinLookup> {
    const r = checkGstin(normaliseGstin(gstin));
    return {
      provider: this.name,
      formatOk: r.formatOk,
      checksumOk: r.checksumOk,
      registeredName: declaredName || null,
      nameMatch: declaredName ? namesMatch(declaredName, legalName) : null,
    };
  }
}

export class ManualIecProvider implements IecProvider {
  readonly name = "manual_admin_review";
  async verify(iec: string): Promise<IecLookup> {
    return {
      provider: this.name,
      formatOk: /^[A-Z0-9]{10}$/.test(iec),
      holderName: null,
      needsDocumentReview: true,
    };
  }
}

/**
 * STUB, NOT IMPLEMENTED: a paid registry API (e.g. a GST suvidha provider or DGFT IEC lookup) would go here.
 * It must return the registry's own legal name so `nameMatch` no longer relies on what the exhibitor typed,
 * and results must be stored through a service-role function, never from the browser. Needs a commercial
 * agreement and an API key; until then the app always uses the manual providers.
 */
export class PaidApiGstinProviderStub implements GstinProvider {
  readonly name = "paid_api_stub";
  async verify(): Promise<GstinLookup> {
    throw new Error("Paid GSTIN API provider is not configured (stub)");
  }
}
export class PaidApiIecProviderStub implements IecProvider {
  readonly name = "paid_api_stub";
  async verify(): Promise<IecLookup> {
    throw new Error("Paid IEC API provider is not configured (stub)");
  }
}

export function getGstinProvider(): GstinProvider {
  return new ManualGstinProvider(); // swap here when a paid API is contracted
}
export function getIecProvider(): IecProvider {
  return new ManualIecProvider();
}
