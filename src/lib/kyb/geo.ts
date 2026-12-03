export type LatLng = { lat: number; lng: number };

/** Great-circle distance in metres. */
export function haversineM(a: LatLng, b: LatLng): number {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

export type GpsResult = "match" | "mismatch" | "no_geocode" | "no_video_gps";

/** Never "reject": a mismatch only flags the company for an admin to look at. */
export function classify(distanceM: number | null, radiusM: number): GpsResult {
  if (distanceM === null) return "no_geocode";
  return distanceM <= radiusM ? "match" : "mismatch";
}

/** Free geocoder behind an interface so it can be swapped (Nominatim now, a paid API later). */
export interface Geocoder {
  readonly name: string;
  geocode(address: string): Promise<LatLng | null>;
}

/** OpenStreetMap Nominatim. Usage policy: identify the app, max 1 request/second, no bulk use. */
export class NominatimGeocoder implements Geocoder {
  readonly name = "nominatim";
  constructor(private readonly userAgent = "video-expo-kyb/1.0") {}
  async geocode(address: string): Promise<LatLng | null> {
    const q = address.trim().slice(0, 300);
    if (!q) return null;
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`;
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": this.userAgent },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const rows = (await res.json()) as { lat?: string; lon?: string }[];
      const lat = Number(rows[0]?.lat);
      const lng = Number(rows[0]?.lon);
      return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    } catch {
      return null;
    }
  }
}

export function defaultGeocoder(): Geocoder {
  return new NominatimGeocoder();
}
