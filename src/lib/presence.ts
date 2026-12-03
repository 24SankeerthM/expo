/** Keep in sync with public.presence_is_live() (5 minutes). */
export const PRESENCE_TTL_MS = 5 * 60 * 1000;
/** Heartbeat must be well inside the TTL. */
export const HEARTBEAT_MS = 60 * 1000;

export type PresenceRow = { is_live_now: boolean; last_seen: string | number | Date };

export function isEffectivelyLive(
  row: PresenceRow | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!row || !row.is_live_now) return false;
  const seen = new Date(row.last_seen).getTime();
  return Number.isFinite(seen) && seen > now - PRESENCE_TTL_MS;
}
