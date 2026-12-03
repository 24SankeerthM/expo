import { redirect } from "next/navigation";
import { friendlyDbError } from "@/lib/deal/states";
import { setFlash } from "@/lib/flash";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/roles";

export async function requireRole(role: Role) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").single();
  if (profile?.role !== role) redirect("/login");
  return { supabase, userId: data.user.id };
}

/** Flash a result and go back to `path`. */
export async function done(
  path: string,
  error?: { code?: string; message?: string } | string | null,
  ok?: string,
): Promise<never> {
  if (error) {
    await setFlash("err", typeof error === "string" ? error : friendlyDbError(error));
  } else if (ok) {
    await setFlash("ok", ok);
  }
  redirect(path);
}
