-- Expensy — Phase 1: Core Schema, Constraints, Indexes, RLS Policies & Bootstrap RPC
-- All monetary columns are exact BIGINT minor units (cents/pence). Floating-point types are forbidden.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. user_settings
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  currency_code TEXT NOT NULL DEFAULT 'EUR' CHECK (currency_code IN ('EUR', 'GBP', 'USD')),
  theme_preference TEXT NOT NULL DEFAULT 'system' CHECK (theme_preference IN ('light', 'dark', 'system')),
  timezone TEXT NOT NULL DEFAULT 'Europe/Dublin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 2. accounts (AIB & Revolut — balances derived from manual_offset_cents + ledger)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.accounts (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL CHECK (id IN ('aib', 'revolut')),
  name TEXT NOT NULL,
  is_initialized BOOLEAN NOT NULL DEFAULT false,
  manual_offset_cents BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

-- ---------------------------------------------------------------------------
-- 3. account_ledger_entries
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.account_ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL CHECK (account_id IN ('aib', 'revolut')),
  delta_cents BIGINT NOT NULL,
  source_type TEXT NOT NULL CHECK (
    source_type IN (
      'expense',
      'debt_repayment',
      'salary',
      'salary_revolut_move',
      'transfer',
      'savings'
    )
  ),
  source_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_ledger_account
    FOREIGN KEY (user_id, account_id) REFERENCES public.accounts(user_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_account_ledger_user_account
  ON public.account_ledger_entries (user_id, account_id);

CREATE INDEX IF NOT EXISTS idx_account_ledger_user_source
  ON public.account_ledger_entries (user_id, source_type, source_id);

-- ---------------------------------------------------------------------------
-- 4. categories
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL CHECK (btrim(slug) <> ''),
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  planned_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (planned_amount_cents >= 0),
  sort_order INT NOT NULL DEFAULT 100,
  is_system_default BOOLEAN NOT NULL DEFAULT false,
  first_log_plan_prompt_pending BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_lower_name
  ON public.categories (user_id, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_slug
  ON public.categories (user_id, slug);

-- ---------------------------------------------------------------------------
-- 5. people
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.people (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_people_user_lower_name
  ON public.people (user_id, lower(name));

-- ---------------------------------------------------------------------------
-- 6. expenses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('standard', 'split', 'paid_for_me')),
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  date DATE NOT NULL,
  total_amount_cents BIGINT NOT NULL CHECK (total_amount_cents > 0),
  user_share_cents BIGINT NOT NULL CHECK (user_share_cents >= 0 AND user_share_cents <= total_amount_cents),
  account_id TEXT NULL CHECK (account_id IN ('aib', 'revolut')),
  paid_by_person_id UUID NULL REFERENCES public.people(id) ON DELETE RESTRICT,
  split_mode TEXT NULL CHECK (split_mode IN ('custom', 'equal', 'personal_common')),
  personal_amount_cents BIGINT NULL CHECK (personal_amount_cents IS NULL OR personal_amount_cents >= 0),
  common_amount_cents BIGINT NULL CHECK (common_amount_cents IS NULL OR common_amount_cents >= 0),
  note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_expenses_entry_type_parties CHECK (
    (entry_type IN ('standard', 'split') AND account_id IS NOT NULL AND paid_by_person_id IS NULL)
    OR
    (entry_type = 'paid_for_me' AND account_id IS NULL AND paid_by_person_id IS NOT NULL)
  ),
  CONSTRAINT chk_expenses_paid_for_me_full_share CHECK (
    entry_type IS DISTINCT FROM 'paid_for_me' OR user_share_cents = total_amount_cents
  ),
  CONSTRAINT chk_expenses_split_fields CHECK (
    entry_type = 'split'
    OR (split_mode IS NULL AND personal_amount_cents IS NULL AND common_amount_cents IS NULL)
  ),
  CONSTRAINT chk_expenses_personal_common_sum CHECK (
    split_mode IS DISTINCT FROM 'personal_common'
    OR (
      personal_amount_cents IS NOT NULL
      AND common_amount_cents IS NOT NULL
      AND personal_amount_cents + common_amount_cents = total_amount_cents
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_expenses_user_date
  ON public.expenses (user_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_expenses_user_category
  ON public.expenses (user_id, category_id);

-- ---------------------------------------------------------------------------
-- 7. petrol_splits (linked to a specific Petrol expense; zero ledger impact)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.petrol_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  petrol_expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_petrol_splits_user_expense
  ON public.petrol_splits (user_id, petrol_expense_id);

-- ---------------------------------------------------------------------------
-- 8. debt_items (powers both Owed to you and You owe)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.debt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('owed_to_you', 'you_owe')),
  source_type TEXT NOT NULL CHECK (
    source_type IN ('expense_split', 'petrol_split', 'paid_for_me_overflow', 'manual')
  ),
  source_id UUID NULL,
  linked_expense_id UUID NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  description TEXT NOT NULL CHECK (btrim(description) <> ''),
  date DATE NOT NULL,
  original_amount_cents BIGINT NOT NULL CHECK (original_amount_cents > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_debt_items_source_id CHECK (
    (source_type = 'manual' AND source_id IS NULL)
    OR (source_type <> 'manual' AND source_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_debt_items_fifo
  ON public.debt_items (user_id, direction, person_id, date ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_debt_items_source
  ON public.debt_items (user_id, source_type, source_id);

CREATE INDEX IF NOT EXISTS idx_debt_items_linked_expense
  ON public.debt_items (user_id, linked_expense_id);

-- ---------------------------------------------------------------------------
-- 9. debt_repayments (actual cash settlements via AIB / Revolut)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.debt_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  debt_item_id UUID NOT NULL REFERENCES public.debt_items(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL CHECK (account_id IN ('aib', 'revolut')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  repayment_batch_id UUID NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_debt_repayments_user_item
  ON public.debt_repayments (user_id, debt_item_id);

-- ---------------------------------------------------------------------------
-- 10. debt_offsets (non-cash FIFO clearance from "Someone paid for me")
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.debt_offsets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  paid_for_me_expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  cleared_debt_item_id UUID NOT NULL REFERENCES public.debt_items(id) ON DELETE RESTRICT,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_debt_offsets_user_expense
  ON public.debt_offsets (user_id, paid_for_me_expense_id);

CREATE INDEX IF NOT EXISTS idx_debt_offsets_user_cleared_debt
  ON public.debt_offsets (user_id, cleared_debt_item_id);

-- ---------------------------------------------------------------------------
-- 11. salary_entries
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.salary_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  revolut_transfer_cents BIGINT NOT NULL DEFAULT 0 CHECK (
    revolut_transfer_cents >= 0 AND revolut_transfer_cents <= amount_cents
  ),
  note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_salary_entries_user_date
  ON public.salary_entries (user_id, date DESC);

-- ---------------------------------------------------------------------------
-- 12. account_transfers
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.account_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_account_id TEXT NOT NULL CHECK (from_account_id IN ('aib', 'revolut')),
  to_account_id TEXT NOT NULL CHECK (to_account_id IN ('aib', 'revolut')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  date DATE NOT NULL,
  note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_account_transfers_distinct_accounts CHECK (from_account_id <> to_account_id)
);

CREATE INDEX IF NOT EXISTS idx_account_transfers_user_date
  ON public.account_transfers (user_id, date DESC);

-- ---------------------------------------------------------------------------
-- 13. savings_goals (completely isolated from totals/plan/summary/charts)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  target_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (target_amount_cents >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 14. savings_entries (opening entries must not link to an account)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.savings_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('opening', 'deposit', 'withdrawal')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  linked_account_id TEXT NULL CHECK (linked_account_id IN ('aib', 'revolut')),
  date DATE NOT NULL,
  note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_savings_opening_unlinked CHECK (
    entry_type IS DISTINCT FROM 'opening' OR linked_account_id IS NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_savings_entries_user_date
  ON public.savings_entries (user_id, date DESC);

-- ---------------------------------------------------------------------------
-- 15. push_subscriptions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 16. reminder_logs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reminder_type TEXT NOT NULL CHECK (reminder_type IN ('thursday_salary', 'monday_overdue_debts')),
  reminder_date DATE NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_reminder_logs_user_type_date UNIQUE (user_id, reminder_type, reminder_date)
);

-- ---------------------------------------------------------------------------
-- Row-Level Security (strict single-owner isolation on every table)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'user_settings',
    'accounts',
    'account_ledger_entries',
    'categories',
    'people',
    'expenses',
    'petrol_splits',
    'debt_items',
    'debt_repayments',
    'debt_offsets',
    'salary_entries',
    'account_transfers',
    'savings_goals',
    'savings_entries',
    'push_subscriptions',
    'reminder_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I;',
      tbl || '_select_own',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (auth.uid() = user_id);',
      tbl || '_select_own',
      tbl
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I;',
      tbl || '_insert_own',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);',
      tbl || '_insert_own',
      tbl
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I;',
      tbl || '_update_own',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      tbl || '_update_own',
      tbl
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I;',
      tbl || '_delete_own',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (auth.uid() = user_id);',
      tbl || '_delete_own',
      tbl
    );
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- rpc_bootstrap_user()
-- Idempotently initializes ONLY user_settings, uninitialized AIB & Revolut
-- accounts, and the exact 14 default categories totaling €830.00 (83000 cents).
-- Zero invented expenses, friends, balances, salaries, or savings.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_bootstrap_user()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED'
      USING MESSAGE = 'Must be authenticated to bootstrap user data.';
  END IF;

  INSERT INTO public.user_settings (user_id, currency_code, theme_preference, timezone)
  VALUES (v_user_id, 'EUR', 'system', 'Europe/Dublin')
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.accounts (user_id, id, name, is_initialized, manual_offset_cents)
  VALUES
    (v_user_id, 'aib', 'AIB', false, 0),
    (v_user_id, 'revolut', 'Revolut', false, 0)
  ON CONFLICT (user_id, id) DO NOTHING;

  INSERT INTO public.categories (
    user_id,
    slug,
    name,
    planned_amount_cents,
    sort_order,
    is_system_default,
    first_log_plan_prompt_pending
  )
  VALUES
    (v_user_id, 'housing',              'Housing',              50000,  10, true, false),
    (v_user_id, 'bills_and_utilities',  'Bills and utilities',   5000,  20, true, false),
    (v_user_id, 'groceries',            'Groceries',            10000,  30, true, false),
    (v_user_id, 'eating_out',           'Eating out',            7000,  40, true, false),
    (v_user_id, 'transport',            'Transport',             5000,  50, true, false),
    (v_user_id, 'petrol',               'Petrol',                5000,  60, true, false),
    (v_user_id, 'subscriptions',        'Subscriptions',         1000,  70, true, false),
    (v_user_id, 'shopping',             'Shopping',                 0,  80, true, false),
    (v_user_id, 'entertainment',        'Entertainment',            0,  90, true, false),
    (v_user_id, 'health',               'Health',                   0, 100, true, false),
    (v_user_id, 'aib_loan',             'AIB loan',                 0, 110, true, true),
    (v_user_id, 'car_insurance',        'Car insurance',            0, 120, true, true),
    (v_user_id, 'send_to_india',        'Send to India',            0, 130, true, false),
    (v_user_id, 'other',                'Other',                    0, 140, true, false)
  ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_bootstrap_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_bootstrap_user() TO authenticated;
