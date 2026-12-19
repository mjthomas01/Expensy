# Project Memory & Session Log (`MEMORY.md`)

## Locked-In Client Decisions (Pre-Build)
- **User & Timezone:** Melvin, single personal user, `Europe/Dublin`.
- **Platform & Hosting:** Mobile-first **iOS PWA** deployed for **€0/month** (Vercel Free Tier + Supabase Free Tier + Gemini API Free Tier + native iOS Web Push).
- **Chat Logging & Reminders:** **In-app AI chat assistant** writing to the same live Supabase database + **iOS Web Push notifications** for Thursday morning salary checks and Monday >14-day overdue debt checks.
- **Currency:** Defaults to **Euro (`€`)**; `£` and `$` selectable as display currency symbol only (no FX conversion).
- **Petrol Split Rule (OVERRIDDEN FROM ORIGINAL PDF):** Melvin explicitly confirmed overriding the PDF's monthly-pool deduction. Each petrol split **selects a specific Petrol expense** (auto-defaulting to the most recent petrol entry) so cross-month splits (e.g., 30 Nov fill-up split on 2 Dec) deduct accurately from that chosen fill-up and its month, without charging AIB or Revolut again.
- **"Someone Paid for Me" Repaid Overflow (CONFIRMED DEFAULT):** If a "Someone paid for me" entry overflows into *You owe* and Melvin repays that overflow, editing the expense is locked until the repayment is marked unpaid; deleting the expense refunds the repayment to the account paid from, removes the *You owe* entry, and restores all FIFO-cleared *Owed to you* debts.
- **Visual Theme:** Default Revolut-inspired modern fintech look with Light + Dark mode toggle (following iOS system default).
- **App Name:** **Expensy** (`public/manifest.json`, Next.js metadata, login screen, home shell).
- **Supabase Environment Variables:** Strictly use these exact names everywhere (do not use `ANON_KEY` or `SERVICE_ROLE_KEY`):
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (browser/SSR Supabase clients)
  - `SUPABASE_SECRET_KEY` (server-only admin client)
  - `ALLOWED_USER_EMAIL` (single-user login/middleware/callback lock)

---

## Key Architectural Invariants to Remember
- Never store or compute money with floating-point numbers (`BIGINT` cents only).
- Never mutate cached account balances from the client; derive balances from `accounts.manual_offset_cents + SUM(account_ledger_entries.delta_cents)`.
- Never seed fake balances, fake transactions, or sample friends—only the 14 default categories (€830 initial plan total).
- Never include Hidden Savings in account totals, plan, summary, or charts.

---

## Session Progress Log
*(Antigravity agent: append date, completed phase/tasks, verified checks, and any discovered gotchas here at the end of every session.)*

### Pre-Build Initialization
- Generated complete Antigravity documentation suite (`AGENTS.md`, `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/TASKS.md`, `docs/MEMORY.md`) strictly matching all 15 sections of `expense-tracker-feature-specification.pdf` plus confirmed client overrides.
- Next step: Begin **Phase 1** in `docs/TASKS.md`.

### 2026-12-19 — Phase 1 Completed (`Expensy`)
- **Scaffold & Config:** Initialized Next.js 15.5.31 (App Router), React 19, TypeScript 5 (`strict: true`, `noUncheckedIndexedAccess: true`), Tailwind CSS v4, Zod, Lucide React, `@supabase/ssr`, `@supabase/supabase-js`, and Vitest. Added `.gitignore` keeping `.env.local` untracked.
- **iOS PWA Shell & Theme:** Created `public/manifest.json` (named `Expensy`), generated PNG icons (`public/icons/icon-192.png`, `icon-512.png`, `apple-touch-icon.png`), Light/Dark CSS tokens & safe-area utilities in `src/app/globals.css`, `src/components/theme/ThemeProvider.tsx`, `src/app/layout.tsx`, and authenticated Phase 1 shell `src/app/page.tsx`.
- **Supabase & Single-User Auth:** Implemented `src/lib/supabase/{env,client,server,admin,middleware}.ts` + `src/middleware.ts`, `src/app/login/{page,LoginForm,actions}.ts` (email + password locked to `ALLOWED_USER_EMAIL`), and `src/app/auth/callback/route.ts`. Strictly uses `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `ALLOWED_USER_EMAIL` (zero `ANON_KEY` / `SERVICE_ROLE_KEY` references).
- **Schema, RLS & Bootstrap RPC:** Wrote `supabase/migrations/0001_schema_and_rls.sql` (16 tables with `BIGINT` cent columns, CHECK constraints, FIFO & expression-unique indexes, RLS on every table) and idempotent `rpc_bootstrap_user()` seeding `user_settings`, uninitialized `aib`/`revolut`, and the exact 14 default categories totaling `83000` cents (€830.00) with `first_log_plan_prompt_pending = true` only on `AIB loan` and `Car insurance`. Zero invented personal data.
- **Core Utilities & Tests:** Built `src/lib/money.ts` (exact BIGINT/integer cent parsing, `€`/`£`/`$` formatting, equal-split, personal+common, custom-split helpers) and `src/lib/dates.ts` (`Europe/Dublin` DST-aware helpers, Thursday/Monday checks, `Same days` range clamping, 6-month trend keys) with `tests/unit/money.test.ts` and `tests/unit/dates.test.ts`.
- **Verified:** `npx tsc --noEmit` (pass), `npm run lint` (pass), `npm run test` (2 files, 28/28 tests pass), `npm run build` (pass).
- **Caveat / Next Step:** Push `supabase/migrations/0001_schema_and_rls.sql` to Supabase and confirm your user exists in Supabase Auth matching `ALLOWED_USER_EMAIL`. Next: **Phase 2** (`0002_financial_rpcs.sql` + integrity tests).
