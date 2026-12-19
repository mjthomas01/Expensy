# Technical Architecture — Melvin's Personal Expense Tracker

## 1. Tech Stack (€0 / Month Personal Deployment)
| Layer | Choice | Version / Notes | Why |
|---|---|---|---|
| **Framework** | **Next.js (App Router)** + **React** + **TypeScript** | Next.js 15+, React 19, TypeScript 5 (`strict: true`) | Single full-stack codebase for UI, API routes, PWA service worker, and cron webhooks. |
| **Styling & UI** | **Tailwind CSS** + **Lucide React** | Tailwind v4 | Fast mobile-first responsive styling with Light/Dark CSS tokens and crisp iconography. |
| **Charts** | **Recharts** | Latest | Responsive Pie (with slice tap), Grouped Bar (Prev-Month comparison), and Area/Line (6-month trend) charts. |
| **Database & Auth** | **Supabase (PostgreSQL + Auth + RLS)** | Free Tier (500 MB DB) | Atomic SQL RPC transactions guarantee cent-exact financial integrity; single-user private auth. |
| **AI Chat Assistant** | **Google Gemini API (`@google/genai`)** | `gemini-2.5-flash` (Free Tier) | Structured function calling parses natural-language expenses into validated server RPC calls. |
| **Push Notifications** | **Web Push (`web-push` + VAPID)** | Standard W3C Push API | Native iOS lock-screen push notifications when PWA is added to Home Screen (iOS 16.4+) at €0. |
| **Hosting & Scheduler** | **Vercel (Hobby Free Tier)** + optional **GitHub Actions Cron** | Free Tier | Free HTTPS hosting required for iOS Service Workers & Web Push; daily cron triggers Thursday/Monday reminders. |
| **Validation & Testing** | **Zod** + **Vitest** + **`@electric-sql/pglite`** | Latest | Strict input validation + automated unit and in-process PostgreSQL integration tests for every financial invariant and RPC. |

---

## 2. Core Financial Integrity Architecture

### 2.1 Integer Cents Everywhere
- All monetary columns in PostgreSQL use `BIGINT` representing exact minor units (cents/pence). Example: `€35.50` -> `3550`.
- Floating-point types (`FLOAT`, `DOUBLE PRECISION`, JS floating-point arithmetic for ledger math) are **banned**.
- Input parser converts decimal strings (e.g., `"35.50"`) to integer cents via exact string splitting validated by Zod (`/^-?\d+(\.\d{1,2})?$/` for account balance corrections; positive-only for expenses/repayments).

### 2.2 Derived Account Balance Model (Zero Balance Drift)
Each account's live balance is **strictly derived** rather than mutated in scattered places:

```
current_balance_cents(account) =
    accounts.manual_offset_cents
  + COALESCE(SUM(account_ledger_entries.delta_cents), 0)
```

- **Starting empty:** `accounts.is_initialized` starts `false` for both `aib` and `revolut`. The "Combined total" only renders when **both** `aib.is_initialized` and `revolut.is_initialized` are `true`.
- **Manual balance entry / correction:** When Melvin sets AIB to `target_cents` (which may be negative if overdrawn):
  ```sql
  UPDATE accounts
  SET manual_offset_cents = target_cents - COALESCE((
        SELECT SUM(delta_cents)
        FROM account_ledger_entries
        WHERE user_id = auth.uid() AND account_id = 'aib'
      ), 0),
      is_initialized = true,
      updated_at = now()
  WHERE user_id = auth.uid() AND id = 'aib';
  ```
- **Why this is bulletproof:** Every expense, edit, account swap, delete, repayment, undo, salary, transfer, and linked savings entry inserts, updates, or deletes its corresponding `account_ledger_entries` row(s) inside a **single PostgreSQL RPC transaction**. Historical math never drifts—even after manual balance adjustments.

---

## 3. PostgreSQL Database Schema (Supabase)

All tables enforce **Row-Level Security (`auth.uid() = user_id`)**. Single-user protection additionally restricts signup/login to `process.env.ALLOWED_USER_EMAIL`.

### 3.1 `user_settings`
- `user_id UUID PRIMARY KEY REFERENCES auth.users(id)`
- `currency_code TEXT NOT NULL DEFAULT 'EUR' CHECK (currency_code IN ('EUR', 'GBP', 'USD'))`
- `theme_preference TEXT NOT NULL DEFAULT 'system' CHECK (theme_preference IN ('light', 'dark', 'system'))`
- `timezone TEXT NOT NULL DEFAULT 'Europe/Dublin'`
- `created_at TIMESTAMPTZ DEFAULT now()`

### 3.2 `accounts`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `id TEXT NOT NULL CHECK (id IN ('aib', 'revolut'))`
- `PRIMARY KEY (user_id, id)`
- `name TEXT NOT NULL` (`'AIB'`, `'Revolut'`)
- `is_initialized BOOLEAN NOT NULL DEFAULT false`
- `manual_offset_cents BIGINT NOT NULL DEFAULT 0`
- `updated_at TIMESTAMPTZ DEFAULT now()`

### 3.3 `account_ledger_entries`
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `account_id TEXT NOT NULL CHECK (account_id IN ('aib', 'revolut'))`
- `delta_cents BIGINT NOT NULL` *(negative = outflow, positive = inflow)*
- `source_type TEXT NOT NULL CHECK (source_type IN ('expense', 'debt_repayment', 'salary', 'salary_revolut_move', 'transfer', 'savings'))`
- `source_id UUID NOT NULL`
- `created_at TIMESTAMPTZ DEFAULT now()`
- Indexes on `(user_id, account_id)` and `(user_id, source_type, source_id)`.

### 3.4 `categories`
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `slug TEXT NOT NULL` *(e.g. `'housing'`, `'petrol'`, `'aib_loan'`, `'car_insurance'`, or generated slug for custom)*
- `name TEXT NOT NULL`
- `planned_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (planned_amount_cents >= 0)`
- `sort_order INT NOT NULL DEFAULT 100`
- `is_system_default BOOLEAN NOT NULL DEFAULT false`
- `first_log_plan_prompt_pending BOOLEAN NOT NULL DEFAULT false` *(seeded `true` ONLY for `aib_loan` and `car_insurance`)*
- `created_at TIMESTAMPTZ DEFAULT now()`
- Unique constraint on `(user_id, lower(name))`.

### 3.5 `people`
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `name TEXT NOT NULL`
- `created_at TIMESTAMPTZ DEFAULT now()`
- Unique constraint on `(user_id, lower(name))`.

### 3.6 `expenses`
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `entry_type TEXT NOT NULL CHECK (entry_type IN ('standard', 'split', 'paid_for_me'))`
- `category_id UUID NOT NULL REFERENCES categories(id)`
- `date DATE NOT NULL`
- `total_amount_cents BIGINT NOT NULL CHECK (total_amount_cents > 0)`
- `user_share_cents BIGINT NOT NULL CHECK (user_share_cents >= 0)`
- `account_id TEXT NULL CHECK (account_id IN ('aib', 'revolut'))` *(`NOT NULL` for `standard`/`split`; `NULL` for `paid_for_me`)*
- `paid_by_person_id UUID NULL REFERENCES people(id)` *(`NOT NULL` only for `paid_for_me`)*
- `split_mode TEXT NULL CHECK (split_mode IN ('custom', 'equal', 'personal_common'))`
- `personal_amount_cents BIGINT NULL`
- `common_amount_cents BIGINT NULL`
- `note TEXT NULL`
- `created_at TIMESTAMPTZ DEFAULT now()`
- `updated_at TIMESTAMPTZ DEFAULT now()`
- Indexes on `(user_id, date DESC)` and `(user_id, category_id)`.

### 3.7 `petrol_splits`
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `petrol_expense_id UUID NOT NULL REFERENCES expenses(id) ON DELETE CASCADE`
- `date DATE NOT NULL`
- `note TEXT NULL`
- `created_at TIMESTAMPTZ DEFAULT now()`
- `updated_at TIMESTAMPTZ DEFAULT now()`
- Rule: Whenever `petrol_splits` (and its child `debt_items`) is created, edited, or deleted, `expenses.user_share_cents` for `petrol_expense_id` is atomically recomputed as:
  `expenses.total_amount_cents - SUM(all petrol_split debt_items.original_amount_cents for petrol_expense_id)`
  and verified `>= 0`. Zero rows are ever written to `account_ledger_entries` for a petrol split.

### 3.8 `debt_items` (Powers both *Owed to you* and *You owe*)
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `person_id UUID NOT NULL REFERENCES people(id)`
- `direction TEXT NOT NULL CHECK (direction IN ('owed_to_you', 'you_owe'))`
- `source_type TEXT NOT NULL CHECK (source_type IN ('expense_split', 'petrol_split', 'paid_for_me_overflow', 'manual'))`
- `source_id UUID NULL` *(expense_id or petrol_split_id; NULL for manual)*
- `linked_expense_id UUID NULL REFERENCES expenses(id) ON DELETE CASCADE`
- `description TEXT NOT NULL`
- `date DATE NOT NULL`
- `original_amount_cents BIGINT NOT NULL CHECK (original_amount_cents > 0)`
- `created_at TIMESTAMPTZ DEFAULT now()`
- `updated_at TIMESTAMPTZ DEFAULT now()`
- Index on `(user_id, direction, person_id, date ASC, created_at ASC)` for deterministic FIFO ordering.

### 3.9 `debt_repayments` (Actual cash settlements via AIB / Revolut)
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `debt_item_id UUID NOT NULL REFERENCES debt_items(id) ON DELETE CASCADE`
- `account_id TEXT NOT NULL CHECK (account_id IN ('aib', 'revolut'))`
- `amount_cents BIGINT NOT NULL CHECK (amount_cents > 0)`
- `repayment_batch_id UUID NULL` *(groups items settled together by "Mark all paid")*
- `paid_at TIMESTAMPTZ NOT NULL DEFAULT now()`

### 3.10 `debt_offsets` (Non-cash FIFO debt clearance from "Someone paid for me")
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `paid_for_me_expense_id UUID NOT NULL REFERENCES expenses(id) ON DELETE CASCADE`
- `cleared_debt_item_id UUID NOT NULL REFERENCES debt_items(id) ON DELETE RESTRICT`
- `amount_cents BIGINT NOT NULL CHECK (amount_cents > 0)`
- `created_at TIMESTAMPTZ DEFAULT now()`
- Derived remaining amount on any `debt_item`:
  ```
  remaining_cents =
      original_amount_cents
    - COALESCE(SUM(debt_repayments.amount_cents), 0)
    - COALESCE(SUM(debt_offsets.amount_cents), 0)
  ```
- **Lock Rule Enforcement:** Before editing any expense, petrol split, or manual debt item, the RPC checks if any associated `debt_item` has `EXISTS (SELECT 1 FROM debt_repayments WHERE debt_item_id = ...)`. If true, the RPC rejects the edit with error code `REPAID_SHARE_LOCKED` ("Mark repaid shares as unpaid before editing").

### 3.11 `salary_entries` & `account_transfers`
- `salary_entries`: `id`, `user_id`, `date DATE NOT NULL`, `amount_cents BIGINT > 0`, `revolut_transfer_cents BIGINT >= 0 CHECK (revolut_transfer_cents <= amount_cents)`, `note TEXT`, `created_at`, `updated_at`.
  - Ledger rows: `('aib', +amount_cents, 'salary', id)` and if `revolut_transfer_cents > 0`: `('aib', -revolut_transfer_cents, 'salary_revolut_move', id)` + `('revolut', +revolut_transfer_cents, 'salary_revolut_move', id)`.
- `account_transfers`: `id`, `user_id`, `from_account_id`, `to_account_id CHECK (from_account_id <> to_account_id)`, `amount_cents > 0`, `date DATE`, `note TEXT`, `created_at`, `updated_at`.
  - Ledger rows: `(from_account_id, -amount_cents, 'transfer', id)` + `(to_account_id, +amount_cents, 'transfer', id)`.

### 3.12 `savings_goals` & `savings_entries`
- `savings_goals`: `id`, `user_id`, `name TEXT NOT NULL`, `target_amount_cents BIGINT NOT NULL CHECK (target_amount_cents >= 0)`, `updated_at`.
- `savings_entries`: `id`, `user_id`, `entry_type TEXT CHECK (entry_type IN ('opening', 'deposit', 'withdrawal'))`, `amount_cents BIGINT > 0`, `linked_account_id TEXT NULL CHECK (linked_account_id IN ('aib', 'revolut'))`, `date DATE NOT NULL`, `note TEXT`, `created_at`, `updated_at`.
  - Constraint: `entry_type = 'opening'` requires `linked_account_id IS NULL`.
  - Ledger row (only when `linked_account_id IS NOT NULL`): `-amount_cents` for `deposit`, `+amount_cents` for `withdrawal`.

### 3.13 `push_subscriptions` & `reminder_logs`
- `push_subscriptions`: `id`, `user_id`, `endpoint TEXT UNIQUE`, `p256dh TEXT`, `auth TEXT`, `user_agent TEXT`, `created_at`.
- `reminder_logs`: `id`, `user_id`, `reminder_type TEXT CHECK (reminder_type IN ('thursday_salary', 'monday_overdue_debts'))`, `reminder_date DATE`, `sent_at TIMESTAMPTZ`, unique on `(user_id, reminder_type, reminder_date)`.

---

## 4. Transactional RPC Boundaries (`supabase/migrations/`)
All multi-table mutations execute inside PostgreSQL functions (`SECURITY INVOKER` + RLS):
1. `rpc_bootstrap_user()` — Idempotently seeds `user_settings`, `aib`/`revolut` (`is_initialized = false`), and the exact 14 default categories (`€830` total). Zero invented personal data.
2. `rpc_set_account_balance(p_account_id, p_target_cents)`
3. `rpc_upsert_expense(...)` — Handles `standard`, `split`, and `paid_for_me` (including FIFO `debt_offsets` calculation, `you_owe` overflow creation, `REPAID_SHARE_LOCKED` check, ledger upsert, and returns `trigger_first_log_plan_prompt` if category is `aib_loan` or `car_insurance` with `first_log_plan_prompt_pending = true`).
4. `rpc_delete_expense(p_expense_id)` — Atomically deletes ledger rows, reverses/deletes any settled repayments (and their ledger rows), removes `debt_offsets` (restoring cleared `owed_to_you` items), and cascades linked splits/debts.
5. `rpc_upsert_petrol_split(...)` & `rpc_delete_petrol_split(p_petrol_split_id)` — Validates total splits <= parent petrol expense total, writes `owed_to_you` debt items, updates parent `expenses.user_share_cents`, never touches `account_ledger_entries`, and reverses repayments on delete.
6. `rpc_record_debt_repayment(p_debt_item_id, p_account_id, p_amount_cents)` & `rpc_mark_all_paid_for_person(p_person_id, p_direction, p_account_id)` & `rpc_undo_debt_repayment(p_repayment_id)`
7. `rpc_upsert_manual_debt(...)` & `rpc_delete_manual_debt(p_debt_item_id)`
8. `rpc_upsert_salary(...)` & `rpc_delete_salary(p_salary_id)`
9. `rpc_upsert_transfer(...)` & `rpc_delete_transfer(p_transfer_id)`
10. `rpc_upsert_savings_entry(...)` & `rpc_delete_savings_entry(p_entry_id)`

---

## 5. In-App AI Chat & iOS Web Push Architecture

### 5.1 In-App AI Chat (`/api/chat`)
- Authenticated Next.js Route Handler calling **Gemini 2.5 Flash** (`@google/genai`) with structured function declarations invoking the exact same Supabase RPCs:
  - `log_standard_or_split_expense`
  - `log_petrol_split`
  - `log_someone_paid_for_me`
  - `log_salary_or_transfer`
- Context passed per turn: current date in `Europe/Dublin`, categories (IDs + names), known people (IDs + names), recent petrol expenses (for petrol split linking), and current AIB/Revolut balances.
- **Safety behavior:**
  - If all required fields are clear, executes the RPC directly and returns a structured confirmation card showing updated balances + inline **Edit** / **Undo** actions.
  - If critical fields are ambiguous (e.g., missing account or unclear split shares), asks one concise clarifying question in chat before writing.
  - Refuses to send monthly summaries in chat ("Monthly summaries are available in the Summary tab inside the app").

### 5.2 iOS Web Push & Free Scheduled Reminders (`/api/cron/reminders`)
- **PWA Setup:** `public/manifest.json`, `public/sw.js` (`push` + `notificationclick` handlers), Apple touch icons, and `<meta name="apple-mobile-web-app-capable" content="yes" />`.
- **Daily Free Cron:** Configured in `vercel.json` (runs once daily at `08:30 UTC` — 08:30 GMT / 09:30 IST in `Europe/Dublin`, protected by `Authorization: Bearer ${CRON_SECRET}`):
  - **If Thursday (`Europe/Dublin`):** Queries `salary_entries` for today's Thursday date. If none exists and not already logged in `reminder_logs`, sends Web Push: *"Thursday payday! Tap to log your salary into AIB."* (Never prompts Revolut move as required.)
  - **If Monday (`Europe/Dublin`):** Queries all `owed_to_you` debt items where `remaining_cents > 0` and `(CURRENT_DATE - date) > 14`. If at least one exists, lists each person, unpaid amount, and exact days outstanding in the notification to Melvin only. Sends nothing if zero overdue items.
- *Optional backup:* A lightweight GitHub Actions scheduled workflow calling `/api/cron/reminders` if exact-minute precision is preferred over Vercel Hobby's daily cron window.

---

## 6. Directory Structure
```text
/
├── AGENTS.md
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md
│   ├── DESIGN.md
│   ├── TASKS.md
│   └── MEMORY.md
├── public/
│   ├── manifest.json
│   ├── sw.js
│   └── icons/
├── supabase/
│   └── migrations/
│       ├── 0001_schema_and_rls.sql
│       └── 0002_financial_rpcs.sql
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                  # Dashboard (Accounts, Against Plan, Expenses, Salary, Hidden Savings)
│   │   ├── summary/page.tsx          # Monthly Summary & Charts
│   │   ├── owed/page.tsx             # Owed to you & You owe (with Net Position)
│   │   ├── chat/page.tsx             # In-App AI Chat Assistant
│   │   ├── settings/page.tsx         # Currency, Theme, Edit Plan, iOS Push Setup
│   │   ├── login/page.tsx            # Single-user private login
│   │   └── api/
│   │       ├── chat/route.ts         # Gemini Flash expense logging endpoint
│   │       ├── push/subscribe/route.ts
│   │       └── cron/reminders/route.ts
│   ├── components/
│   │   ├── layout/                   # BottomNav, MonthNavigator, FloatingAddButton
│   │   ├── accounts/                 # YourAccountsCard, BalanceEditModal
│   │   ├── expenses/                 # ExpenseFormSheet, SplitHelper, PetrolSplitSheet, PaidForMeSheet, ExpenseList
│   │   ├── plan/                     # AgainstYourPlan, EditPlanSheet, AddCategoryModal, FirstLogPlanPrompt
│   │   ├── debts/                    # OwedToYouList, YouOweList, RepayModal, PersonDropdown, NetPositionBadge
│   │   ├── salary/                   # SalaryAndTransfersSection, ThursdayPromptBanner
│   │   ├── savings/                  # HiddenSavingsSection, SavingsGoalCard, SavingsEntryModal
│   │   ├── summary/                  # MonthlySummaryCards, CategoryPieChart, PrevMonthBarChart, SixMonthTrendChart
│   │   └── chat/                     # ChatView, LoggedExpenseReceiptCard
│   ├── lib/
│   │   ├── supabase/                 # client.ts, server.ts, middleware.ts
│   │   ├── money.ts                  # Cents formatting, exact cent parsing, equal split & personal+common calculators
│   │   ├── dates.ts                  # Europe/Dublin helpers, Thursday check, Same-days comparison ranges
│   │   ├── push.ts                   # VAPID Web Push sender
│   │   └── validators.ts             # Zod schemas
│   └── types/
│       └── database.ts               # Strongly typed domain & RPC interfaces
└── tests/
    ├── unit/                         # money.test.ts, dates.test.ts
    └── integration/                  # financial-integrity.test.ts
```
