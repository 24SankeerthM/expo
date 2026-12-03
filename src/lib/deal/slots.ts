const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const MIN = 60_000;

export type Rule = { weekday: number; start_min: number; end_min: number; slot_minutes: number };
export type Busy = { starts_at: string; ends_at: string };
export type Slot = { start: string; end: string; available: boolean };

/** Slots (IST weekly rules) for the next `days` days. Mirrors SQL visit_slot_end(): notice + alignment + busy. */
export function generateSlots(
  rules: Rule[],
  busy: Busy[],
  now: Date,
  opts: { days?: number; noticeHours?: number } = {},
): Record<string, Slot[]> {
  const days = opts.days ?? 14;
  const earliest = now.getTime() + (opts.noticeHours ?? 24) * 3600_000;
  const ranges = busy.map(
    (b) => [new Date(b.starts_at).getTime(), new Date(b.ends_at).getTime()] as const,
  );
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const out: Record<string, Slot[]> = {};

  for (let d = 0; d < days; d++) {
    const day = new Date(
      Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + d),
    );
    const weekday = day.getUTCDay();
    const dateKey = day.toISOString().slice(0, 10);
    const slots: Slot[] = [];
    for (const r of rules
      .filter((x) => x.weekday === weekday)
      .sort((a, b) => a.start_min - b.start_min)) {
      for (let m = r.start_min; m + r.slot_minutes <= r.end_min; m += r.slot_minutes) {
        const start = day.getTime() + m * MIN - IST_OFFSET_MS;
        const end = start + r.slot_minutes * MIN;
        if (start < earliest) continue;
        const taken = ranges.some(([bs, be]) => bs < end && be > start);
        slots.push({
          start: new Date(start).toISOString(),
          end: new Date(end).toISOString(),
          available: !taken,
        });
      }
    }
    if (slots.length) out[dateKey] = slots;
  }
  return out;
}

/** Overlap test used for client-side checks; the database exclusion constraint is the authority. */
export function overlaps(
  a: { start: string; end: string },
  b: { start: string; end: string },
): boolean {
  return new Date(a.start) < new Date(b.end) && new Date(b.start) < new Date(a.end);
}

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const hhmmToMin = (v: string): number | null => {
  const m = /^(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
};
export const minToHhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
