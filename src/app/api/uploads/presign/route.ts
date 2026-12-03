import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getStorage } from "@/lib/storage";
import { publicUrl } from "@/lib/storage/public-url";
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
  const { data: profile } = await supabase.from("profiles").select("role").single();
  if (profile?.role !== "exhibitor") {
    return NextResponse.json({ error: "Only exhibitors can upload" }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });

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
