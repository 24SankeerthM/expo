# Video Expo

Video-first digital B2B expo and deal platform. See `CLAUDE.md` for the product spec and `docs/PROGRESS.md` for status.

Stack: Next.js (App Router, TS, Tailwind, shadcn/ui), Supabase, Zod, Vitest, Playwright.

## Setup

1. Node 22+, then `npm install`.
2. Copy `.env.example` to `.env.local` and fill in values from Supabase (Project Settings, API).
3. Apply migrations in order: paste each file in `supabase/migrations/` into the Supabase SQL editor
   (or run `supabase db push` with the CLI linked to your project).
4. In Supabase Auth settings: add `http://localhost:3000/auth/callback` to Redirect URLs.
5. Optional demo data: set `SUPABASE_SERVICE_ROLE_KEY` and `SEED_PASSWORD` in `.env.local`, then `npm run seed`. Migrations 0001-0006 must be applied; Phase 5 notifications need the service-role key, and email needs `RESEND_API_KEY`.
   Accounts: `admin@expo.test`, `exhibitor1..3@expo.test`, `buyer1..3@expo.test`.
6. `npm run dev` and open http://localhost:3000.

## Scripts

| Command                                       | What it does                                               |
| --------------------------------------------- | ---------------------------------------------------------- |
| `npm run dev`                                 | Dev server                                                 |
| `npm run lint` / `typecheck` / `format:check` | Static checks                                              |
| `npm test`                                    | Vitest unit tests                                          |
| `npm run e2e`                                 | Playwright tests (`npx playwright install chromium` first) |
| `supabase test db`                            | pgTAP RLS tests (needs Supabase CLI and Docker)            |
| `npm run seed`                                | Seed 1 admin, 3 exhibitors, 3 buyers                       |

CI (`.github/workflows/ci.yml`) runs lint, format check, typecheck, tests and build on every PR.

## Security notes

- RLS is enabled on every table. Admins are never created through signup; use the seed script or SQL.
- Never commit `.env.local` or paste keys into chat or prompts.
