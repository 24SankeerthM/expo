# Production checklist

One command after the one-time setup: `npm run deploy` (runs lint, typecheck, unit tests, RLS audit, secrets scan and build; pushes migrations with `supabase db push`; runs `vercel deploy --prod`). Use `npm run predeploy` to run only the checks, `npm run deploy -- --skip-db` to skip migrations.

## One-time setup

- [ ] Supabase project: apply migrations `0001` to `0012` (`supabase link`, `supabase db push`). Enable email confirmation and set the Site URL and redirect URLs to the production domain.
- [ ] Run `supabase test db` against a local stack and fix every failing pgTAP assertion (suites for RLS, chat, calls, KYB, deal desk, escrow, analytics). **They have never been run.**
- [ ] Create the first admin: sign up, then `update public.profiles set role = 'admin' where id = '<uuid>';` in the SQL editor. Turn on MFA for that account.
- [ ] Cloudflare R2 bucket with CORS for PUT from the site origin; set `STORAGE_DRIVER=r2`, `R2_*`, `NEXT_PUBLIC_STORAGE_BASE_URL`. Plan the private bucket for KYB documents, dispatch proofs and dispute evidence (see SECURITY.md section 6).
- [ ] Vercel project with these environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only), `NEXT_PUBLIC_SITE_URL`, storage vars, `RESEND_API_KEY` + `RESEND_FROM` (verified domain), `NEXT_PUBLIC_JITSI_DOMAIN`, `CRON_SECRET`, optional `ERROR_WEBHOOK_URL`. Razorpay vars (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) must be `rzp_test_` keys: the code refuses live keys.
- [ ] Razorpay dashboard (test mode): webhook to `https://<domain>/api/razorpay/webhook`, event `payment.captured`, secret = `RAZORPAY_WEBHOOK_SECRET`.
- [ ] Schedulers (Vercel Cron, GitHub Actions or pg_cron): `POST /api/cron/escrow` every 15 minutes with `Authorization: Bearer $CRON_SECRET`; run `select public.purge_old_events(180)` weekly; `select public.expire_calls()` is also lazy.
- [ ] Uptime monitor (free UptimeRobot or Better Stack) on `GET /api/health`, alert by email.
- [ ] Error tracking: server errors are logged as JSON lines (`request_error`) in the host's log drain and, if set, posted to `ERROR_WEBHOOK_URL`. Sentry's free tier is a good upgrade (not installed).
- [ ] Domain with HTTPS; confirm HSTS and the CSP in the browser console on every main page (home, stall, marketplace, messages with a Jitsi call, checkout).
- [ ] Seed data only in non-production: never run `npm run seed` against production.

## Before accepting real users

- [ ] Lawyer reviews Terms, Privacy (DPDP), Refund and Escrow, Grievance pages and removes the DRAFT banners; appoint the Grievance Officer and fill the placeholders.
- [ ] DPDP: data export and deletion process (currently manual via the Grievance Officer), consent records, retention schedule, processor list.
- [ ] Keep the Test mode banner. Do not enable real payments until the legal items in `docs/DECISIONS.md` (payment aggregator/nodal escrow, KYC, TDS/GST) are done.
- [ ] Independent penetration test; fix findings in `docs/SECURITY.md` section 8.
- [ ] Backups: enable Supabase point-in-time recovery; test a restore.

## Post-deploy smoke test (10 minutes)

1. `/api/health` returns `{"ok":true}`. `/robots.txt` and `/sitemap.xml` load.
2. Sign up as buyer and as exhibitor; confirm emails arrive.
3. Exhibitor publishes a stall with a video; admin approves it; stall page shows video and OG tags (`view-source:`).
4. Buyer sends an RFQ; exhibitor sees only the alias; sends a quote; buyer accepts; chat exists.
5. Sample order paid with the Razorpay test card; webhook arrives; admin verifies proof; buyer confirms; ledger shows a simulated payout.
6. Trigger a test server error and confirm it reaches the log or `ERROR_WEBHOOK_URL`.
