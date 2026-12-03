# Progress

- [~] Phase 1: Foundation, auth, profiles, companies (code done; live-Supabase checks pending, see below)
- [~] Phase 2: Stalls, products, uploads (R2 behind storage interface), plans/flags (code done; live checks pending)
- [ ] Phase 3
- [ ] Phase 4
- [ ] Phase 5
- [ ] Phase 6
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
