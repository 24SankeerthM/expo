# Video-First Digital B2B Expo & Deal Platform

Repo: `expo-platform`. Think Canton Fair / BIEC Bangalore, experienced online.

## Product spec

**Problem:** Exhibiting at physical expos costs Rs 3-15+ lakh for few real leads. Buyers waste lakhs travelling. IndiaMART/Alibaba feel spammy and full of middlemen.

**Solution:** A video-first digital expo plus online-to-offline deal platform. No 3D/VR.

### Roles

- Buyer
- Exhibitor (supplier/manufacturer)
- Admin

### Expo model

- Scheduled, time-bound Pavilions (e.g. Packaging & Machinery Expo, EV & Industrial Components Fair) with a LIVE NOW state for exhibitors.
- Plus an evergreen, searchable marketplace year-round.

### 3-part video showcase per stall

- (a) 60s founder pitch
- (b) 90s geo-tagged factory walkthrough
- (c) 15-30s product demo clips per SKU, with MOQ, pricing tiers, specs, PDF catalogue

### Deal desk

- RFQ
- Sample cart
- 1-click physical visit booking on the exhibitor calendar
- Digital visiting card exchange (GST/business card; phone hidden until buyer approves)

### Trust

- Multi-tier KYB: GSTIN, IEC, Manufacturer vs Trader badge
- GPS-stamped factory video matched to registered address
- Anonymous buyers until they accept a quote or start chat/video
- Escrow-style milestone payouts for samples/advance orders

### Monetisation (later phases)

- Free for buyers at launch.
- Exhibitor plans Rs 2,999-7,999/mo; sponsored banners, featured pavilions, pinned videos; paid lead unlocks.
- **ALL BILLING DISABLED/FREE FOR NOW.** Design the schema and feature flags so plans can be switched on later.

## Stack

- Next.js App Router + TypeScript + Tailwind + shadcn/ui
- Supabase: Postgres, Auth, RLS, Realtime
- Cloudflare R2 for video via presigned URLs
- Jitsi for live calls
- Resend for email
- Razorpay (test mode)
- Zod for validation
- Vitest + Playwright for tests

## Working rules

- Work one phase at a time. Before coding, show a short plan and wait for the user's OK.
- Enable Supabase RLS on every table. Policy tests (pgTAP) are deferred until after Phase 7; see docs/DECISIONS.md.
- Never expose buyer identity/contact fields to exhibitors unless a consent record exists.
- No secrets in code; use `.env.local` and keep `.env.example` updated.
- Phases 1-7: write tests only for risky parts (RLS policies and business rules such as limits and status transitions); skip UI/e2e tests. Run lint, typecheck, build and tests each phase. After Phase 7: a dedicated testing phase covers the rest.
- End each phase by updating `docs/PROGRESS.md`, listing manual test steps, and suggesting a commit message.
- Prefer simple, boring solutions; log any trade-off in `docs/DECISIONS.md`.
- New session drift: read this file and `docs/PROGRESS.md`, then continue the named phase.
