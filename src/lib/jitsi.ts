/** Room names are created by the database (`expo-` + 32 hex). Anything else is rejected before embedding. */
export const ROOM_RE = /^expo-[0-9a-f]{32}$/;

export function isValidRoom(room: string): boolean {
  return ROOM_RE.test(room);
}

/** Host only (no scheme, path or port tricks), e.g. "meet.jit.si" or "jitsi.example.com". */
export function jitsiDomain(
  raw: string | undefined = process.env.NEXT_PUBLIC_JITSI_DOMAIN,
): string {
  const d = (raw ?? "").trim().toLowerCase();
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d{2,5})?$/.test(d)
    ? d
    : "meet.jit.si";
}

/**
 * Embed URL for a call. The display name is a label we choose (alias or company name), never a
 * buyer's real name. Returns null for a malformed room.
 */
export function jitsiUrl(room: string, displayName: string, domain = jitsiDomain()): string | null {
  if (!isValidRoom(room)) return null;
  const name = encodeURIComponent(JSON.stringify(displayName.slice(0, 60)));
  return `https://${domain}/${room}#userInfo.displayName=${name}&config.prejoinPageEnabled=false&config.disableDeepLinking=true`;
}
