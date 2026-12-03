export type ExpoStatus = "upcoming" | "live" | "ended";

/** Mirrors public.expo_status_at(): starts inclusive, ends exclusive. */
export function expoStatusAt(
  starts: Date | string,
  ends: Date | string,
  at: Date = new Date(),
): ExpoStatus {
  const t = at.getTime();
  if (t < new Date(starts).getTime()) return "upcoming";
  if (t >= new Date(ends).getTime()) return "ended";
  return "live";
}

const IST_OFFSET_MS = 5.5 * 3600 * 1000;

/** "2026-12-10T10:00" typed by an admin is India time (IST, no DST) -> ISO instant. */
export function istLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  const utc = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(utc);
  // reject overflow like 2026-02-31
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d)
    return null;
  return new Date(utc - IST_OFFSET_MS).toISOString();
}

/** ISO instant -> "YYYY-MM-DDTHH:mm" in IST, for datetime-local inputs. */
export function isoToIstLocal(iso: string): string {
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

export function formatIst(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
