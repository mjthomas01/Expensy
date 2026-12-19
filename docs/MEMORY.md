# Project Memory & Session Log (`MEMORY.md`)

## Locked-In Client Decisions (Pre-Build)
- **User & Timezone:** Melvin, single personal user, `Europe/Dublin`.
- **Platform & Hosting:** Mobile-first **iOS PWA** deployed for **€0/month** (Vercel Free Tier + Supabase Free Tier + Gemini API Free Tier + native iOS Web Push).
- **Chat Logging & Reminders:** **In-app AI chat assistant** writing to the same live Supabase database + **iOS Web Push notifications** for Thursday morning salary checks and Monday >14-day overdue debt checks.
- **Currency:** Defaults to **Euro (`€`)**; `£` and `$` selectable as display currency symbol only (no FX conversion).
- **Petrol Split Rule (OVERRIDDEN FROM ORIGINAL PDF):** Melvin explicitly confirmed overriding the PDF's monthly-pool deduction. Each petrol split **selects a specific Petrol expense** (auto-defaulting to the most recent petrol entry) so cross-month splits (e.g., 30 Nov fill-up split on 2 Dec) deduct accurately from that chosen fill-up and its month, without charging AIB or Revolut again.
- **"Someone Paid for Me" Repaid Overflow (CONFIRMED DEFAULT):** If a "Someone paid for me" entry overflows into *You owe* and Melvin repays that overflow, editing the expense is locked until the repayment is marked unpaid; deleting the expense refunds the repayment to the account paid from, removes the *You owe* entry, and restores all FIFO-cleared *Owed to you* debts.
- **Visual Theme:** Default Revolut-inspired modern fintech look with Light + Dark mode toggle (following iOS system default).
- **Savings Deposit / Withdrawal Account Link (CONFIRMED CLARIFICATION):** **Opening** savings entries stay strictly unlinked (touch no account). **Deposits** and **Withdrawals** **must** select **AIB** or **Revolut** in the UI form and Zod validation (showing live current and projected `After:` balances, just like expenses). The underlying DB RPC remains unchanged; Phase 7 chat must enforce the same required-account rule.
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

### 2026-12-19 — Phase 2 Completed (`0002_financial_rpcs.sql` & Integrity Tests)
- **Transactional RPCs:** Created `supabase/migrations/0002_financial_rpcs.sql` implementing all 16 `SECURITY INVOKER` PL/pgSQL RPCs (`rpc_set_account_balance`, `rpc_upsert_expense`, `rpc_delete_expense`, `rpc_upsert_petrol_split`, `rpc_delete_petrol_split`, `rpc_record_debt_repayment`, `rpc_mark_all_paid_for_person`, `rpc_undo_debt_repayment`, `rpc_upsert_manual_debt`, `rpc_delete_manual_debt`, `rpc_upsert_salary`, `rpc_delete_salary`, `rpc_upsert_transfer`, `rpc_delete_transfer`, `rpc_upsert_savings_entry`, `rpc_delete_savings_entry`). All `SUM(...)` aggregates are cast to `::BIGINT` and protected by `FOR UPDATE` row locks.
- **Confirmed Lock & Override Rules:** Enforced `REPAID_SHARE_LOCKED` on edit (including editing a parent Petrol expense whose attached petrol split share is repaid), `OFFSET_DEBT_LOCKED` on edit/delete of any debt item referenced by a `paid_for_me` `debt_offset`, zero account ledger impact on petrol splits, FIFO debt clearance + `you_owe` overflow on `paid_for_me`, and full repayment/offset reversal on delete (including deleting a parent Petrol expense with settled shares). Standardized errors carry both message prefix and PostgreSQL `HINT`.
- **TypeScript & Test Harness:** Added typed RPC interfaces in `src/types/database.ts`, installed `@electric-sql/pglite` (devDependency, recorded in `docs/ARCHITECTURE.md`), and created `tests/integration/financial-integrity.test.ts` executing verbatim `0001_schema_and_rls.sql` + `0002_financial_rpcs.sql` against real PostgreSQL with RLS enabled under role `authenticated`.
- **Verified:** `npx tsc --noEmit` (pass), `npm run lint` (pass), `npm run test` (3 files, 39/39 tests pass: 28 unit + 11 real PostgreSQL integration).
- **Caveat / Next Step:** Push `supabase/migrations/0001_schema_and_rls.sql` and `0002_financial_rpcs.sql` to Supabase when ready. Next: **Phase 3** (Accounts, Monthly Plan & Core Expense Logging UI).

### 2026-12-19 — Phase 3 Completed (Accounts, Monthly Plan & Core Expense Logging UI)
- **Helpers, Validation & Queries:** Added exact `BigInt`/integer-cent plan helpers in `src/lib/plan.ts`, `centsToInputString` in `src/lib/money.ts`, UTC display formatters (`formatMonthLabel`, `formatDisplayDate`) in `src/lib/dates.ts`, Zod schemas in `src/lib/validators.ts`, RPC error mapper in `src/lib/supabase/errors.ts`, and paginated ledger server loader `src/lib/queries/home.ts` (avoiding PostgREST's 1000-row cap when deriving account balances).
- **App Shell & Stubs:** Built `MonthNavigator` (past/current `Europe/Dublin` months via `?month=YYYY-MM`, Settings gear link), `BottomNav` (4 tabs: Home/Owed/Summary/Chat), `FloatingAddButton` (hides completely whenever any form/modal is open), and clean placeholder routes for `/owed` (Phase 4), `/summary` (Phase 6), `/chat` (Phase 7), and `/settings` (account info, Sign out, `/?editPlan=1` link).
- **Accounts, Plan & Expense UI:** Built `YourAccountsCard` (Combined total hidden until both AIB & Revolut are initialized), `BalanceEditModal` (`rpc_set_account_balance`, `+/−` toggle alongside `inputMode="decimal"` for iOS overdrawn entry), `AgainstYourPlan` (per-category spent/remaining/%/over-plan warning, overall total spent/remaining, daily average, spending pace), `EditPlanSheet` (live integer-cent plan total recalculation), `AddCategoryModal` (name + planned amount together), `FirstLogPlanPrompt` (`AIB loan` / `Car insurance`, permanently clears `first_log_plan_prompt_pending` on either choice), `ExpenseFormSheet` (`rpc_upsert_expense` / `rpc_delete_expense`, auto-focused `32px` amount, live `After:` projected balance tiles handling edit/account swap, inline delete confirm, lock warning banner), and `ExpenseList` (scrollable category filter pills, edit/delete actions). All monetary strings use `formatCents(..., currencyCode)` driven by `user_settings.currency_code`.
- **Verified:** `npx tsc --noEmit` (pass), `npm run lint` (pass), `npm run test` (4 files, 50/50 tests pass: 39 unit + 11 real PostgreSQL integration), `npm run build` (pass).
- **Caveat / Next Step:** Next: **Phase 4** (Splits, Petrol Splits, "Someone Paid for Me", *Owed to you* & *You owe*).

### 2026-12-19 — Phase 4 Completed (Splits, Petrol Splits, "Someone Paid for Me", Owed to You & You Owe)
- **Helpers, Validation & Queries:** Added exact integer-cent debt helpers in `src/lib/debts.ts`, case-insensitive person resolver/creator in `src/lib/supabase/people.ts`, shared paginated `BigInt` account balance loader `src/lib/queries/accounts.ts`, Phase 4 validators in `src/lib/validators.ts`, extended `src/lib/queries/home.ts` (people, all standard Petrol fill-ups across months for cross-month splits, attached petrol splits & lock metadata), and added `src/lib/queries/owed.ts`.
- **Splits, Petrol Splits & Paid-for-Me:** Built reusable `PersonDropdown` (inline `+ Add a new name...`, `Use an existing name`, sibling row exclusion), `SplitHelper` (`Custom`, deterministic `Equal split`, `Personal + common`), extended `ExpenseFormSheet` (`Standard` | `Split` | `Paid for me`, lock warning banners linking directly to `/owed?tab=...&person=<id>`, FIFO cleared/overflow confirmation), built `PetrolSplitSheet` (selects a specific standard Petrol fill-up defaulting to most recent, zero account impact, full edit/delete reversal), and updated `ExpenseList` to display `Paid • Your share` clearly plus inline **Edit** / **Delete** controls on attached petrol splits right under their parent fill-up.
- **Owed Page (`/owed`):** Replaced placeholder with `OwedWorkspace`, `NetPositionBadge`, `RepayModal` (no default account pre-selected; explicitly requires choosing **AIB** or **Revolut**, labeled `"Paid into"` for *Owed to you* and `"Paid from"` for *You owe*, for both single-item and mark-all settlements), and `ManualDebtModal` (add/edit/delete with zero balance change until repaid and lock banners). Added per-person `"[Name] paid for me"` shortcut and repayment **`Undo`** button.
- **Verified:** `npx tsc --noEmit` (pass), `npm run lint` (pass), `npm run test` (5 files, 56/56 tests pass: 45 unit + 11 real PostgreSQL integration), `npm run build` (pass).
- **Caveat / Next Step:** Next: **Phase 5** (Salary, Transfers & Hidden Savings).

### 2026-12-19 — Phase 5 Completed (Salary, Transfers & Hidden Savings)
- **Helpers, Validation & Queries:** Added exact integer-cent balance-preview and summary helpers in `src/lib/salary.ts`, BigInt savings & goal progress helper in `src/lib/savings.ts`, Zod schemas in `src/lib/validators.ts` (`salaryEntrySchema`, `accountTransferSchema`, `savingsEntrySchema`, `savingsGoalSchema`), and extended `src/lib/queries/home.ts` with `salaryEntries`, `transfers`, global `dueThursdayDate` / `hasLoggedDueThursdaySalary` (cross-month safe via `getMostRecentThursdayOnOrBefore(todayDublin)`), and strictly isolated `savings` (`goal` + all `entries`).
- **Salary & Moving Money UI:** Built `ThursdayPromptBanner` (current month view, auto-dismisses once that Thursday's salary is logged, never prompts the Revolut move as required), `SalaryModal` (`rpc_upsert_salary` / `rpc_delete_salary`, defaults to Thursday, optional un-prefilled Revolut move with live AIB/Revolut `After:` previews), `TransferModal` (`rpc_upsert_transfer` / `rpc_delete_transfer`, defaults AIB → Revolut with one-tap reverse, strictly manual), and `SalaryAndTransfersSection`.
- **Hidden Savings UI:** Built `HiddenSavingsSection` (very bottom of Home, collapsed by default behind `"Show savings"` / `"Hide savings"`), `SavingsGoalCard` & `SavingsGoalModal` (update-by-id or insert since `savings_goals` has no unique constraint on `user_id`), and `SavingsEntryModal` (`rpc_upsert_savings_entry` / `rpc_delete_savings_entry`, `Opening` strictly unlinked, `Deposit`/`Withdrawal` require **AIB** or **Revolut** with live `After:` previews per confirmed client clarification). Updated `docs/PRD.md` Section 10 to match. Wired all 4 modals into `HomeWorkspace` and `anyModalBlockingFab`.
- **Tests:** Added `tests/unit/salary.test.ts` (8 tests) and `tests/unit/savings.test.ts` (4 tests); extended `tests/integration/financial-integrity.test.ts` to verify linked savings edit reversals (amount change, account swap `aib → revolut`, `deposit → withdrawal`, and unlinking back to `null`).
- **Verified:** `npx tsc --noEmit` (pass), `npm run lint` (pass), `npm run test` (7 files, 68/68 tests pass: 57 unit + 11 real PostgreSQL integration), `npm run build` (pass).
- **Caveat / Next Step:** Next: **Phase 6** (Monthly Summary & Interactive Charts — in-app only).
