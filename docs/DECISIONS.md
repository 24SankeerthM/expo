# Architecture Decisions

- 2026-12-03: Next.js 16 renamed `middleware` to `proxy`; route guards live in `src/proxy.ts`. Role lookup is one extra DB query per request: simple now, revisit with a JWT custom claim if it gets slow.
- 2026-12-03: Admin role is never self-assignable. The signup trigger coerces anything but `exhibitor` to `buyer`; RLS blocks users changing their own role. Admins are promoted manually in the DB.
- 2026-12-03: shadcn/ui deferred to Phase 2 (plain Tailwind forms for Phase 1) to keep this phase small.
- 2026-12-03: All billing feature flags seeded OFF in `feature_flags`.
- 2026-12-03: `companies.owner_id` is UNIQUE (one company per exhibitor) to keep Phase 1 simple; relax with a migration if multi-company is needed.
- 2026-12-03: Owners cannot change `kyb_status` (RLS); only admins verify. Inserts must start `pending`.
- 2026-12-03: shadcn/ui now uses Base UI (no `asChild`); links are styled with `buttonVariants`.
- 2026-12-03: Magic-link `role` metadata only applies to new accounts; admin is never assignable via auth metadata.
- 2026-12-03: Footer has no dynamic year; Next 16 Cache Components rejects `new Date()` during prerender.
- 2026-12-03: Owner decision: new tests (unit, pgTAP RLS, e2e) deferred until after Phase 7. Risk accepted: RLS and the buyer-consent rule go unverified until then, so write policies carefully and review them by hand; existing tests stay in CI.
- 2026-12-03: Owner revised test deferral: from Phase 2 on, tests cover RLS and business rules only; UI/e2e tests wait until after Phase 7.
- 2026-12-03: Phase 2: `stalls.categories` is a text[] of category slugs (GIN-indexed) instead of a join table; validated in the server action against `categories`. Simple now; revisit if category metadata is needed per stall.
- 2026-12-03: One stall per company (`stalls.company_id` UNIQUE).
- 2026-12-03: Product `catalogue_pdf_url` is stored as `catalogue_pdf_key` (a storage key); URLs are derived from `NEXT_PUBLIC_STORAGE_BASE_URL` so the bucket host can change.
- 2026-12-03: Uploads: public R2 bucket, keys `<userId>/<uuid>.<ext>`; presign signs ContentLength. Server actions only accept keys prefixed with the caller's user id. Mock driver writes to ./.uploads (dev only, 404 in production).
- 2026-12-03: Public company info comes from view `public_company_profiles` (owner-rights view exposing only safe columns) so GSTIN/IEC/plan stay private.
- 2026-12-03: Plans: only 'free' is active, unlimited products (max_products NULL). 'starter'/'pro' are seeded inactive; a DB trigger enforces max_products when set.
