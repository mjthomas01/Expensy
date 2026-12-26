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

### 2026-12-19 — Phase 6 Completed (Monthly Summary & Interactive Charts — In-App Only)
- **Package & Pure Summary Math:** Installed `recharts` (per `docs/ARCHITECTURE.md`). Added exact integer/`BigInt` helpers in `src/lib/summary.ts`: `resolveComparisonWindow` (`Same days` vs. `Full month` with shorter-month clamping, auto-full-month for past months), `calculateCategoryTotalsInRange` (`user_share_cents` only), `calculateSummaryDelta`, `calculateBiggestCategories`, `calculateMostChangedCategories`, `calculatePreviousMonthComparisonData`, `calculateSixMonthTrend`, `calculateMonthlySalarySummary` (gross `amount_cents` only), `buildFilteredHomeHref`, `formatAxisCurrency`, and light/dark colorblind-friendly category palettes.
- **Server Query Isolation:** Added `src/lib/queries/summary.ts` loading `user_settings`, `categories`, paginated 6-month `expenses` (selecting `user_share_cents` only, never `total_amount_cents`), monthly `salary_entries`, and live owed balances via `src/lib/debts.ts`. **Never** queries `savings_goals` or `savings_entries`.
- **Summary UI & Home Query Sync:** Replaced `/summary` placeholder with `SummaryWorkspace`, `MonthlySummaryCards` (own spending vs. plan, vs. previous month synced to toggle, salary logged, live *Owed to you* / *You owe*, biggest categories, and changed-most categories synced to toggle), `CategoryPieChart` (donut with centered total, tap tooltip, wrapping `>=44px` legend; tapping any slice or legend row navigates to filtered Home), `PrevMonthBarChart` (horizontal grouped bars preventing label collision at `375px`, dynamic height, respects `Same days` / `Full month` toggle defaulting to `Same days` when current month is in progress), and `SixMonthTrendChart` (area chart with highlighted viewed month dot & dashed plan reference line). Updated `src/app/page.tsx`, `src/components/home/HomeWorkspace.tsx`, and `src/components/expenses/ExpenseList.tsx` (`id="expenses"`) so `?month=` and `?category=` activate the expense filter immediately on arrival.
- **Tests:** Added `tests/unit/summary.test.ts` (13 unit tests covering own share only, savings/friends'-share exclusion, `Same days` clamping & `Full month` math, deltas/zero baselines, biggest/most-changed ranking, 6-month zero-filled series, gross salary sum, and URL/axis helpers).
- **Verified:** `npx tsc --noEmit` (pass), `npm run lint` (pass), `npm run test` (8 files, 81/81 tests pass: 70 unit + 11 real PostgreSQL integration), `npm run build` (pass; `/summary` code-split at 155 kB / 265 kB First Load JS).
- **Caveat / Next Step:** Next: **Phase 7** (In-App AI Chat Assistant, iOS Web Push Reminders & Settings).

### 2026-12-19 — Phase 7 Completed (In-App AI Chat, iOS Web Push Reminders & Settings)
- **Packages & Env Discipline:** Installed `@google/genai`, `web-push`, and `@types/web-push`. Strictly uses `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ALLOWED_USER_EMAIL`, `GEMINI_API_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `CRON_SECRET` (zero `ANON_KEY` / `SERVICE_ROLE_KEY` references; VAPID subject derived as `mailto:${ALLOWED_USER_EMAIL}`).
- **Middleware & Deep-Links:** Updated `src/lib/supabase/middleware.ts` so `/api/cron/reminders` authenticates exclusively via `Bearer ${CRON_SECRET}` and other `/api/*` routes return `401`/`403` JSON when unauthenticated. Added deep-link query handling in `src/app/page.tsx` and `src/components/home/HomeWorkspace.tsx` for `?editExpense=`, `?editPetrolSplit=`, `?editSalary=`, `?editTransfer=`, and `?salaryPrompt=1`.
- **In-App AI Chat (`/api/chat`, `/api/chat/undo`, `/chat`):** Added `src/lib/chat/tools.ts` with Gemini 2.5 Flash function declarations (`log_standard_or_split_expense`, `log_petrol_split`, `log_someone_paid_for_me`, `log_salary_or_transfer`), exact decimal-string Zod validation parsed via `parseAmountToCents()` (no float math), and deterministic `isMonthlySummaryRequest()` refusal redirecting to `/summary`. `/api/chat` sends live `Europe/Dublin` context (categories, people, recent Petrol fill-ups with remaining splittable capacity, AIB/Revolut balances), executes exact Supabase RPCs, and returns `LoggedExpenseReceiptCard` with updated balances, **Edit** deep-link, and **Undo** (`/api/chat/undo`).
- **iOS Web Push & Scheduled Reminders:** Added `public/sw.js` (`push` + `notificationclick` with zero financial API caching), `src/lib/reminders.ts` (pure `Europe/Dublin` scheduler, Thursday unlogged-only salary notification without prompting Revolut move, Monday strictly `>14`-day unpaid `owed_to_you` notification formatted in user's currency), `src/lib/push.ts` (using namespace import `import * as webpush from "web-push"` to avoid webpack default-export warnings + auto-pruning `404`/`410` subscriptions), `/api/push/subscribe` (`POST`/`DELETE`), `/api/push/test` (`POST`), `/api/cron/reminders` (`GET`/`POST`, constant-time `CRON_SECRET` check, `?dryRun=1`, atomic pre-send `reminder_logs` claim with rollback on zero deliveries), and `vercel.json` (`30 8 * * *` daily UTC).
- **Settings (`/settings`):** Built `SettingsClient` with persisted currency (`EUR €` / `GBP £` / `USD $`), persisted appearance (`System` / `Light` / `Dark` synced to `ThemeProvider`), **Edit monthly plan** link, **iOS Push Notifications** card (iOS 16.4+ Home Screen check & steps, Enable/Disable toggle, **Send test notification** button), and Sign out.
- **Tests:** Added `tests/unit/reminders.test.ts` (9 tests) and `tests/unit/chat.test.ts` (12 tests).
- **Verified:** `npx tsc --noEmit` (pass), `npm run lint` (pass), `npm run test` (10 files, 102/102 tests pass: 91 unit + 11 real PostgreSQL integration), `npm run build` (pass, zero warnings/errors; `/chat` 7.12 kB, `/settings` 6.6 kB).
- **Caveat / Next Step:** Configure `GEMINI_API_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `CRON_SECRET` in `.env.local` / Vercel before live end-to-end chat and push delivery testing. Next: **Phase 8** (Final QA, iOS Polish & Free Deployment Verification).

### 2026-12-19 — Phase 8 Completed (Final QA, iOS Polish & Free Deployment Checklist)
- **PRD Sections 1–15 & Out-of-Scope Audit:**
  - Verified exact 14 default categories totaling `83000` cents (€830.00) in `supabase/migrations/0001_schema_and_rls.sql`, with `first_log_plan_prompt_pending = true` only on `AIB loan` and `Car insurance` and zero invented personal data.
  - Verified combined account total stays hidden until both AIB & Revolut are initialized (`YourAccountsCard.tsx`), floating **`+ Add expense`** button hides across all 10 modal/sheet states (`HomeWorkspace.tsx`), `ExpenseFormSheet` focuses Amount & switches title to `Edit expense`, confirmed Petrol Split override links to a specific Petrol fill-up with zero account charge, FIFO `paid_for_me` + repaid-overflow locks & reversals, `Owed` per-person `[Name] paid for me` + explicit AIB/Revolut repayment choice + Undo, hidden `Savings` collapsed by default & strictly excluded from `src/lib/queries/summary.ts` (which selects `user_share_cents` only and never queries savings tables), all 3 charts with tap-to-filter & `Same days` / `Full month` toggle, Chat hard refusal for monthly summaries, and Thursday/Monday reminder rules.
  - Verified **zero** Out-of-Scope features exist (no payday checklist, receipt-photo scanning, CSV/Excel export, Open Banking, monthly summary in chat/push, or contacting friends).
  - Verified **zero** `ANON_KEY` / `SERVICE_ROLE_KEY` references in code/docs (only explicit prohibition notes here), **zero** `: any` / `as any` / `@ts-ignore` / empty `catch {}` in `src/`, and **zero** leftover `Phase N` UI copy.
  - Verified all 8 required env var keys are present in `.env.local`.
- **iOS PWA Polish Audit:**
  - Verified `public/manifest.json` (`standalone`, portrait, `Expensy`) and valid PNG headers/dimensions: `apple-touch-icon.png` (`180x180`, 1673 B), `icon-192.png` (`192x192`, 1740 B), `icon-512.png` (`512x512`, 5171 B).
  - Verified `src/middleware.ts` excludes `manifest.json`, `sw.js`, and `icons/*`; `public/sw.js` handles `push` & `notificationclick` with `event.waitUntil` and zero financial API caching.
  - Verified all 36 `<input>` / `<select>` / `<textarea>` controls render at `>=16px` (both explicit `text-[16px]` classes and global `globals.css` `input, select, textarea { font-size: 16px; }`), preventing iOS Safari auto-zoom.
  - Verified `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` across headers, `BottomNav`, `FloatingAddButton`, chat composer (`bottom-[calc(64px+env(safe-area-inset-bottom))]`), and all sheets/modals.
  - Verified `vercel.json` schedule `"30 8 * * *"` (once daily UTC = valid on **Vercel Hobby Free Tier**).
- **Fixes Applied During Audit:**
  1. **`HomeWorkspace.tsx`:** Added one-shot `useRef` guard (`handledDeepLinkKeyRef`) so saving an entry opened via a Chat receipt / push notification deep-link (`?editExpense=`, `?editPetrolSplit=`, `?editSalary=`, `?editTransfer=`, `?salaryPrompt=1`, `?editPlan=1`) no longer re-opens the modal on `router.refresh()`.
  2. **`SettingsClient.tsx`:** Registered `/sw.js` with `{ scope: "/", updateViaCache: "none" }` so iOS Safari picks up updated service workers promptly across deploys.
  3. Removed unused dead file `src/components/layout/PlaceholderTabPage.tsx`.
- **Regression Suite Verified:** `npx tsc --noEmit` (pass, 0 errors), `npm run lint` (pass, 0 errors/warnings), `npm run test` (**10 files, 102/102 tests pass**: 91 unit + 11 real PostgreSQL integration), `npm run build` (pass, 0 errors/warnings; `/`, `/owed`, `/summary`, `/chat`, `/settings`, `/login`, and all 5 API routes compiled cleanly).

#### Free Deployment Checklist (€0/Month)
1. **Supabase Setup (Free Tier):**
   - Push schema & atomic RPC migrations:
     - `supabase/migrations/0001_schema_and_rls.sql`
     - `supabase/migrations/0002_financial_rpcs.sql`
     (via `npx supabase db push` when linked, or run in order inside Supabase SQL Editor).
   - Confirm your single user exists in **Supabase Authentication → Users** matching `ALLOWED_USER_EMAIL`.
   - Disable public open signups if desired (app middleware/login also strictly locks access to `ALLOWED_USER_EMAIL`).
   - Under **Authentication → URL Configuration**:
     - **Site URL:** `https://<your-vercel-domain>.vercel.app`
     - **Redirect URLs:** add `https://<your-vercel-domain>.vercel.app/auth/callback` (and `http://localhost:3000/auth/callback` for local testing).
2. **Generate Keys (once, if not already set):**
   - VAPID keys: `npx web-push generate-vapid-keys`
   - Cron secret: random 32+ byte hex/base64 string (e.g., `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`).
   - Gemini API key: free tier key from Google AI Studio.
3. **Vercel Environment Variables (Production + Preview):**
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
   - `ALLOWED_USER_EMAIL`
   - `GEMINI_API_KEY`
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `CRON_SECRET`
   *(Never use legacy `ANON_KEY` or `SERVICE_ROLE_KEY`. VAPID subject is automatically derived as `mailto:${ALLOWED_USER_EMAIL}`.)*
4. **Vercel Cron Verification (Hobby Free Tier):**
   - `vercel.json` schedules `/api/cron/reminders` daily at `30 8 * * *` (08:30 UTC — 08:30 GMT / 09:30 IST in `Europe/Dublin`).
   - Verify dry-run with `Authorization: Bearer <CRON_SECRET>` against `https://<your-vercel-domain>.vercel.app/api/cron/reminders?dryRun=1`.
5. **iPhone Live Verification (iOS 16.4+):**
   - Open `https://<your-vercel-domain>.vercel.app` in **Safari** → tap **Share** → **Add to Home Screen**.
   - Launch **Expensy** from the Home Screen icon (standalone full-screen mode) and sign in.
   - Open **Settings → iOS Push Notifications → Enable push notifications**, then tap **Send test notification** to verify lock-screen delivery.
   - Smoke-test: set AIB & Revolut balances (confirm Combined total appears only after both are set), tap `+ Add expense` (confirm Amount focuses without Safari zoom and FAB hides), and test a natural-language entry in **Chat** plus a monthly summary request (confirm polite redirect to **Summary**).

### 2026-12-26 — UI/UX & Navigation Polish Pass (Zero Logic Changes)
- **Guardrails Preserved:** Zero modifications to SQL migrations, PostgreSQL RPCs, financial calculations, API contracts, `src/lib/summary.ts` (keeping `getCategoryColor(0, true) === "#60A5FA"` intact), or tests. Zero new packages installed (reused `lucide-react`).
- **Neo-Fintech Theme & Tokens (`docs/DESIGN.md`, `src/app/globals.css`, `public/manifest.json`, `src/app/layout.tsx`, `ThemeProvider.tsx`):** Implemented Dark Mode flagship (`#0D0D0D` canvas, `#201F1F` cards, `#2A2929` nested pills/inputs, `rgba(255,255,255,0.08)` hairlines) and Light Mode (`#F4F5F0` canvas, `#FFFFFF` cards, `#ECEEE8` pills/inputs, `rgba(32,31,31,0.08)` hairlines) with Electric Lime `#CEF62E` always paired with `#201F1F` ink (`--accent-ink`), safe `--accent-text` (`#CEF62E` dark / `#201F1F` light), Mint (`#30E48D` / `#0E9F6E`), Sky Blue (`#61A4F4` / `#2563EB`), and restrained Danger (`#FF5C5C` / `#DC2626`). Added Tailwind v4 `@custom-variant dark (&:where(.dark, .dark *));` so manual Light/Dark toggling applies reliably to all `dark:` classes. Updated `manifest.json` (`#0D0D0D`) and viewport/meta `themeColor` (`#F4F5F0` / `#0D0D0D`).
- **Typography (`src/app/layout.tsx`, `globals.css`):** Loaded **Plus Jakarta Sans** (`--font-display`, weights `600`/`700`/`800`, `-0.03em` tracking) and **Inter** (`--font-sans`, weights `400`/`500`/`600`) via `next/font/google`, preserving `tabular-nums` and `>=16px` form controls.
- **Category Icons (`src/components/ui/CategoryIcon.tsx`):** Mapped all 14 seeded category slugs (`0001_schema_and_rls.sql`) plus `Tag` fallback for custom categories. Rendered consistently in `AgainstYourPlan`, `ExpenseList` rows & filter pills, `EditPlanSheet`, `MonthlySummaryCards` (*Biggest categories* & *Changed most*), and `CategoryPieChart` legend.
- **Against Your Plan Cleanup (`AgainstYourPlan.tsx`, `HomeWorkspace.tsx`):** Displayed only categories with at least one expense entry logged in the viewed month (`categoryIdsWithEntries`), with compact empty state `"No category spending logged yet this month"`, leaving all overall monthly plan totals, pace, and `EditPlanSheet` unchanged.
- **Instant Navigation & Loading Skeletons:** Added `loading.tsx` skeletons for `/`, `/owed`, `/summary`, `/chat`, and `/settings`. Upgraded `BottomNav.tsx` with optimistic active-tab state on tap, `prefetch={true}`, frosted-glass `backdrop-blur-xl`, `#CEF62E` active dark accent / `#201F1F` light pill with `#CEF62E` icon, and safe-area padding. Verified independent queries use `Promise.all` across all server loaders and parallelized `supabase.auth.getUser()` + `searchParams` in `/`, `/owed`, and `/summary` page components.
- **iOS PWA Visual Polish:** Styled `YourAccountsCard` as `#201F1F` charcoal hero card with `#FFFFFF` text and `#CEF62E`/`#61A4F4` accents in both modes; updated `FloatingAddButton` (`#CEF62E` / `#201F1F`, `active:scale-[0.97]`); added drag handle pills, backdrop fade, smooth slide-up motion, and `#CEF62E`/`#201F1F` sticky primary CTAs across all 12 sheets/modals; aligned Recharts series/gridlines/tooltips, `ChatWorkspace` bubbles (`#CEF62E`/`#201F1F` user, elevated assistant with Sky Blue accents), `LoggedExpenseReceiptCard`, `LoginForm`, and `SettingsClient`.
- **Verified:** Zero leftover white-on-lime / lime-on-white or legacy hex tokens; `npx tsc --noEmit` (pass), `npm run lint` (pass), `npm run test` (**10/10 files, 102/102 tests pass** untouched), `npm run build` (pass, zero warnings/errors; run outside sandbox so `next/font/google` could download fonts).
