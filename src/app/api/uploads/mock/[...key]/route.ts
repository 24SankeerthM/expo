import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { MAX_PDF_BYTES, isValidKey } from "@/lib/storage/rules";

// Dev-only stand-in for R2. Disabled in production and when STORAGE_DRIVER=r2.
const ROOT = path.join(process.cwd(), ".uploads");
const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

function enabled() {
  return process.env.NODE_ENV !== "production" && process.env.STORAGE_DRIVER !== "r2";
}

async function keyFrom(ctx: { params: Promise<{ key: string[] }> }) {
  const key = (await ctx.params).key.join("/");
  return isValidKey(key) ? key : null;
}

export async function PUT(request: Request, ctx: { params: Promise<{ key: string[] }> }) {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  const key = await keyFrom(ctx);
  if (!key) return NextResponse.json({ error: "Bad key" }, { status: 400 });
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length === 0 || body.length > MAX_PDF_BYTES) {
    return NextResponse.json({ error: "Bad size" }, { status: 400 });
  }
  const file = path.join(ROOT, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
  return new NextResponse(null, { status: 200 });
}

export async function GET(_request: Request, ctx: { params: Promise<{ key: string[] }> }) {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  const key = await keyFrom(ctx);
  if (!key) return new NextResponse(null, { status: 400 });
  try {
    const data = await readFile(path.join(ROOT, key));
    const ext = key.split(".").pop() ?? "";
    return new NextResponse(data, {
      headers: { "Content-Type": TYPES[ext] ?? "application/octet-stream" },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
