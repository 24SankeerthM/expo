export type HeaderEnv = {
  isProd: boolean;
  supabaseUrl?: string;
  storageBase?: string;
  jitsiDomain?: string;
};

const host = (u?: string) => {
  try {
    return u ? new URL(u).origin : "";
  } catch {
    return "";
  }
};

/**
 * Content-Security-Policy. 'unsafe-inline' scripts remain because Next.js injects inline bootstrap scripts
 * and we do not use per-request nonces yet (listed in docs/SECURITY.md). Everything else is allow-listed.
 */
export function buildCsp(env: HeaderEnv): string {
  const supabase = host(env.supabaseUrl);
  const supabaseWs = supabase.replace(/^https:/, "wss:");
  const storage = host(env.storageBase);
  const jitsi = env.jitsiDomain ? `https://${env.jitsiDomain}` : "https://meet.jit.si";
  const list = (...xs: string[]) => xs.filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    `script-src ${list("'self'", "'unsafe-inline'", env.isProd ? "" : "'unsafe-eval'", "https://checkout.razorpay.com")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${list("'self'", "data:", "blob:", storage, supabase)}`,
    `media-src ${list("'self'", "blob:", storage)}`,
    `font-src 'self' data:`,
    `connect-src ${list("'self'", supabase, supabaseWs, storage, "https://*.r2.cloudflarestorage.com", "https://api.razorpay.com", "https://lumberjack.razorpay.com")}`,
    `frame-src ${list(jitsi, "https://api.razorpay.com", "https://checkout.razorpay.com", "https://www.youtube-nocookie.com", "https://www.youtube.com", "https://player.vimeo.com")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(env.isProd ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function securityHeaders(env: HeaderEnv): { key: string; value: string }[] {
  const jitsi = env.jitsiDomain ? `https://${env.jitsiDomain}` : "https://meet.jit.si";
  return [
    { key: "Content-Security-Policy", value: buildCsp(env) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: `camera=(self "${jitsi}"), microphone=(self "${jitsi}"), geolocation=(self), payment=(self "https://checkout.razorpay.com")`,
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ...(env.isProd
      ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
      : []),
  ];
}
