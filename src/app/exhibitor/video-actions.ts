"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStorage } from "@/lib/storage";
import {
  VIDEO_TYPES,
  checkDuration,
  clampCapturedAt,
  MAX_VIDEO_BYTES,
  parseExternalVideoUrl,
} from "@/lib/video/rules";
import { keyBelongsTo } from "@/lib/storage/rules";
import { readVideoDuration } from "@/lib/video/metadata";
import { registerVideoSchema, type RegisterVideoInput } from "@/lib/validation/video";

export type VideoResult = { error?: string; ok?: boolean };

async function requireExhibitor() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").single();
  if (profile?.role !== "exhibitor") redirect("/login");
  return { supabase, userId: data.user.id };
}

async function discard(keys: (string | undefined | null)[]) {
  const storage = getStorage();
  await Promise.all(
    keys.filter((k): k is string => !!k).map((k) => storage.remove(k).catch(() => {})),
  );
}

export async function registerVideo(input: RegisterVideoInput): Promise<VideoResult> {
  const { supabase, userId } = await requireExhibitor();
  const parsed = registerVideoSchema.safeParse(input);
  if (!parsed.success) {
    await discard([input.storageKey, input.posterKey].filter((k) => k && keyBelongsTo(userId, k)));
    return { error: parsed.error.issues[0].message };
  }
  const v = parsed.data;
  const fail = async (error: string): Promise<VideoResult> => {
    await discard([v.storageKey, v.posterKey]);
    return { error };
  };

  const { data: company } = await supabase
    .from("companies")
    .select("id")
    .eq("owner_id", userId)
    .maybeSingle();
  const { data: stall } = company
    ? await supabase.from("stalls").select("id").eq("company_id", company.id).maybeSingle()
    : { data: null };
  if (!stall) return fail("Create your stall first");

  if (v.productId) {
    const { data: product } = await supabase
      .from("products")
      .select("id")
      .eq("id", v.productId)
      .eq("stall_id", stall.id)
      .maybeSingle();
    if (!product) return fail("Product not found");
  }

  const base = {
    stall_id: stall.id,
    product_id: v.productId ?? null,
    kind: v.kind,
    caption: v.caption,
  };
  let row: Record<string, unknown>;

  if (v.mode === "link") {
    const ext = parseExternalVideoUrl(v.url ?? "");
    if (!ext) return fail("Use a YouTube or Vimeo link (unlisted is fine)");
    row = { ...base, source: ext.source, external_url: ext.embedUrl };
  } else {
    const key = v.storageKey!;
    const extName = key.split(".").pop() as string;
    if (!keyBelongsTo(userId, key) || (extName !== "mp4" && extName !== "webm"))
      return fail("Invalid file");
    if (
      v.posterKey &&
      (!keyBelongsTo(userId, v.posterKey) || !/\.(jpg|png|webp)$/.test(v.posterKey))
    ) {
      return fail("Invalid poster");
    }
    const storage = getStorage();
    const head = await storage.head(key);
    if (!head) return fail("Upload not found. Please try again.");
    if (head.size > MAX_VIDEO_BYTES || !(head.contentType in VIDEO_TYPES))
      return fail("Invalid video file");

    // Server-side metadata check: never trust the browser's duration.
    const seconds = await readVideoDuration(
      (s, n) => storage.getRange(key, s, n),
      head.size,
      extName,
    );
    if (seconds === null) {
      return fail(
        "Could not read the video's length. Export as MP4 (H.264) or WebM and try again.",
      );
    }
    const check = checkDuration(v.kind, seconds);
    if (!check.ok) return fail(check.error);

    const geo =
      v.geoConsent && v.lat !== undefined && v.lng !== undefined
        ? { lat: v.lat, lng: v.lng }
        : null;
    row = {
      ...base,
      source: "upload",
      storage_key: key,
      poster_key: v.posterKey ?? null,
      duration_s: check.seconds,
      lat: geo?.lat ?? null,
      lng: geo?.lng ?? null,
      geo_consent: !!geo,
      captured_at: clampCapturedAt(v.capturedAtMs).toISOString(),
    };
  }

  const { error } = await supabase.from("stall_videos").insert(row);
  if (error) {
    if (error.code === "23505") {
      return fail(
        "You already have a pending or approved video of this type. Delete it first to replace it.",
      );
    }
    return fail("Could not save video");
  }
  return { ok: true };
}

export async function deleteVideo(formData: FormData) {
  const { supabase } = await requireExhibitor();
  const id = String(formData.get("id") ?? "");
  const { data: video } = await supabase
    .from("stall_videos")
    .select("id, storage_key, poster_key")
    .eq("id", id)
    .maybeSingle();
  if (video) {
    const { error } = await supabase.from("stall_videos").delete().eq("id", id);
    if (!error) await discard([video.storage_key, video.poster_key]);
  }
  redirect("/exhibitor/stall/videos");
}
