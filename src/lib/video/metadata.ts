// Server-side duration reader. Never trusts the client's claim.
// MP4: walk top-level boxes with small ranged reads until `moov`, then read `mvhd`.
// WebM: parse EBML Segment > Info for TimecodeScale and Duration (near the file start).

export type RangeReader = (start: number, length: number) => Promise<Uint8Array>;

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const fourcc = (b: Uint8Array, o: number) =>
  String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const MAX_MOOV = 16 * 1024 * 1024;

function mvhdSeconds(moov: Uint8Array): number | null {
  // moov payload starts after its 8-byte header (caller passes the whole box).
  let o = 8;
  while (o + 8 <= moov.length) {
    const size = dv(moov).getUint32(o);
    const type = fourcc(moov, o + 4);
    if (size < 8) return null;
    if (type === "mvhd") {
      const v = dv(moov);
      const version = moov[o + 8];
      const tsOff = o + 8 + (version === 1 ? 20 : 12);
      const timescale = v.getUint32(tsOff);
      const duration = version === 1 ? Number(v.getBigUint64(tsOff + 4)) : v.getUint32(tsOff + 4);
      return timescale > 0 ? duration / timescale : null;
    }
    o += size;
  }
  return null;
}

export async function parseMp4Duration(
  read: RangeReader,
  totalSize: number,
): Promise<number | null> {
  let offset = 0;
  for (let hops = 0; hops < 64 && offset + 8 <= totalSize; hops++) {
    const head = await read(offset, 16);
    if (head.length < 8) return null;
    if (hops === 0 && fourcc(head, 4) !== "ftyp") return null; // not an MP4
    let size = dv(head).getUint32(0);
    const type = fourcc(head, 4);
    if (size === 1 && head.length >= 16) size = Number(dv(head).getBigUint64(8));
    else if (size === 0) size = totalSize - offset;
    if (size < 8) return null;
    if (type === "moov") {
      if (size > MAX_MOOV) return null;
      const moov = await read(offset, size);
      return mvhdSeconds(moov);
    }
    offset += size;
  }
  return null;
}

// ---- WebM / EBML ----
const ID_SEGMENT = 0x18538067;
const ID_INFO = 0x1549a966;
const ID_TIMECODE_SCALE = 0x2ad7b1;
const ID_DURATION = 0x4489;

function readId(b: Uint8Array, o: number): { id: number; len: number } | null {
  const first = b[o];
  if (first === undefined || first === 0) return null;
  const len = Math.clz32(first) - 23; // leading zeros in a byte + 1
  if (len < 1 || len > 4 || o + len > b.length) return null;
  let id = 0;
  for (let i = 0; i < len; i++) id = id * 256 + b[o + i];
  return { id, len };
}

function readSize(
  b: Uint8Array,
  o: number,
): { size: number; len: number; unknown: boolean } | null {
  const first = b[o];
  if (first === undefined || first === 0) return null;
  const len = Math.clz32(first) - 23;
  if (len < 1 || len > 8 || o + len > b.length) return null;
  let value = first & (0xff >> len);
  let allOnes = value === 0xff >> len;
  for (let i = 1; i < len; i++) {
    value = value * 256 + b[o + i];
    if (b[o + i] !== 0xff) allOnes = false;
  }
  return { size: value, len, unknown: allOnes };
}

export function parseWebmDuration(buf: Uint8Array): number | null {
  let timescale = 1_000_000;
  let duration: number | null = null;
  const v = dv(buf);

  function walk(start: number, end: number): void {
    let o = start;
    while (o < end && o < buf.length) {
      const id = readId(buf, o);
      if (!id) return;
      const sz = readSize(buf, o + id.len);
      if (!sz) return;
      const body = o + id.len + sz.len;
      const bodyEnd = sz.unknown ? end : Math.min(body + sz.size, end);
      if (id.id === ID_SEGMENT || id.id === ID_INFO) {
        walk(body, bodyEnd);
      } else if (
        id.id === ID_TIMECODE_SCALE &&
        sz.size >= 1 &&
        sz.size <= 8 &&
        body + sz.size <= buf.length
      ) {
        let n = 0;
        for (let i = 0; i < sz.size; i++) n = n * 256 + buf[body + i];
        if (n > 0) timescale = n;
      } else if (id.id === ID_DURATION && body + sz.size <= buf.length) {
        if (sz.size === 4) duration = v.getFloat32(body);
        else if (sz.size === 8) duration = v.getFloat64(body);
      }
      if (sz.unknown) return;
      o = body + sz.size;
    }
  }

  // EBML header must come first.
  if (readId(buf, 0)?.id !== 0x1a45dfa3) return null;
  walk(0, buf.length);
  return duration !== null && duration > 0 ? (duration * timescale) / 1e9 : null;
}

/** Returns duration in seconds from stored bytes, or null if unreadable. */
export async function readVideoDuration(
  read: RangeReader,
  totalSize: number,
  ext: "mp4" | "webm",
): Promise<number | null> {
  try {
    if (ext === "mp4") return await parseMp4Duration(read, totalSize);
    return parseWebmDuration(await read(0, Math.min(totalSize, 512 * 1024)));
  } catch {
    return null;
  }
}
