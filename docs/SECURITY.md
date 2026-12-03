# Security review (Phase 10)

Scope: the whole repository at the end of Phase 10. Method: reading every migration, route and server action; static audits you can re-run (`npm run audit:rls`, `npm run audit:secrets`); unit tests. **Nothing here was tested against a live Supabase instance or by an outside tester.** pgTAP suites exist but have never been executed (they need Docker + the Supabase CLI), so every RLS statement below is "designed and statically checked", not "proven".

## 1. Database: row level security

`npm run audit:rls` parses `supabase/migrations`: **50 tables, 50 with RLS enabled, 134 functions, 0 SECURITY DEFINER functions without a fixed `search_path`.**

- `webhook_events` has RLS on and deliberately no policy: only the service role (webhook route) touches it.
- Buyer identity: exhibitors have no policy on `buyer_profiles`, `buyer_consents`, `rfqs`, `visit_bookings`, `sample_orders`, `card_exchanges`, `conversations`, `messages`, `escrow_orders`; they read `exhibitor_*` views that show an alias until a consent row exists. `src/lib/anonymity-guard.test.ts` fails the build if exhibitor code queries those tables directly.
- Derived trust and money columns (KYB tier, escrow status, ledger) are writable only by SECURITY DEFINER functions; triggers block even admins from direct writes.

### Findings and fixes

| #   | Finding                                                                                                                                                                                                                                                                                   | Severity                                 | Status                                                                                                                                                                                                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1  | `rfq_buyer(uuid)` and `order_buyer(uuid)` (SECURITY DEFINER, executable by every role) returned the buyer's user id for any RFQ/order id. An exhibitor who knows an RFQ id from their inbox could learn the buyer's account id, which breaks the "no buyer identity before consent" rule. | High                                     | **Fixed** in `0012`: they, and `escrow_buyer`, now answer only for the buyer themself or an admin (RLS policies keep working because they compare with `auth.uid()`). pgTAP assertion added in `rls_escrow.test.sql`. Not run. |
| S2  | Phase 9 first draft created a second `plans` table that collided with the one from migration 0003 (and a duplicate product-limit trigger).                                                                                                                                                | Medium (would have failed the migration) | **Fixed** before commit: `0011` now extends `plans`/`companies.plan_key`.                                                                                                                                                      |
| S3  | Every Postgres function is executable by `PUBLIC` unless revoked. 20 small helpers (`is_admin`, `owns_company`, `stall_visible`, `search_stalls`, `flag_on`, etc.) are intentionally left open: they return only the caller's own state or public data.                                   | Info                                     | Accepted. Re-check when adding a helper that returns another person's data.                                                                                                                                                    |
| S4  | `/api/uploads/presign` had no rate limit.                                                                                                                                                                                                                                                 | Low                                      | **Fixed**: 30 per minute per user.                                                                                                                                                                                             |
| S5  | `/api/razorpay/verify` and `/api/track` had no request throttle.                                                                                                                                                                                                                          | Low                                      | **Fixed**: in-memory limiter (20/min per user, 120/min per IP) plus the database throttle on events (60/min per session). The limiter is per server instance, so it is a speed bump, not a guarantee.                          |

## 2. API route authorisation

| Route                        | Access control                                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/razorpay/webhook` | HMAC signature on the raw body (`RAZORPAY_WEBHOOK_SECRET`), event de-duplication, test keys only.                                                       |
| `POST /api/razorpay/verify`  | Signed-in user, rate limit, order must be visible to them under RLS, payment signature, then Razorpay is asked for the real payment and amount.         |
| `POST/GET /api/cron/escrow`  | `Authorization: Bearer CRON_SECRET`, constant-time compare, refused if the secret is under 16 chars.                                                    |
| `POST /api/uploads/presign`  | Signed-in, role matrix (exhibitor any kind, buyer image/pdf, admin image), content type and size allow-list, server-chosen key `<userId>/<uuid>.<ext>`. |
| `/api/uploads/mock/*`        | Disabled when `NODE_ENV=production` or `STORAGE_DRIVER=r2`.                                                                                             |
| `POST /api/track`            | Public by design; body size cap, schema validation, no identifiers stored.                                                                              |
| `GET /api/visits/[id]/ics`   | Reads through the caller's own RLS.                                                                                                                     |
| `GET /api/health`            | Public, reveals only up/down.                                                                                                                           |

Server actions call `requireRole()` or rely on SECURITY DEFINER functions that check `auth.uid()` themselves. Page routes under `/buyer`, `/exhibitor`, `/admin` are gated by `proxy.ts`; other signed-in pages (`/messages`, `/disputes`, `/buyer/pay`) call `auth.getUser()` and lean on RLS.

## 3. Rate limiting and abuse

Database-level: 20 messages/min, 500/day, conversation caps, call request caps, report caps, analytics 60 events/min/session. Application-level: the limiter above. **Not done:** login/signup brute-force limits beyond Supabase Auth's own settings, and an edge/WAF limit. Configure both in production.

## 4. Input handling

- All server inputs go through Zod or database `check` constraints; money is stored in integer paise.
- No user text is rendered with `dangerouslySetInnerHTML`. The only use is JSON-LD on stall pages, and `safeJsonLd` escapes `<` (unit tested).
- Message and report text is stored as plain text and rendered by React (escaped).
- External video embeds (YouTube/Vimeo) are sandboxed iframes; Jitsi is a plain iframe.

## 5. Headers

`next.config.ts` sends CSP, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (camera/microphone delegated to the Jitsi host only), COOP, and HSTS in production (`src/lib/security-headers.ts`, tested).

**Known weakness:** the CSP keeps `script-src 'unsafe-inline'` because Next.js injects inline bootstrap scripts and this build does not use per-request nonces. Moving to nonces is the first hardening step after launch. The CSP was reviewed but not exercised in a browser with real R2, Jitsi and Razorpay endpoints: **load every page once with the browser console open and fix any blocked-resource error before launch.**

## 6. Uploads

Presign enforces content type and size, but the file goes straight to R2, so the bytes are never inspected (no magic-number check, no malware scan). Mitigations: server-chosen keys, size caps, `X-Content-Type-Options: nosniff`, videos pass admin moderation before display. **Open risks:** files are in a _public_ bucket (KYB documents, dispatch proofs, dispute evidence are reachable by anyone who has the unguessable URL). Move sensitive kinds to a private bucket with short-lived signed URLs before real documents are collected.

## 7. Secrets

`npm run audit:secrets` scans the tree for key patterns: **no findings** (the only hit is the local, git-ignored `.env.local`). `.env.example` has names only. Razorpay code refuses any key that does not start `rzp_test_`. The service-role key is used only in server code (`src/lib/supabase/admin.ts`). If any real key was ever pasted in chat or committed, rotate it.

## 8. Open items

1. Run all pgTAP suites (`supabase test db`) and fix whatever fails.
2. Nonce-based CSP; private bucket for documents and proofs.
3. Rate limits for auth endpoints and an edge limiter; CAPTCHA on signup if abused.
4. Independent penetration test before real money or real KYC documents.
5. Admins are fully trusted: add MFA for admin accounts and review the `admin_actions` log.
