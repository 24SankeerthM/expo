import { describe, expect, it } from "vitest";
import {
  parseMp4Duration,
  parseWebmDuration,
  readVideoDuration,
  type RangeReader,
} from "./metadata";

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const box = (type: string, payload: number[]) => [
  ...u32(8 + payload.length),
  ...ascii(type),
  ...payload,
];

function mp4(seconds: number, moovFirst: boolean, timescale = 1000): Uint8Array {
  const ftyp = box("ftyp", [...ascii("isom"), ...u32(0), ...ascii("isom")]);
  // mvhd v0: version/flags(4) creation(4) modification(4) timescale(4) duration(4) + padding
  const mvhd = box("mvhd", [
    0,
    0,
    0,
    0,
    ...u32(0),
    ...u32(0),
    ...u32(timescale),
    ...u32(Math.round(seconds * timescale)),
    ...Array(80).fill(0),
  ]);
  const moov = box("moov", mvhd);
  const mdat = box("mdat", Array(5000).fill(7));
  return new Uint8Array(moovFirst ? [...ftyp, ...moov, ...mdat] : [...ftyp, ...mdat, ...moov]);
}

const reader =
  (buf: Uint8Array): RangeReader =>
  async (start, length) =>
    buf.subarray(start, start + length);

describe("parseMp4Duration", () => {
  it("reads moov at the start (faststart)", async () => {
    const b = mp4(45.5, true);
    expect(await parseMp4Duration(reader(b), b.length)).toBeCloseTo(45.5);
  });
  it("reads moov at the end", async () => {
    const b = mp4(88, false, 600);
    expect(await parseMp4Duration(reader(b), b.length)).toBeCloseTo(88);
  });
  it("returns null for non-mp4 and truncated files", async () => {
    const junk = new Uint8Array(200).fill(1);
    expect(await parseMp4Duration(reader(junk), junk.length)).toBeNull();
    const b = mp4(10, false).subarray(0, 100); // moov cut off
    expect(await parseMp4Duration(reader(b), b.length)).toBeNull();
  });
  it("does not loop forever on a zero-size trailing box", async () => {
    const b = new Uint8Array([...box("ftyp", ascii("isom")), ...u32(0), ...ascii("free")]);
    await expect(parseMp4Duration(reader(b), b.length)).resolves.toBeNull();
  });
});

const sz = (n: number) => [0x80 | n]; // 1-byte EBML size for n < 127
const f64 = (x: number) => [...new Uint8Array(new Float64Array([x]).buffer)].reverse();

function webm(durationUnits: number, timecodeScale = 1_000_000): Uint8Array {
  const ebml = [0x1a, 0x45, 0xdf, 0xa3, ...sz(0)];
  const scale = [
    0x2a,
    0xd7,
    0xb1,
    ...sz(3),
    (timecodeScale >> 16) & 255,
    (timecodeScale >> 8) & 255,
    timecodeScale & 255,
  ];
  const dur = [0x44, 0x89, ...sz(8), ...f64(durationUnits)];
  const info = [0x15, 0x49, 0xa9, 0x66, ...sz(scale.length + dur.length), ...scale, ...dur];
  const segment = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ...info];
  return new Uint8Array([...ebml, ...segment]);
}

describe("parseWebmDuration", () => {
  it("reads duration with default 1ms timecode scale (unknown-size segment)", () => {
    expect(parseWebmDuration(webm(30_000))).toBeCloseTo(30);
  });
  it("respects TimecodeScale", () => {
    expect(parseWebmDuration(webm(15_000, 2_000_000))).toBeCloseTo(30); // 15000 units x 2ms
  });
  it("returns null for non-webm or missing duration", () => {
    expect(parseWebmDuration(new Uint8Array(64).fill(3))).toBeNull();
    expect(parseWebmDuration(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...sz(0)]))).toBeNull();
  });
});

describe("readVideoDuration", () => {
  it("dispatches by extension and swallows errors", async () => {
    const m = mp4(20, true);
    expect(await readVideoDuration(reader(m), m.length, "mp4")).toBeCloseTo(20);
    const w = webm(15_000);
    expect(await readVideoDuration(reader(w), w.length, "webm")).toBeCloseTo(15);
    const boom: RangeReader = async () => {
      throw new Error("io");
    };
    expect(await readVideoDuration(boom, 100, "mp4")).toBeNull();
  });
});
