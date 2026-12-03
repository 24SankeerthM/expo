import { cookies } from "next/headers";

export type Flash = { t: "ok" | "err"; m: string };

/** One-shot message shown after a server action. Text only, never personal data. */
export async function setFlash(t: Flash["t"], m: string) {
  (await cookies()).set("flash", JSON.stringify({ t, m: m.slice(0, 200) }), {
    path: "/",
    maxAge: 60,
    sameSite: "lax",
    httpOnly: true,
  });
}

export async function readFlash(): Promise<Flash | null> {
  const raw = (await cookies()).get("flash")?.value;
  if (!raw) return null;
  try {
    const f = JSON.parse(raw) as Flash;
    return f && (f.t === "ok" || f.t === "err") && typeof f.m === "string" ? f : null;
  } catch {
    return null;
  }
}
