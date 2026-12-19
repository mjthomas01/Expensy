# Phased Implementation Plan (`TASKS.md`)

Work strictly **one phase at a time** in order. Complete every acceptance criterion and run `npx tsc --noEmit`, `npm run lint`, and `npm run test` before advancing.

---

## Phase 1: Project Scaffold, PWA Shell, Auth & Database Schema
- [x] Initialize Next.js (App Router, TypeScript strict, Tailwind CSS) project matching `docs/ARCHITECTURE.md` directory structure.
- [x] Configure iOS PWA metadata: `public/manifest.json`, Apple touch icons, `apple-mobile-web-app-capable`, safe-area CSS utilities, and Light/Dark theme provider.
- [x] Configure Supabase client/server helpers and single-user private authentication (`/login` locked to `ALLOWED_USER_EMAIL`).
- [x] Write `supabase/migrations/0001_schema_and_rls.sql` creating all tables, constraints, indexes, and strict RLS policies.
- [x] Write `rpc_bootstrap_user()` seeding `user_settings`, empty `aib`/`revolut` accounts (`is_initialized = false`), and the exact 14 default categories totaling **€830** (with `first_log_plan_prompt_pending = true` only on `AIB loan` and `Car insurance`).
- [x] Build `src/lib/money.ts` (exact cent parsing, currency formatting for `€`/`£`/`$`, equal-split and personal+common calculators) and `src/lib/dates.ts` (`Europe/Dublin` helpers) with full unit tests in `tests/unit/`.
- **Acceptance Criteria:** App builds cleanly, authenticates Melvin only, seeds the exact 14 categories (€830 total) with zero invented personal data, and unit tests for cent arithmetic and split helpers pass 100%.

---

## Phase 2: Atomic Financial RPCs & Integrity Test Suite
- [x] Write `supabase/migrations/0002_financial_rpcs.sql` implementing all transactional RPCs:
  - `rpc_set_account_balance` (supports negative/overdrawn balances)
  - `rpc_upsert_expense` & `rpc_delete_expense` (standard, split, and `paid_for_me` FIFO clearance + `you_owe` overflow)
  - `rpc_upsert_petrol_split` & `rpc_delete_petrol_split` (linked to chosen petrol expense, zero account ledger impact)
  - `rpc_record_debt_repayment`, `rpc_mark_all_paid_for_person`, `rpc_undo_debt_repayment`
  - `rpc_upsert_manual_debt`, `rpc_delete_manual_debt`
  - `rpc_upsert_salary`, `rpc_delete_salary`, `rpc_upsert_transfer`, `rpc_delete_transfer`
  - `rpc_upsert_savings_entry`, `rpc_delete_savings_entry`
- [x] Enforce `REPAID_SHARE_LOCKED` on edit and full repayment/debt reversal on delete across regular splits, petrol splits, manual debts, and `paid_for_me` overflows.
- [x] Write automated integrity tests (`tests/integration/financial-integrity.test.ts`) verifying:
  - Split expense (user share vs. full account deduction)
  - Petrol buy (€35) + later cross-month petrol split (John €2, Ayush €4 -> €29 share, no double account charge, edit/delete reversal)
  - Someone paid for me (Ayush owes €10, pays €15 groceries -> Groceries +€15, €10 cleared FIFO, €5 in You owe; lock when repaid; full restoration on delete)
  - Repaid share lock on edit + repayment reversal on delete
  - Salary + optional Revolut move + edit/delete reversal
  - Savings opening/linked deposit/withdrawal isolation & reversal
- **Acceptance Criteria:** Every financial invariant and worked example passes automated tests to the exact cent.

---

## Phase 3: Accounts, Monthly Plan & Core Expense Logging UI
- [x] Build App Shell: Sticky Month Navigator (past/current months), 4-tab iOS bottom navigation, and floating **`+ Add expense`** button (bottom-right, auto-focuses amount input, **hides while form is on screen**, becomes **`Edit expense`** during edit).
- [x] Build **"Your accounts"** card (AIB & Revolut columns, manual entry/correction including negative balances, combined total shown **only once both balances are set**).
- [x] Build **"A typical month"** / **"Edit plan"** sheet (live total recalculation) + **"Add category"** modal (name + monthly planned amount together, propagated everywhere).
- [x] Build **"Against your plan"** view (per-category spent, remaining, % of plan, over-plan warning; overall total spent, total remaining, daily average, spending pace).
- [x] Build **Expense Form** (`ExpenseFormSheet`) for standard expenses: amount (auto-focused), category, date, "Paid from" AIB/Revolut tiles showing current & post-expense balance, optional note, edit & delete.
- [x] Build **First-log plan prompt** for `AIB loan` and `Car insurance` (shows new plan total if adopted vs. "Keep it at €0"; either choice stops prompt permanently for that category).
- [x] Build **Expense List** with category filter pills and edit/delete actions.
- **Acceptance Criteria:** Melvin can set balances, edit plan, add a custom category, log/edit/delete expenses in a few taps, see live balance previews and plan pace, and trigger/dismiss the one-time AIB loan & Car insurance plan prompts.

---

## Phase 4: Splits, Petrol Splits, "Someone Paid for Me", Owed to You & You Owe
- [x] Build reusable **`PersonDropdown`** component (existing names from splits/debts, `+ Add a new name...` inline text box, `Use an existing name` switch-back, automatic exclusion of names already picked in sibling rows).
- [x] Add **Split with others** mode inside Expense Form: full amount, own share, friends' shares, **Equal-split helper button**, and **Personal + common items helper**.
- [x] Build **Petrol Split sheet** (linked to a chosen Petrol expense defaulting to most recent fill-up, individual friend amounts, validation `<= petrol expense amount`, zero account movement, edit/delete reversal).
- [x] Add **"Someone paid for me"** mode inside Expense Form AND as per-person **`"[Name] paid for me"`** buttons inside *Owed to you*.
- [x] Build **Owed page** (`/owed`) with **Owed to you** and **You owe** views:
  - Totals, per-person summaries, individual items, manual entry add/edit/delete
  - Two-way **Net Position** badge/banner whenever balances exist both ways for a person
  - Mark paid (full or partial) and **Mark all paid per person** — always asking for **AIB or Revolut** before saving
  - **Undo repayment** button reversing account balance changes
  - Clear repaid-share lock messaging when attempting to edit locked entries
- **Acceptance Criteria:** All split modes, petrol split override, FIFO "Someone paid for me" flow, repayments, undo, net positions, and lock rules work end-to-end with exact balance accuracy.

---

## Phase 5: Salary, Transfers & Hidden Savings
- [x] Build **"Salary & moving money"** section:
  - Log Thursday salary (defaults to Thursday, goes into AIB, optional simultaneous Revolut move)
  - In-app prompt banner if that Thursday's salary is not logged yet
  - Standalone account transfer form (AIB ↔ Revolut, manual only, never assumed or automatic)
  - Full edit & delete with exact balance reversal
- [x] Build **Hidden Savings** section at the bottom of Home behind a **"Show savings"** toggle (collapsed by default):
  - Opening balance entry (touches no account)
  - Deposits & withdrawals requiring AIB/Revolut link in UI/validation (confirmed clarification)
  - Savings goal name + target amount + visual progress bar
  - Full edit & delete reversing any linked account balance changes
  - Verify savings never appears in account totals, spending, plan, summary, or charts.
- **Acceptance Criteria:** Salary prompt, optional Revolut move, standalone transfers, and completely isolated hidden savings all work and reverse cleanly on edit/delete.

---

## Phase 6: Monthly Summary & Interactive Charts (In-App Only)
- [ ] Build `/summary` page respecting the active Month Navigator, counting **only Melvin's own share** and excluding hidden savings:
  - Monthly summary metrics: own spending vs. plan, vs. previous month, biggest categories, categories that changed most, salary logged that month, total owed to Melvin, total Melvin owes.
  - **Category Pie Chart:** Tapping any category filters the expense list to that category.
  - **Previous-month comparison chart per category** with **`Same days` / `Full month` toggle** while the current month is in progress.
  - **Six-month trend chart** of monthly own spending.
- **Acceptance Criteria:** All charts render cleanly at 375px iPhone width in Light & Dark modes, tap-to-filter works, `Same days` / `Full month` math matches exact date windows, and savings/friends' shares are strictly excluded.

---

## Phase 7: In-App AI Chat Assistant & iOS Web Push Reminders
- [ ] Build `/api/chat` Route Handler (Gemini 2.5 Flash + structured tool calling executing the exact same Supabase RPCs) and `/chat` UI with natural-language logging (e.g., `"€60 petrol from AIB, split with..."`), inline receipt cards (Edit/Undo), and strict refusal to send monthly summaries in chat.
- [ ] Build Service Worker (`public/sw.js`), `/api/push/subscribe`, and Settings UI for iOS Home Screen installation guidance + Web Push permission toggle.
- [ ] Build `/api/cron/reminders` (`vercel.json` daily cron, `Europe/Dublin` timezone):
  - **Thursday morning:** Sends salary reminder ONLY if that Thursday's salary is unlogged; never prompts AIB→Revolut move as required.
  - **Monday morning:** Sends reminder ONLY if at least one *Owed to you* item is >14 days old, listing person, unpaid amount, and days overdue; never contacts friends.
- [ ] Add currency selector (`€` default, `£`, `$`) and Light/Dark/System toggle in `/settings`.
- **Acceptance Criteria:** Chat logs real expenses into the same DB with accurate balance/debt updates; Thursday & Monday cron endpoints pass dry-run tests for both send and skip conditions; production build passes with zero warnings/errors.

---

## Phase 8: Final QA, iOS Polish & Free Deployment Verification
- [ ] Run full regression suite (`tsc`, `lint`, unit + integrity tests, production `next build`).
- [ ] Audit against every item in `docs/PRD.md` Sections 1–15 (including verifying none of the Out of Scope items exist).
- [ ] Verify iOS Safari PWA installability (Add to Home Screen, full-screen standalone mode, keyboard focus without Safari zoom, FAB hiding on form open, Web Push delivery).
- [ ] Document environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ALLOWED_USER_EMAIL`, `GEMINI_API_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`) and free deployment steps in `docs/MEMORY.md`.
