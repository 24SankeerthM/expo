export type EmailAttachment = { filename: string; content: string; contentType?: string };

/**
 * Sends through Resend's HTTP API. Without RESEND_API_KEY it does nothing (dev).
 * Never put buyer identity in mail to exhibitors before consent: callers pass alias-only text.
 */
export async function sendEmail(args: {
  to: string;
  subject: string;
  text: string;
  attachments?: EmailAttachment[];
}): Promise<{ sent: boolean; reason?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { sent: false, reason: "RESEND_API_KEY not set" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM ?? "Video Expo <onboarding@resend.dev>",
        to: [args.to],
        subject: args.subject,
        text: args.text,
        attachments: args.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
        })),
      }),
    });
    return res.ok ? { sent: true } : { sent: false, reason: `Resend responded ${res.status}` };
  } catch {
    return { sent: false, reason: "network error" };
  }
}
