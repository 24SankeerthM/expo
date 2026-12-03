# Progress

- [~] Phase 1: Foundation, auth, profiles, companies (code done; live-Supabase checks pending, see below)
- [~] Phase 2: Stalls, products, uploads (R2 behind storage interface), plans/flags (code done; live checks pending)
- [~] Phase 3: Video showcase, uploads with server-side checks, moderation (code done; live checks pending)
- [~] Phase 4: Expos, pavilions, presence, search (code done; live checks pending)
- [~] Phase 5: RFQ/quotes, buyer anonymity, sample cart + mock escrow, visit booking, card exchange, notifications (code done; live checks pending)
- [~] Phase 6: Chat and Jitsi video calls with consent rules (code done; live checks pending)
- [ ] Phase 7
- [ ] Phase 8
- [ ] Phase 9
- [ ] Phase 10

## Phase 1 status

Done: Next.js 16 + Tailwind + shadcn/ui, ESLint, Prettier, Vitest, Playwright, GitHub Actions CI;
Supabase SSR clients; migrations 0001 (profiles, feature_flags) and 0002 (display_name, companies, RLS);
password and magic-link auth with role selection; `proxy.ts` role guards; header/footer/landing;
seed script; README; `.env.example`.
Checks run here: lint, format:check, typecheck, build clean; 15 Vitest and 4 Playwright tests pass.

Not verified (needs you):

- Real anon key in `.env.local` (currently a placeholder); service-role key and SEED_PASSWORD for seeding.
- Apply migrations 0001 and 0002 to the Supabase project; add `/auth/callback` redirect URL.
- pgTAP RLS tests (`supabase test db`, needs Docker): written, never run.
- Live signup, login, magic link and `npm run seed`: never run.
- CI workflow never run on GitHub (nothing pushed).

## Phase 2 status

Done: migration 0003 (categories, plans, stalls, products, product_images, RLS, product-limit trigger,
`public_company_profiles` view); storage interface with mock and R2 drivers, presign API, uploader with
progress bar; exhibitor company/stall/product pages with Zod; public `/stall/[slug]`; seed stalls and products.
Checks run here: lint, format, typecheck, build clean; 31 Vitest tests pass (validation, upload rules, key ownership).

Not verified (needs you):

- Migrations 0001-0003 applied to Supabase; pgTAP (`supabase test db`) never run (needs Docker).
- Live flows: create company, stall, product, upload image/PDF, publish, view as anonymous visitor.
- Real R2 upload (needs bucket, CORS allowing PUT from your site, API token). Mock driver is the default.
- Phases 3 and 4 not started.

## Phase 3 status

Done: migration 0004 (`stall_videos`, duration limits as DB constraints, immutable content, status-transition
trigger, RLS, GPS hidden behind `video_geo()`, company factory coordinates); MP4/WebM server-side duration reader;
presigned video upload with progress and retry; client-side length check, consent-gated geolocation, poster capture;
YouTube/Vimeo link fallback; exhibitor `/exhibitor/stall/videos`; tabbed Pitch/Factory/Products player on the stall
page; admin `/admin/moderation` queue (shows GPS distance from the registered factory).
Checks run here: lint, format, typecheck, build clean; 59 Vitest tests pass.

Not verified (needs you):

- Apply migration 0004; run `supabase test db` (pgTAP `rls_videos.test.sql` never run).
- Live upload of real MP4/WebM files, geolocation prompt, moderation flow, R2 CORS for large PUTs.
- Subtitle tracks (.vtt) are not implemented; captions are a text line under each video.
- Phase 4 not started.

## Phase 4 status

Done: migration 0005 (expos with time-derived status, pavilions, expo_stalls applications with composite FK to same-expo pavilions,
stall_presence in the Realtime publication with a 5-minute heartbeat TTL, `search_stalls()` full-text + trigram + filters,
`stall_rank_score()` with a paid-boost TODO, nullable sponsor/feature/boost fields guarded from owners); admin `/admin/expos`
(create, pavilions, approve applications, assign stalls); exhibitor `/exhibitor/expos` and Go Live toggle with heartbeat;
buyer home (expo hero, featured pavilions, LIVE NOW rail via Realtime, vertical pitch feed, marketplace preview);
public `/marketplace` and `/expo/[slug]`; seed expos.
Checks run here: lint, format, typecheck, build clean; 78+ Vitest tests (expo status/IST, presence TTL, search params).

Not verified (needs you):

- Apply migration 0005; run `supabase test db` (`rls_expos_search.test.sql` never run).
- Realtime requires the `supabase_realtime` publication (the migration adds the table if the publication exists).
- Optional: schedule `sync_expo_status()` / `expire_presence()` with pg_cron (commented in the migration); the app also calls them lazily.

## Phase 5 status

Done: migration 0006 (buyer_profiles with alias numbers, `buyer_consents`, RFQs + quotes with state-machine triggers and RPCs,
sample cart/orders with a mock escrow state machine, visit settings/availability/bookings with GiST double-booking constraints,
company cards + exchanges, notifications, `exhibitor_*` alias views); buyer pages (`/buyer/profile|rfqs|cart|orders|visits|cards|privacy`,
RFQ form + sample button on stalls, `/stall/[slug]/visit` slot picker); exhibitor pages (`/exhibitor/rfqs|orders|visits|card`);
notification bell + `/notifications`; `.ics` download (`/api/visits/[id]/ics`) and emailed invites via Resend; flash messages.
Checks run here: lint, format, typecheck clean; Vitest covers RFQ/quote/sample state tables, slots, ICS, validation and a static
anonymity guard. pgTAP `supabase/tests/rls_deal_desk.test.sql` (76 assertions: anonymity, state machines, booking conflicts) written, NOT run.

Not verified (needs you):

- Apply migration 0006; run `supabase test db` (needs Docker). Never executed, so expect to fix small SQL slips.
- `SUPABASE_SERVICE_ROLE_KEY` (notifications) and optionally `RESEND_API_KEY`/`RESEND_FROM` (email) in `.env.local`.
- Live flows below. Real payments and escrow are Phase 8; chat/video consent is Phase 6.

Manual test steps:

1. Sign in as a buyer, open `/buyer/profile`, set city and industry: the alias preview appears.
2. On a published stall click Request quote (qty defaults to MOQ on a product). Sign in as that exhibitor: `/exhibitor/rfqs` shows "Buyer #NNNN, City, Industry" and no name or phone.
3. Send a quote; the buyer gets an alert. Buyer accepts at `/buyer/rfqs`; the exhibitor now sees name, company, phone, email.
4. Buyer opens `/buyer/privacy` and withdraws access; the exhibitor is back to the alias.
5. Buyer adds a sample to the cart, checks out, pays (mock escrow); exhibitor sees the address only now, marks shipped with tracking; buyer marks received, then closes.
6. Exhibitor sets availability and address at `/exhibitor/visits`; buyer books at `/stall/<slug>/visit`; a second buyer cannot take the same slot; reschedule and cancel from either side; download the .ics.
7. Buyer clicks Exchange cards; exhibitor approves at `/exhibitor/card`; buyer sees phone and email at `/buyer/cards`.

## Phase 6 status

Done: migration 0007 (conversations, messages, call_sessions, definer functions `start_conversation`/`send_message`/`mark_conversation_read`/`start_call`/`end_call`,
alias-aware `exhibitor_conversations` and `exhibitor_messages` views, Realtime publication); `/buyer/messages` and `/exhibitor/messages` with threads, unread counts,
live refresh and an embedded Jitsi call; Message buttons on stalls and RFQ cards; notifications and throttled emails (no message text).
Checks run here: lint, format, typecheck, build, 130 Vitest tests (Jitsi room/URL helpers, message validation, anonymity guard extended).
pgTAP `supabase/tests/rls_chat.test.sql` (49 assertions) written, NOT run.

Not verified (needs you):

- Apply migration 0007; run `supabase test db` (Docker). Never executed.
- Camera and microphone behaviour in the Jitsi iframe, and Realtime delivery, need a live browser test with two accounts.
- Public meet.jit.si has no auth; set `NEXT_PUBLIC_JITSI_DOMAIN` to your own server later if needed.

Manual test steps:

1. Buyer opens a stall and clicks Message; type a hello. Exhibitor sees it at `/exhibitor/messages` with the alias only.
2. Exhibitor replies; the buyer's thread updates without reload. Unread badges clear when a thread is opened.
3. Exhibitor opens `/exhibitor/rfqs` and clicks Message buyer on an RFQ; the buyer answers; the exhibitor now sees the real name.
4. Either side clicks Start video call; the other gets a notification and sees the embedded room; End call closes it for both.
5. Buyer withdraws access at `/buyer/privacy`; the exhibitor's thread header goes back to the alias.

### Phase 6 (part 2) status

Done: migration 0008 (accept-quote creates the conversation, `call_requests` with ringing/accepted/declined/missed/cancelled, `request_call`/`answer_call`/`cancel_call`/`expire_calls`,
block and report with an admin queue, message/conversation/call/report throttles, WhatsApp opt-in exposed through the alias views); Call now button on LIVE stalls, buyer ringing page,
exhibitor incoming-call popup (Realtime), block/report/WhatsApp controls in threads, `/admin/reports`.
pgTAP `supabase/tests/rls_calls_abuse.test.sql` (41 assertions) written, NOT run. 134 Vitest tests pass.

Manual steps: (1) exhibitor toggles Go Live; buyer sees Call now on the stall and clicks it; exhibitor sees the popup, accepts, both land in the thread with the Jitsi room.
(2) Let a call ring 45s: the buyer sees "did not answer" and the exhibitor has a missed record. (3) Block, unblock and report from a thread; admin resolves at `/admin/reports`.
(4) Buyer ticks the WhatsApp box on `/buyer/profile`; the exhibitor thread shows the wa.me link; untick and it disappears. (5) Accept a quote and open Messages: the chat exists.

## Phase 7 status

Done: migration 0009 (GSTIN checksum in SQL, derived tiers 0-3, documents, GSTIN checks, GPS checks, append-only audit log, `app_settings` radius, public view + `search_stalls` with tier/business type/export-verified);
`/exhibitor/kyb` (identifiers, GSTIN check, document upload); admin `/admin/kyb` queue and `/admin/kyb/[id]` console (document viewer, approve/reject with reason, business type, GPS check, site review, tier cap, audit log);
badges on stalls, cards and search results; verified filter; provider interfaces with manual implementations and paid-API stubs; seed gives demo exhibitors real tiers.
Checks: lint, format, typecheck, build clean; Vitest covers GSTIN checksum, name matching, tier transitions, badges, GPS distance, providers, schemas. pgTAP `supabase/tests/rls_kyb.test.sql` (61 assertions: tiers, guards, documents, GPS, cap, audit log) written, NOT run.

Manual steps: (1) exhibitor opens `/exhibitor/kyb`, enters a checksum-valid GSTIN and the matching registered name: Tier 1. (2) uploads IEC + GST certificates; admin approves in `/admin/kyb/<id>`: Tier 2, Verified badge appears on the stall and in search; the "Verified" filter includes it.
(3) upload a factory video with GPS; admin clicks Run GPS check, then Approve site review (a reason is required if it is not a match): Tier 3. (4) change the GSTIN as exhibitor: tier drops to 0. (5) admin caps a tier and lifts it; check the audit log.

## Phase 8 status

Done: migration 0010 (escrow orders and state machine trigger, immutable balanced double-entry ledger, holds, simulated payouts, webhook de-dup, dispatch proofs, disputes with evidence, timers); Razorpay TEST checkout (`/buyer/pay/[id]`), `/api/razorpay/webhook` (signature + idempotency), `/api/razorpay/verify`, `/api/cron/escrow`; buyer `/buyer/escrow`, exhibitor `/exhibitor/escrow` (production, video proof, tracking), admin `/admin/escrow` (verify proofs, resolve disputes, ledger totals), `/disputes/[id]`; global Test mode banner; advance payment on accepted quotes.
Checks: Vitest covers state machine, ledger balance, signatures, webhook idempotency. pgTAP `supabase/tests/rls_escrow.test.sql` (38) and the updated `rls_deal_desk.test.sql` (71) written, NOT run.

Manual steps: (1) apply 0010; set `RAZORPAY_KEY_ID/SECRET/WEBHOOK_SECRET` (test) and `CRON_SECRET`; point a Razorpay test webhook (event payment.captured) at `/api/razorpay/webhook`. Without keys in dev, the pay page offers a simulated payment. (2) Buyer checks out samples, clicks Pay into escrow, pays with test card 4111 1111 1111 1111: order is Funded. (3) Exhibitor opens `/exhibitor/escrow`, marks in production, uploads a video with courier/tracking. (4) Admin verifies at `/admin/escrow`. (5) Buyer confirms delivery and releases; ledger shows a simulated payout. (6) Open a dispute with evidence and resolve it as admin. (7) `curl -X POST -H "Authorization: Bearer $CRON_SECRET" /api/cron/escrow`.

## Phase 9 status

Done: migration 0011 (admin action log, flag helpers, plans/entitlements/company plans, products-limit trigger, privacy-safe `analytics_events` + `track_event`, aggregate functions, sponsored placements + public active view, lead unlocks, admin user/stat functions); tracking on stall visit, video play/watch time, RFQ start, call request; `/exhibitor/analytics` (Recharts: traffic, watch-through per video kind, funnel, table views); admin `/admin/users`, `/admin/companies` (plans), `/admin/flags` (with action log), `/admin/sponsored`; homepage banner; existing admin pages for expos, moderation, KYB and reports are linked from the dashboard.
Checks: Vitest covers entitlements, flag gating, sponsored windows, tracking schema, funnel maths (14 new). pgTAP `supabase/tests/rls_analytics_plans.test.sql` (26) written, NOT run.

Manual steps: (1) apply 0011. (2) Browse a published stall in a private window, play a video; as the exhibitor open `/exhibitor/analytics` (own visits are not counted). (3) Admin `/admin/flags`: turn on `billing_enabled` and `exhibitor_plans`; a Free exhibitor now sees "not included in your plan" and a 6th product is refused; set Growth at `/admin/companies` and analytics return. Turn both off again. (4) Turn on `sponsored_placements` and create a homepage banner at `/admin/sponsored`; it appears on `/`.

## Phase 10 status

Done: security review (`docs/SECURITY.md`, one high-severity finding fixed: buyer-id helper functions), headers/CSP, rate limits on presign/verify/track, JSON logging + `onRequestError` + error page + `/api/health`, SEO (sitemap, robots, per-stall metadata and OpenGraph, JSON-LD), compliance draft pages and footer links, performance indexes, `scripts/audit-rls.mjs`, `scripts/scan-secrets.mjs`, `npm run predeploy` / `npm run deploy`, `docs/PRODUCTION.md`, five Playwright journeys (`e2e/journeys.spec.ts`), `docs/TEST_REPORT.md`.
Lighthouse (local production build, mobile emulation, home page): performance 86, accessibility 100, best practices 100, SEO 100. The performance target of 90 was NOT met on home; stall and marketplace were not measured.

Manual steps: see `docs/PRODUCTION.md` (setup checklist and post-deploy smoke test) and the Phase 8/9 steps above.
