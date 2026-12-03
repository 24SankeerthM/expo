"use client";

import { useActionState } from "react";
import { saveCompany } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Company = {
  legal_name: string;
  city: string;
  state: string;
  country: string;
  gstin: string | null;
  iec: string | null;
  is_manufacturer: boolean;
} | null;

export function CompanyForm({ company }: { company: Company }) {
  const [state, action, pending] = useActionState(saveCompany, undefined);
  return (
    <form action={action} className="grid max-w-xl gap-3">
      <Field name="legalName" label="Legal name" defaultValue={company?.legal_name} required />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="city" label="City / industrial area" defaultValue={company?.city} />
        <Field name="state" label="State" defaultValue={company?.state} />
      </div>
      <Field name="country" label="Country" defaultValue={company?.country ?? "India"} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="gstin" label="GSTIN (optional)" defaultValue={company?.gstin ?? ""} />
        <Field name="iec" label="IEC (optional)" defaultValue={company?.iec ?? ""} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isManufacturer"
          defaultChecked={company?.is_manufacturer}
          value="true"
        />
        We manufacture what we sell (not a trader)
      </label>
      <p className="text-muted-foreground text-xs">
        Verification (KYB) is done by our team after you submit; you cannot change it yourself.
      </p>
      {state?.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state?.message && <p className="text-sm text-green-700">{state.message}</p>}
      <Button disabled={pending}>{pending ? "Saving…" : "Save company"}</Button>
    </form>
  );
}

function Field({
  name,
  label,
  defaultValue,
  required,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} defaultValue={defaultValue} required={required} />
    </div>
  );
}
