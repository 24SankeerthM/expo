import { sendEmail, type EmailAttachment } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

export type Notice = {
  kind: string;
  title: string;
  body?: string;
  link?: string;
  email?: { subject?: string; text?: string; attachments?: EmailAttachment[] } | boolean;
};

/**
 * In-app notification + optional email. Best effort: failures never break the user's action.
 * Callers must pass alias-only text when the recipient is an exhibitor.
 */
export async function notify(userId: string, n: Notice): Promise<void> {
  const admin = createAdminClient();
  if (!admin) return;
  try {
    await admin.from("notifications").insert({
      user_id: userId,
      kind: n.kind,
      title: n.title.slice(0, 200),
      body: (n.body ?? "").slice(0, 1000),
      link: n.link ?? null,
    });
    if (n.email) {
      const { data } = await admin.auth.admin.getUserById(userId);
      const to = data.user?.email;
      if (to) {
        const o = typeof n.email === "object" ? n.email : {};
        await sendEmail({
          to,
          subject: o.subject ?? n.title,
          text: `${o.text ?? n.body ?? n.title}\n\n${n.link ? (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000") + n.link : ""}`.trim(),
          attachments: o.attachments,
        });
      }
    }
  } catch {
    /* never block the caller */
  }
}

export async function stallOwnerId(stallId: string): Promise<string | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data: stall } = await admin
    .from("stalls")
    .select("company_id")
    .eq("id", stallId)
    .maybeSingle();
  if (!stall) return null;
  const { data: company } = await admin
    .from("companies")
    .select("owner_id")
    .eq("id", stall.company_id)
    .maybeSingle();
  return (company?.owner_id as string | undefined) ?? null;
}

export async function companyOwnerId(companyId: string): Promise<string | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from("companies")
    .select("owner_id")
    .eq("id", companyId)
    .maybeSingle();
  return (data?.owner_id as string | undefined) ?? null;
}
