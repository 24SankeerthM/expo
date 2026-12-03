// Structured JSON logs (one line each) that any log drain can parse. Never pass personal data or secrets.
type Level = "info" | "warn" | "error";

export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export async function reportError(
  event: string,
  err: unknown,
  fields: Record<string, unknown> = {},
) {
  const message = err instanceof Error ? err.message : String(err);
  log("error", event, {
    message,
    stack: err instanceof Error ? err.stack?.split("\n").slice(0, 6).join(" | ") : undefined,
    ...fields,
  });
  // Optional free-tier sink: any incoming-webhook URL (Slack, Discord, a Sentry-relay). Failures are swallowed.
  const hook = process.env.ERROR_WEBHOOK_URL;
  if (hook) {
    await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: `[${event}] ${message}`.slice(0, 1500) }),
      signal: AbortSignal.timeout(3000),
    }).catch(() => {});
  }
}
