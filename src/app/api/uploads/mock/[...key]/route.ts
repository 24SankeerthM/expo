import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { MOCK_ROOT, MOCK_TYPES } from "@/lib/storage/mock";
import { isValidKey } from "@/lib/storage/rules";
import { MAX_VIDEO_BYTES } from "@/lib/video/rules";

// Dev-only stand-in for R2. Disabled in production and when STORAGE_DRIVER=r2.
type Ctx = { params: Promise<{ key: string[] }> };

function enabled() {
  return process.env.NODE_ENV !== "production" && process.env.STORAGE_DRIVER !== "r2";
}

async function keyFrom(ctx: Ctx) {
  const key = (await ctx.params).key.join("/");
  return isValidKey(key) ? key : null;
}

export async function PUT(request: Request, ctx: Ctx) {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  const key = await keyFrom(ctx);
  if (!key) return NextResponse.json({ error: "Bad key" }, { status: 400 });
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length === 0 || body.length > MAX_VIDEO_BYTES) {
    return NextResponse.json({ error: "Bad size" }, { status: 400 });
  }
  const file = path.join(MOCK_ROOT, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  return new NextResponse(null, { status: 200 });
}

export async function GET(request: Request, ctx: Ctx) {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  const key = await keyFrom(ctx);
  if (!key) return new NextResponse(null, { status: 400 });
  const file = path.join(MOCK_ROOT, key);
  try {
    const size = (await stat(file)).size;
    const data = await readFile(file);
    const type = MOCK_TYPES[key.split(".").pop() ?? ""] ?? "application/octet-stream";
    // Minimal Range support so <video> can seek in dev.
    const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(size - Number(m[2]), 0);
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start > end || start >= size) return new NextResponse(null, { status: 416 });
      return new NextResponse(data.subarray(start, end + 1), {
        status: 206,
        headers: {
          "Content-Type": type,
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Accept-Ranges": "bytes",
        },
      });
    }
    return new NextResponse(data, { headers: { "Content-Type": type, "Accept-Ranges": "bytes" } });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
