"use client";

import { useActionState, useState } from "react";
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
  factory_lat: number | null;
  factory_lng: number | null;
} | null;

export function CompanyForm({ company }: { company: Company }) {
  const [state, action, pending] = useActionState(saveCompany, undefined);
  const [lat, setLat] = useState(company?.factory_lat?.toString() ?? "");
  const [lng, setLng] = useState(company?.factory_lng?.toString() ?? "");
  const [geoMsg, setGeoMsg] = useState("");
  function useMyLocation() {
    setGeoMsg("");
    if (!navigator.geolocation) return setGeoMsg("Location is not available in this browser");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLat(p.coords.latitude.toFixed(6));
        setLng(p.coords.longitude.toFixed(6));
      },
      () => setGeoMsg("Location permission denied. Enter coordinates manually."),
      { timeout: 10000 },
    );
  }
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
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">
          Factory location (used to verify your factory video)
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="factoryLat">Latitude</Label>
            <Input
              id="factoryLat"
              name="factoryLat"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              inputMode="decimal"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="factoryLng">Longitude</Label>
            <Input
              id="factoryLng"
              name="factoryLng"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              inputMode="decimal"
            />
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={useMyLocation}>
          Use my current location (stand at your factory)
        </Button>
        {geoMsg && <p className="text-destructive text-sm">{geoMsg}</p>}
        <p className="text-muted-foreground text-xs">
          Your browser will ask permission. Coordinates are private: only you and our review team
          see them.
        </p>
      </fieldset>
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
