import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getStorage } from "@/lib/storage";
import { publicUrl } from "@/lib/storage/public-url";
import { rateLimit } from "@/lib/rate-limit";
import { makeKey, validateUpload } from "@/lib/storage/rules";

const bodySchema = z.object({
  kind: z.enum(["image", "pdf", "video"]),
  contentType: z.string().max(100),
  size: z.number().int().positive(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!rateLimit(`presign:${data.user.id}`, 30, 60_000))
    return NextResponse.json({ error: "Too many uploads. Wait a minute." }, { status: 429 });
  const { data: profile } = await supabase.from("profiles").select("role").single();
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  // Exhibitors upload anything; admins banner images; buyers RFQ attachments (image/pdf).
  const role = profile?.role;
  const allowed =
    role === "exhibitor" ||
    (role === "admin" && parsed.data.kind === "image") ||
    (role === "buyer" && parsed.data.kind !== "video"); // RFQ attachments
  if (!allowed) return NextResponse.json({ error: "Not allowed to upload" }, { status: 403 });

  const check = validateUpload(parsed.data);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const key = makeKey(data.user.id, check.ext);
  const { url } = await getStorage().presignPut({
    key,
    contentType: parsed.data.contentType,
    size: parsed.data.size,
  });
  return NextResponse.json({ uploadUrl: url, key, publicUrl: publicUrl(key) });
}
