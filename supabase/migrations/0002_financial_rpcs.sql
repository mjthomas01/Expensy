-- Expensy — Phase 2: Atomic Transactional Financial RPCs
-- All multi-table mutations execute inside SECURITY INVOKER PL/pgSQL functions
-- with strict RLS, exact BIGINT cents (explicit ::BIGINT casts on SUM aggregates),
-- row-level FOR UPDATE locking, and standardized error hints/prefixes:
--   AUTHENTICATION_REQUIRED
--   REPAID_SHARE_LOCKED
--   OFFSET_DEBT_LOCKED
--   PETROL_SPLITS_EXCEED_TOTAL
--   PETROL_EXPENSE_HAS_SPLITS
--   REPAYMENT_EXCEEDS_REMAINING
--   VALIDATION_ERROR
--   NOT_FOUND

-- ---------------------------------------------------------------------------
-- 1. rpc_set_account_balance(p_account_id, p_target_cents)
--    Supports negative/overdrawn balances. Never mutates cached balances;
--    derives manual_offset_cents from target - SUM(account_ledger_entries).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_set_account_balance(
  p_account_id TEXT,
  p_target_cents BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_ledger_sum BIGINT;
  v_new_offset BIGINT;
  v_updated_account public.accounts%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to update account balance.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_account_id IS NULL OR p_account_id NOT IN ('aib', 'revolut') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Account must be aib or revolut.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_target_cents IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Target balance in cents is required.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  SELECT * INTO v_updated_account
  FROM public.accounts
  WHERE user_id = v_user_id AND id = p_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Account not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  SELECT COALESCE(SUM(delta_cents), 0)::BIGINT
    INTO v_ledger_sum
  FROM public.account_ledger_entries
  WHERE user_id = v_user_id AND account_id = p_account_id;

  v_new_offset := p_target_cents - v_ledger_sum;

  UPDATE public.accounts
  SET manual_offset_cents = v_new_offset,
      is_initialized = true,
      updated_at = now()
  WHERE user_id = v_user_id AND id = p_account_id
  RETURNING * INTO v_updated_account;

  RETURN jsonb_build_object(
    'account_id', v_updated_account.id,
    'is_initialized', v_updated_account.is_initialized,
    'manual_offset_cents', v_updated_account.manual_offset_cents,
    'ledger_sum_cents', v_ledger_sum,
    'balance_cents', (v_updated_account.manual_offset_cents + v_ledger_sum)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_set_account_balance(TEXT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_set_account_balance(TEXT, BIGINT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. rpc_upsert_expense(...)
--    Handles standard, split (custom/equal/personal_common), and paid_for_me
--    (with FIFO debt_offsets clearance and you_owe overflow).
--    Enforces REPAID_SHARE_LOCKED and OFFSET_DEBT_LOCKED on edit.
--    Recomputes user_share_cents when editing a Petrol expense with splits.
--    Returns trigger_first_log_plan_prompt without auto-clearing the flag.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_upsert_expense(
  p_entry_type TEXT,
  p_category_id UUID,
  p_date DATE,
  p_total_amount_cents BIGINT,
  p_user_share_cents BIGINT,
  p_expense_id UUID DEFAULT NULL,
  p_account_id TEXT DEFAULT NULL,
  p_paid_by_person_id UUID DEFAULT NULL,
  p_split_mode TEXT DEFAULT NULL,
  p_personal_amount_cents BIGINT DEFAULT NULL,
  p_common_amount_cents BIGINT DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_splits JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.expenses%ROWTYPE;
  v_category public.categories%ROWTYPE;
  v_expense_id UUID;
  v_effective_user_share_cents BIGINT;
  v_effective_split_mode TEXT := NULL;
  v_effective_personal_cents BIGINT := NULL;
  v_effective_common_cents BIGINT := NULL;
  v_clean_note TEXT := NULLIF(btrim(p_note), '');
  v_petrol_split_count BIGINT := 0;
  v_existing_petrol_splits_cents BIGINT := 0;
  v_split_elem JSONB;
  v_split_person_id UUID;
  v_split_amount_text TEXT;
  v_split_amount_cents BIGINT;
  v_splits_sum_cents BIGINT := 0;
  v_seen_person_ids UUID[] := ARRAY[]::UUID[];
  v_debt RECORD;
  v_repaid_cents BIGINT;
  v_offset_cents BIGINT;
  v_debt_remaining BIGINT;
  v_remaining_to_clear BIGINT;
  v_alloc_cents BIGINT;
  v_total_cleared BIGINT := 0;
  v_overflow_cents BIGINT := 0;
  v_person_exists BOOLEAN;
  v_plan_total_cents BIGINT;
  v_trigger_prompt BOOLEAN := false;
  v_new_plan_total_if_adopted BIGINT := NULL;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to save an expense.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_entry_type IS NULL OR p_entry_type NOT IN ('standard', 'split', 'paid_for_me') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Entry type must be standard, split, or paid_for_me.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Expense date is required.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_total_amount_cents IS NULL OR p_total_amount_cents <= 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Total amount must be greater than zero cents.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_user_share_cents IS NULL OR p_user_share_cents < 0 OR p_user_share_cents > p_total_amount_cents THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: User share must be between 0 and total amount.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  SELECT * INTO v_category
  FROM public.categories
  WHERE id = p_category_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Category not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  -- Entry-type specific validations
  IF p_entry_type IN ('standard', 'split') THEN
    IF p_account_id IS NULL OR p_account_id NOT IN ('aib', 'revolut') THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Paid-from account must be aib or revolut.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    IF p_paid_by_person_id IS NOT NULL THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: paid_by_person_id is only allowed for paid_for_me entries.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
  ELSE
    -- paid_for_me
    IF p_account_id IS NOT NULL THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: paid_for_me entries must not specify an account.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    IF p_paid_by_person_id IS NULL THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: paid_by_person_id is required for paid_for_me entries.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM public.people WHERE id = p_paid_by_person_id AND user_id = v_user_id
    ) INTO v_person_exists;
    IF NOT v_person_exists THEN
      RAISE EXCEPTION 'NOT_FOUND: Person not found.'
        USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
    END IF;
    IF p_user_share_cents <> p_total_amount_cents THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: paid_for_me entries count in full as your own share.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    IF p_splits IS NOT NULL AND jsonb_typeof(p_splits) = 'array' AND jsonb_array_length(p_splits) > 0 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: paid_for_me entries cannot include split rows.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
  END IF;

  IF p_entry_type = 'split' THEN
    IF p_split_mode IS NULL OR p_split_mode NOT IN ('custom', 'equal', 'personal_common') THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Split mode must be custom, equal, or personal_common.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    v_effective_split_mode := p_split_mode;

    IF p_split_mode = 'personal_common' THEN
      IF p_personal_amount_cents IS NULL OR p_common_amount_cents IS NULL
         OR p_personal_amount_cents < 0 OR p_common_amount_cents < 0
         OR (p_personal_amount_cents + p_common_amount_cents) <> p_total_amount_cents THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Personal and common amounts must be non-negative and sum to total.'
          USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
      END IF;
      v_effective_personal_cents := p_personal_amount_cents;
      v_effective_common_cents := p_common_amount_cents;
    ELSE
      IF p_personal_amount_cents IS NOT NULL OR p_common_amount_cents IS NOT NULL THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Personal/common amounts are only valid in personal_common split mode.'
          USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
      END IF;
    END IF;

    IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Split expenses require at least one person share.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;

    FOR v_split_elem IN SELECT value FROM jsonb_array_elements(p_splits) LOOP
      IF jsonb_typeof(v_split_elem) <> 'object' THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Each split share must be an object.'
          USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
      END IF;

      IF jsonb_typeof(v_split_elem -> 'person_id') <> 'string' THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Each split share requires a valid person_id.'
          USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
      END IF;
      BEGIN
        v_split_person_id := (v_split_elem ->> 'person_id')::UUID;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Invalid person_id UUID in split shares.'
          USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
      END;

      IF v_split_person_id = ANY(v_seen_person_ids) THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Duplicate person in split shares.'
          USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
      END IF;
      v_seen_person_ids := array_append(v_seen_person_ids, v_split_person_id);

      SELECT EXISTS (
        SELECT 1 FROM public.people WHERE id = v_split_person_id AND user_id = v_user_id
      ) INTO v_person_exists;
      IF NOT v_person_exists THEN
        RAISE EXCEPTION 'NOT_FOUND: Person in split shares not found.'
          USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
      END IF;

      IF jsonb_typeof(v_split_elem -> 'amount_cents') <> 'number' THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Each split amount_cents must be a positive integer.'
          USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
      END IF;
      v_split_amount_text := v_split_elem ->> 'amount_cents';
      IF v_split_amount_text !~ '^[1-9][0-9]*$' THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Each split amount_cents must be a positive exact integer.'
          USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
      END IF;
      v_split_amount_cents := v_split_amount_text::BIGINT;
      v_splits_sum_cents := v_splits_sum_cents + v_split_amount_cents;
    END LOOP;

    IF (p_user_share_cents + v_splits_sum_cents) <> p_total_amount_cents THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: User share plus split shares must equal total amount.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
  ELSIF p_entry_type = 'standard' THEN
    IF p_splits IS NOT NULL AND jsonb_typeof(p_splits) = 'array' AND jsonb_array_length(p_splits) > 0 THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Standard expenses cannot include split rows.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
  END IF;

  v_effective_user_share_cents := p_user_share_cents;

  -- Existing expense edit checks & cleanup
  IF p_expense_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.expenses
    WHERE id = p_expense_id AND user_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Expense not found.'
        USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
    END IF;

    -- Lock edit if any linked debt item (split, petrol_split, or paid_for_me_overflow) has repayments
    IF EXISTS (
      SELECT 1
      FROM public.debt_repayments dr
      JOIN public.debt_items di ON di.id = dr.debt_item_id
      WHERE dr.user_id = v_user_id
        AND di.user_id = v_user_id
        AND di.linked_expense_id = p_expense_id
    ) THEN
      RAISE EXCEPTION 'REPAID_SHARE_LOCKED: Mark repaid shares as unpaid before editing.'
        USING ERRCODE = 'P0001', HINT = 'REPAID_SHARE_LOCKED';
    END IF;

    -- Lock edit if any linked owed_to_you debt item has been cleared by a paid_for_me offset
    IF EXISTS (
      SELECT 1
      FROM public.debt_offsets dof
      JOIN public.debt_items di ON di.id = dof.cleared_debt_item_id
      WHERE dof.user_id = v_user_id
        AND di.user_id = v_user_id
        AND di.linked_expense_id = p_expense_id
    ) THEN
      RAISE EXCEPTION 'OFFSET_DEBT_LOCKED: Edit or delete the linked "Someone paid for me" entry first.'
        USING ERRCODE = 'P0001', HINT = 'OFFSET_DEBT_LOCKED';
    END IF;

    -- Check attached petrol splits on this expense
    SELECT COUNT(*)::BIGINT,
           COALESCE((
             SELECT SUM(di.original_amount_cents)
             FROM public.debt_items di
             WHERE di.user_id = v_user_id
               AND di.linked_expense_id = p_expense_id
               AND di.source_type = 'petrol_split'
           ), 0)::BIGINT
      INTO v_petrol_split_count, v_existing_petrol_splits_cents
    FROM public.petrol_splits ps
    WHERE ps.user_id = v_user_id
      AND ps.petrol_expense_id = p_expense_id;

    IF v_petrol_split_count > 0 THEN
      IF p_entry_type <> 'standard' OR v_category.slug <> 'petrol' THEN
        RAISE EXCEPTION 'PETROL_EXPENSE_HAS_SPLITS: Remove attached petrol splits before changing category or entry type.'
          USING ERRCODE = 'P0001', HINT = 'PETROL_EXPENSE_HAS_SPLITS';
      END IF;
      IF p_total_amount_cents < v_existing_petrol_splits_cents THEN
        RAISE EXCEPTION 'PETROL_SPLITS_EXCEED_TOTAL: Expense total cannot be less than existing petrol splits.'
          USING ERRCODE = 'P0001', HINT = 'PETROL_SPLITS_EXCEED_TOTAL';
      END IF;
      v_effective_user_share_cents := p_total_amount_cents - v_existing_petrol_splits_cents;
    ELSIF p_entry_type = 'standard' AND p_user_share_cents <> p_total_amount_cents THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Standard expenses without petrol splits must have user share equal to total amount.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;

    -- Remove previous ledger entry, outgoing FIFO offsets, and non-petrol-split debt items
    DELETE FROM public.account_ledger_entries
    WHERE user_id = v_user_id
      AND source_type = 'expense'
      AND source_id = p_expense_id;

    DELETE FROM public.debt_offsets
    WHERE user_id = v_user_id
      AND paid_for_me_expense_id = p_expense_id;

    DELETE FROM public.debt_items
    WHERE user_id = v_user_id
      AND linked_expense_id = p_expense_id
      AND source_type IN ('expense_split', 'paid_for_me_overflow');

    UPDATE public.expenses
    SET entry_type = p_entry_type,
        category_id = p_category_id,
        date = p_date,
        total_amount_cents = p_total_amount_cents,
        user_share_cents = v_effective_user_share_cents,
        account_id = p_account_id,
        paid_by_person_id = p_paid_by_person_id,
        split_mode = v_effective_split_mode,
        personal_amount_cents = v_effective_personal_cents,
        common_amount_cents = v_effective_common_cents,
        note = v_clean_note,
        updated_at = now()
    WHERE id = p_expense_id AND user_id = v_user_id;

    v_expense_id := p_expense_id;
  ELSE
    IF p_entry_type = 'standard' AND p_user_share_cents <> p_total_amount_cents THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Standard expenses must have user share equal to total amount.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;

    INSERT INTO public.expenses (
      user_id,
      entry_type,
      category_id,
      date,
      total_amount_cents,
      user_share_cents,
      account_id,
      paid_by_person_id,
      split_mode,
      personal_amount_cents,
      common_amount_cents,
      note
    ) VALUES (
      v_user_id,
      p_entry_type,
      p_category_id,
      p_date,
      p_total_amount_cents,
      v_effective_user_share_cents,
      p_account_id,
      p_paid_by_person_id,
      v_effective_split_mode,
      v_effective_personal_cents,
      v_effective_common_cents,
      v_clean_note
    )
    RETURNING id INTO v_expense_id;
  END IF;

  -- Side effects by entry_type
  IF p_entry_type IN ('standard', 'split') THEN
    -- Account always moves by the FULL amount actually paid
    INSERT INTO public.account_ledger_entries (
      user_id,
      account_id,
      delta_cents,
      source_type,
      source_id
    ) VALUES (
      v_user_id,
      p_account_id,
      -p_total_amount_cents,
      'expense',
      v_expense_id
    );

    IF p_entry_type = 'split' THEN
      FOR v_split_elem IN SELECT value FROM jsonb_array_elements(p_splits) LOOP
        INSERT INTO public.debt_items (
          user_id,
          person_id,
          direction,
          source_type,
          source_id,
          linked_expense_id,
          description,
          date,
          original_amount_cents
        ) VALUES (
          v_user_id,
          (v_split_elem ->> 'person_id')::UUID,
          'owed_to_you',
          'expense_split',
          v_expense_id,
          v_expense_id,
          COALESCE(v_clean_note, v_category.name || ' (split)'),
          p_date,
          (v_split_elem ->> 'amount_cents')::BIGINT
        );
      END LOOP;
    END IF;
  ELSE
    -- paid_for_me: ZERO account ledger rows; FIFO clear owed_to_you then overflow to you_owe
    v_remaining_to_clear := p_total_amount_cents;

    FOR v_debt IN
      SELECT di.id, di.original_amount_cents
      FROM public.debt_items di
      WHERE di.user_id = v_user_id
        AND di.person_id = p_paid_by_person_id
        AND di.direction = 'owed_to_you'
      ORDER BY di.date ASC, di.created_at ASC, di.id ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining_to_clear <= 0;

      SELECT COALESCE(SUM(dr.amount_cents), 0)::BIGINT
        INTO v_repaid_cents
      FROM public.debt_repayments dr
      WHERE dr.user_id = v_user_id
        AND dr.debt_item_id = v_debt.id;

      SELECT COALESCE(SUM(dof.amount_cents), 0)::BIGINT
        INTO v_offset_cents
      FROM public.debt_offsets dof
      WHERE dof.user_id = v_user_id
        AND dof.cleared_debt_item_id = v_debt.id;

      v_debt_remaining := v_debt.original_amount_cents - v_repaid_cents - v_offset_cents;

      IF v_debt_remaining > 0 THEN
        v_alloc_cents := LEAST(v_remaining_to_clear, v_debt_remaining);

        INSERT INTO public.debt_offsets (
          user_id,
          paid_for_me_expense_id,
          cleared_debt_item_id,
          amount_cents
        ) VALUES (
          v_user_id,
          v_expense_id,
          v_debt.id,
          v_alloc_cents
        );

        v_remaining_to_clear := v_remaining_to_clear - v_alloc_cents;
        v_total_cleared := v_total_cleared + v_alloc_cents;
      END IF;
    END LOOP;

    IF v_remaining_to_clear > 0 THEN
      v_overflow_cents := v_remaining_to_clear;

      INSERT INTO public.debt_items (
        user_id,
        person_id,
        direction,
        source_type,
        source_id,
        linked_expense_id,
        description,
        date,
        original_amount_cents
      ) VALUES (
        v_user_id,
        p_paid_by_person_id,
        'you_owe',
        'paid_for_me_overflow',
        v_expense_id,
        v_expense_id,
        COALESCE(v_clean_note, v_category.name || ' (paid for me)'),
        p_date,
        v_overflow_cents
      );
    END IF;
  END IF;

  -- First-log plan prompt (aib_loan / car_insurance only; does not auto-clear flag)
  IF v_category.slug IN ('aib_loan', 'car_insurance')
     AND v_category.first_log_plan_prompt_pending THEN
    v_trigger_prompt := true;
    SELECT COALESCE(SUM(planned_amount_cents), 0)::BIGINT
      INTO v_plan_total_cents
    FROM public.categories
    WHERE user_id = v_user_id;
    v_new_plan_total_if_adopted :=
      v_plan_total_cents - v_category.planned_amount_cents + v_effective_user_share_cents;
  END IF;

  RETURN jsonb_build_object(
    'expense_id', v_expense_id,
    'entry_type', p_entry_type,
    'total_amount_cents', p_total_amount_cents,
    'user_share_cents', v_effective_user_share_cents,
    'cleared_cents', v_total_cleared,
    'overflow_cents', v_overflow_cents,
    'trigger_first_log_plan_prompt', v_trigger_prompt,
    'new_plan_total_if_adopted_cents', v_new_plan_total_if_adopted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_upsert_expense(TEXT, UUID, DATE, BIGINT, BIGINT, UUID, TEXT, UUID, TEXT, BIGINT, BIGINT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_expense(TEXT, UUID, DATE, BIGINT, BIGINT, UUID, TEXT, UUID, TEXT, BIGINT, BIGINT, TEXT, JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. rpc_delete_expense(p_expense_id)
--    Blocks with OFFSET_DEBT_LOCKED if any linked debt was cleared by a
--    paid_for_me offset. Otherwise atomically reverses expense ledger row,
--    reverses all settled debt repayments (splits, child petrol splits, and
--    paid_for_me overflow), and deletes the expense (restoring cleared debts
--    via cascaded removal of outgoing debt_offsets).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_delete_expense(
  p_expense_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.expenses%ROWTYPE;
  v_reversed_repayments_count BIGINT := 0;
  v_reversed_repayments_cents BIGINT := 0;
  v_restored_offsets_cents BIGINT := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to delete an expense.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  SELECT * INTO v_existing
  FROM public.expenses
  WHERE id = p_expense_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Expense not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.debt_offsets dof
    JOIN public.debt_items di ON di.id = dof.cleared_debt_item_id
    WHERE dof.user_id = v_user_id
      AND di.user_id = v_user_id
      AND di.linked_expense_id = p_expense_id
  ) THEN
    RAISE EXCEPTION 'OFFSET_DEBT_LOCKED: Edit or delete the linked "Someone paid for me" entry first.'
      USING ERRCODE = 'P0001', HINT = 'OFFSET_DEBT_LOCKED';
  END IF;

  -- Measure outgoing offsets that will be restored by cascade
  SELECT COALESCE(SUM(amount_cents), 0)::BIGINT
    INTO v_restored_offsets_cents
  FROM public.debt_offsets
  WHERE user_id = v_user_id
    AND paid_for_me_expense_id = p_expense_id;

  -- Reverse/delete ledger entries for all repayments on linked debt_items
  SELECT COUNT(*)::BIGINT, COALESCE(SUM(dr.amount_cents), 0)::BIGINT
    INTO v_reversed_repayments_count, v_reversed_repayments_cents
  FROM public.debt_repayments dr
  JOIN public.debt_items di ON di.id = dr.debt_item_id
  WHERE dr.user_id = v_user_id
    AND di.user_id = v_user_id
    AND di.linked_expense_id = p_expense_id;

  DELETE FROM public.account_ledger_entries ale
  WHERE ale.user_id = v_user_id
    AND ale.source_type = 'debt_repayment'
    AND ale.source_id IN (
      SELECT dr.id
      FROM public.debt_repayments dr
      JOIN public.debt_items di ON di.id = dr.debt_item_id
      WHERE dr.user_id = v_user_id
        AND di.user_id = v_user_id
        AND di.linked_expense_id = p_expense_id
    );

  -- Delete expense ledger row (none exists for paid_for_me)
  DELETE FROM public.account_ledger_entries
  WHERE user_id = v_user_id
    AND source_type = 'expense'
    AND source_id = p_expense_id;

  -- Delete expense (cascades petrol_splits, debt_items, debt_repayments, outgoing debt_offsets)
  DELETE FROM public.expenses
  WHERE id = p_expense_id AND user_id = v_user_id;

  RETURN jsonb_build_object(
    'deleted_expense_id', p_expense_id,
    'reversed_repayments_count', v_reversed_repayments_count,
    'reversed_repayments_cents', v_reversed_repayments_cents,
    'restored_offsets_cents', v_restored_offsets_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_delete_expense(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_delete_expense(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. rpc_upsert_petrol_split(...)
--    Confirmed client override: links to a specific standard Petrol expense,
--    adds owed_to_you debt items, recomputes parent expenses.user_share_cents,
--    and NEVER writes to account_ledger_entries.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_upsert_petrol_split(
  p_petrol_expense_id UUID,
  p_date DATE,
  p_splits JSONB,
  p_petrol_split_id UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.petrol_splits%ROWTYPE;
  v_old_expense_id UUID := NULL;
  v_target_expense public.expenses%ROWTYPE;
  v_target_category_slug TEXT;
  v_split_id UUID;
  v_clean_note TEXT := NULLIF(btrim(p_note), '');
  v_split_elem JSONB;
  v_split_person_id UUID;
  v_split_amount_text TEXT;
  v_split_amount_cents BIGINT;
  v_new_splits_sum_cents BIGINT := 0;
  v_other_splits_sum_cents BIGINT := 0;
  v_seen_person_ids UUID[] := ARRAY[]::UUID[];
  v_person_exists BOOLEAN;
  v_new_user_share_cents BIGINT;
  v_old_total_splits_cents BIGINT;
  v_lock_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to log a petrol split.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_petrol_expense_id IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: A petrol expense must be selected.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Petrol split date is required.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_splits IS NULL OR jsonb_typeof(p_splits) <> 'array' OR jsonb_array_length(p_splits) = 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Petrol split requires at least one person share.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  FOR v_split_elem IN SELECT value FROM jsonb_array_elements(p_splits) LOOP
    IF jsonb_typeof(v_split_elem) <> 'object' THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Each petrol split share must be an object.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;

    IF jsonb_typeof(v_split_elem -> 'person_id') <> 'string' THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Each petrol split share requires a valid person_id.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    BEGIN
      v_split_person_id := (v_split_elem ->> 'person_id')::UUID;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Invalid person_id UUID in petrol split shares.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END;

    IF v_split_person_id = ANY(v_seen_person_ids) THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Duplicate person in petrol split shares.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    v_seen_person_ids := array_append(v_seen_person_ids, v_split_person_id);

    SELECT EXISTS (
      SELECT 1 FROM public.people WHERE id = v_split_person_id AND user_id = v_user_id
    ) INTO v_person_exists;
    IF NOT v_person_exists THEN
      RAISE EXCEPTION 'NOT_FOUND: Person in petrol split shares not found.'
        USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
    END IF;

    IF jsonb_typeof(v_split_elem -> 'amount_cents') <> 'number' THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Each petrol split amount_cents must be a positive integer.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    v_split_amount_text := v_split_elem ->> 'amount_cents';
    IF v_split_amount_text !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Each petrol split amount_cents must be a positive exact integer.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;
    v_split_amount_cents := v_split_amount_text::BIGINT;
    v_new_splits_sum_cents := v_new_splits_sum_cents + v_split_amount_cents;
  END LOOP;

  IF p_petrol_split_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.petrol_splits
    WHERE id = p_petrol_split_id AND user_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Petrol split not found.'
        USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
    END IF;

    v_old_expense_id := v_existing.petrol_expense_id;

    -- Lock parent expense(s) in deterministic order
    FOR v_lock_id IN
      SELECT DISTINCT id
      FROM unnest(ARRAY[v_old_expense_id, p_petrol_expense_id]) AS id
      ORDER BY id
    LOOP
      PERFORM 1 FROM public.expenses WHERE id = v_lock_id AND user_id = v_user_id FOR UPDATE;
    END LOOP;

    IF EXISTS (
      SELECT 1
      FROM public.debt_repayments dr
      JOIN public.debt_items di ON di.id = dr.debt_item_id
      WHERE dr.user_id = v_user_id
        AND di.user_id = v_user_id
        AND di.source_type = 'petrol_split'
        AND di.source_id = p_petrol_split_id
    ) THEN
      RAISE EXCEPTION 'REPAID_SHARE_LOCKED: Mark repaid petrol split shares as unpaid before editing.'
        USING ERRCODE = 'P0001', HINT = 'REPAID_SHARE_LOCKED';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.debt_offsets dof
      JOIN public.debt_items di ON di.id = dof.cleared_debt_item_id
      WHERE dof.user_id = v_user_id
        AND di.user_id = v_user_id
        AND di.source_type = 'petrol_split'
        AND di.source_id = p_petrol_split_id
    ) THEN
      RAISE EXCEPTION 'OFFSET_DEBT_LOCKED: Edit or delete the linked "Someone paid for me" entry first.'
        USING ERRCODE = 'P0001', HINT = 'OFFSET_DEBT_LOCKED';
    END IF;
  END IF;

  SELECT e.*, c.slug
    INTO v_target_expense.id, v_target_expense.user_id, v_target_expense.entry_type,
         v_target_expense.category_id, v_target_expense.date, v_target_expense.total_amount_cents,
         v_target_expense.user_share_cents, v_target_expense.account_id, v_target_expense.paid_by_person_id,
         v_target_expense.split_mode, v_target_expense.personal_amount_cents, v_target_expense.common_amount_cents,
         v_target_expense.note, v_target_expense.created_at, v_target_expense.updated_at,
         v_target_category_slug
  FROM public.expenses e
  JOIN public.categories c ON c.id = e.category_id AND c.user_id = v_user_id
  WHERE e.id = p_petrol_expense_id AND e.user_id = v_user_id
  FOR UPDATE OF e;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Target petrol expense not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  IF v_target_expense.entry_type <> 'standard' OR v_target_category_slug <> 'petrol' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Petrol splits must link to a standard Petrol expense.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  SELECT COALESCE(SUM(di.original_amount_cents), 0)::BIGINT
    INTO v_other_splits_sum_cents
  FROM public.debt_items di
  WHERE di.user_id = v_user_id
    AND di.linked_expense_id = p_petrol_expense_id
    AND di.source_type = 'petrol_split'
    AND (p_petrol_split_id IS NULL OR di.source_id <> p_petrol_split_id);

  IF (v_other_splits_sum_cents + v_new_splits_sum_cents) > v_target_expense.total_amount_cents THEN
    RAISE EXCEPTION 'PETROL_SPLITS_EXCEED_TOTAL: Total petrol splits cannot exceed the chosen petrol expense amount.'
      USING ERRCODE = 'P0001', HINT = 'PETROL_SPLITS_EXCEED_TOTAL';
  END IF;

  IF p_petrol_split_id IS NOT NULL THEN
    UPDATE public.petrol_splits
    SET petrol_expense_id = p_petrol_expense_id,
        date = p_date,
        note = v_clean_note,
        updated_at = now()
    WHERE id = p_petrol_split_id AND user_id = v_user_id;

    DELETE FROM public.debt_items
    WHERE user_id = v_user_id
      AND source_type = 'petrol_split'
      AND source_id = p_petrol_split_id;

    v_split_id := p_petrol_split_id;
  ELSE
    INSERT INTO public.petrol_splits (
      user_id,
      petrol_expense_id,
      date,
      note
    ) VALUES (
      v_user_id,
      p_petrol_expense_id,
      p_date,
      v_clean_note
    )
    RETURNING id INTO v_split_id;
  END IF;

  FOR v_split_elem IN SELECT value FROM jsonb_array_elements(p_splits) LOOP
    INSERT INTO public.debt_items (
      user_id,
      person_id,
      direction,
      source_type,
      source_id,
      linked_expense_id,
      description,
      date,
      original_amount_cents
    ) VALUES (
      v_user_id,
      (v_split_elem ->> 'person_id')::UUID,
      'owed_to_you',
      'petrol_split',
      v_split_id,
      p_petrol_expense_id,
      COALESCE(v_clean_note, 'Petrol split'),
      p_date,
      (v_split_elem ->> 'amount_cents')::BIGINT
    );
  END LOOP;

  -- Recompute target petrol expense user_share_cents
  v_new_user_share_cents := v_target_expense.total_amount_cents - (v_other_splits_sum_cents + v_new_splits_sum_cents);
  UPDATE public.expenses
  SET user_share_cents = v_new_user_share_cents,
      updated_at = now()
  WHERE id = p_petrol_expense_id AND user_id = v_user_id;

  -- If split moved to a different petrol expense, recompute the old parent too
  IF v_old_expense_id IS NOT NULL AND v_old_expense_id <> p_petrol_expense_id THEN
    SELECT COALESCE(SUM(di.original_amount_cents), 0)::BIGINT
      INTO v_old_total_splits_cents
    FROM public.debt_items di
    WHERE di.user_id = v_user_id
      AND di.linked_expense_id = v_old_expense_id
      AND di.source_type = 'petrol_split';

    UPDATE public.expenses
    SET user_share_cents = total_amount_cents - v_old_total_splits_cents,
        updated_at = now()
    WHERE id = v_old_expense_id AND user_id = v_user_id;
  END IF;

  -- Zero rows are ever written to account_ledger_entries for a petrol split.
  RETURN jsonb_build_object(
    'petrol_split_id', v_split_id,
    'petrol_expense_id', p_petrol_expense_id,
    'split_total_cents', v_new_splits_sum_cents,
    'petrol_expense_user_share_cents', v_new_user_share_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_upsert_petrol_split(UUID, DATE, JSONB, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_petrol_split(UUID, DATE, JSONB, UUID, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. rpc_delete_petrol_split(p_petrol_split_id)
--    Blocks with OFFSET_DEBT_LOCKED if any share was offset by paid_for_me.
--    Otherwise reverses any settled repayments, deletes debt items & split,
--    and restores parent petrol expense user_share_cents.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_delete_petrol_split(
  p_petrol_split_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.petrol_splits%ROWTYPE;
  v_reversed_repayments_cents BIGINT := 0;
  v_remaining_splits_cents BIGINT := 0;
  v_new_user_share_cents BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to delete a petrol split.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  SELECT * INTO v_existing
  FROM public.petrol_splits
  WHERE id = p_petrol_split_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Petrol split not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  PERFORM 1
  FROM public.expenses
  WHERE id = v_existing.petrol_expense_id AND user_id = v_user_id
  FOR UPDATE;

  IF EXISTS (
    SELECT 1
    FROM public.debt_offsets dof
    JOIN public.debt_items di ON di.id = dof.cleared_debt_item_id
    WHERE dof.user_id = v_user_id
      AND di.user_id = v_user_id
      AND di.source_type = 'petrol_split'
      AND di.source_id = p_petrol_split_id
  ) THEN
    RAISE EXCEPTION 'OFFSET_DEBT_LOCKED: Edit or delete the linked "Someone paid for me" entry first.'
      USING ERRCODE = 'P0001', HINT = 'OFFSET_DEBT_LOCKED';
  END IF;

  SELECT COALESCE(SUM(dr.amount_cents), 0)::BIGINT
    INTO v_reversed_repayments_cents
  FROM public.debt_repayments dr
  JOIN public.debt_items di ON di.id = dr.debt_item_id
  WHERE dr.user_id = v_user_id
    AND di.user_id = v_user_id
    AND di.source_type = 'petrol_split'
    AND di.source_id = p_petrol_split_id;

  DELETE FROM public.account_ledger_entries ale
  WHERE ale.user_id = v_user_id
    AND ale.source_type = 'debt_repayment'
    AND ale.source_id IN (
      SELECT dr.id
      FROM public.debt_repayments dr
      JOIN public.debt_items di ON di.id = dr.debt_item_id
      WHERE dr.user_id = v_user_id
        AND di.user_id = v_user_id
        AND di.source_type = 'petrol_split'
        AND di.source_id = p_petrol_split_id
    );

  DELETE FROM public.debt_items
  WHERE user_id = v_user_id
    AND source_type = 'petrol_split'
    AND source_id = p_petrol_split_id;

  DELETE FROM public.petrol_splits
  WHERE id = p_petrol_split_id AND user_id = v_user_id;

  SELECT COALESCE(SUM(di.original_amount_cents), 0)::BIGINT
    INTO v_remaining_splits_cents
  FROM public.debt_items di
  WHERE di.user_id = v_user_id
    AND di.linked_expense_id = v_existing.petrol_expense_id
    AND di.source_type = 'petrol_split';

  UPDATE public.expenses
  SET user_share_cents = total_amount_cents - v_remaining_splits_cents,
      updated_at = now()
  WHERE id = v_existing.petrol_expense_id AND user_id = v_user_id
  RETURNING user_share_cents INTO v_new_user_share_cents;

  RETURN jsonb_build_object(
    'deleted_petrol_split_id', p_petrol_split_id,
    'petrol_expense_id', v_existing.petrol_expense_id,
    'reversed_repayments_cents', v_reversed_repayments_cents,
    'petrol_expense_user_share_cents', v_new_user_share_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_delete_petrol_split(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_delete_petrol_split(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. rpc_record_debt_repayment(p_debt_item_id, p_account_id, p_amount_cents)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_record_debt_repayment(
  p_debt_item_id UUID,
  p_account_id TEXT,
  p_amount_cents BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_debt public.debt_items%ROWTYPE;
  v_repaid_cents BIGINT;
  v_offset_cents BIGINT;
  v_remaining_cents BIGINT;
  v_repayment_id UUID;
  v_delta_cents BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to record a repayment.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_account_id IS NULL OR p_account_id NOT IN ('aib', 'revolut') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Repayment account must be aib or revolut.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Repayment amount must be greater than zero cents.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  SELECT * INTO v_debt
  FROM public.debt_items
  WHERE id = p_debt_item_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Debt item not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  SELECT COALESCE(SUM(amount_cents), 0)::BIGINT
    INTO v_repaid_cents
  FROM public.debt_repayments
  WHERE user_id = v_user_id AND debt_item_id = p_debt_item_id;

  SELECT COALESCE(SUM(amount_cents), 0)::BIGINT
    INTO v_offset_cents
  FROM public.debt_offsets
  WHERE user_id = v_user_id AND cleared_debt_item_id = p_debt_item_id;

  v_remaining_cents := v_debt.original_amount_cents - v_repaid_cents - v_offset_cents;

  IF p_amount_cents > v_remaining_cents THEN
    RAISE EXCEPTION 'REPAYMENT_EXCEEDS_REMAINING: Repayment amount exceeds remaining unpaid balance.'
      USING ERRCODE = 'P0001', HINT = 'REPAYMENT_EXCEEDS_REMAINING';
  END IF;

  INSERT INTO public.debt_repayments (
    user_id,
    debt_item_id,
    account_id,
    amount_cents
  ) VALUES (
    v_user_id,
    p_debt_item_id,
    p_account_id,
    p_amount_cents
  )
  RETURNING id INTO v_repayment_id;

  v_delta_cents := CASE
    WHEN v_debt.direction = 'owed_to_you' THEN p_amount_cents
    ELSE -p_amount_cents
  END;

  INSERT INTO public.account_ledger_entries (
    user_id,
    account_id,
    delta_cents,
    source_type,
    source_id
  ) VALUES (
    v_user_id,
    p_account_id,
    v_delta_cents,
    'debt_repayment',
    v_repayment_id
  );

  RETURN jsonb_build_object(
    'repayment_id', v_repayment_id,
    'debt_item_id', p_debt_item_id,
    'account_id', p_account_id,
    'amount_cents', p_amount_cents,
    'remaining_cents', (v_remaining_cents - p_amount_cents)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_record_debt_repayment(UUID, TEXT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_record_debt_repayment(UUID, TEXT, BIGINT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. rpc_mark_all_paid_for_person(p_person_id, p_direction, p_account_id)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_mark_all_paid_for_person(
  p_person_id UUID,
  p_direction TEXT,
  p_account_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_batch_id UUID := gen_random_uuid();
  v_debt RECORD;
  v_repaid_cents BIGINT;
  v_offset_cents BIGINT;
  v_remaining_cents BIGINT;
  v_repayment_id UUID;
  v_delta_cents BIGINT;
  v_items_settled BIGINT := 0;
  v_total_settled_cents BIGINT := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to settle debts.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_direction IS NULL OR p_direction NOT IN ('owed_to_you', 'you_owe') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Direction must be owed_to_you or you_owe.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_account_id IS NULL OR p_account_id NOT IN ('aib', 'revolut') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Settlement account must be aib or revolut.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.people WHERE id = p_person_id AND user_id = v_user_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Person not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  FOR v_debt IN
    SELECT id, original_amount_cents
    FROM public.debt_items
    WHERE user_id = v_user_id
      AND person_id = p_person_id
      AND direction = p_direction
    ORDER BY date ASC, created_at ASC, id ASC
    FOR UPDATE
  LOOP
    SELECT COALESCE(SUM(amount_cents), 0)::BIGINT
      INTO v_repaid_cents
    FROM public.debt_repayments
    WHERE user_id = v_user_id AND debt_item_id = v_debt.id;

    SELECT COALESCE(SUM(amount_cents), 0)::BIGINT
      INTO v_offset_cents
    FROM public.debt_offsets
    WHERE user_id = v_user_id AND cleared_debt_item_id = v_debt.id;

    v_remaining_cents := v_debt.original_amount_cents - v_repaid_cents - v_offset_cents;

    IF v_remaining_cents > 0 THEN
      INSERT INTO public.debt_repayments (
        user_id,
        debt_item_id,
        account_id,
        amount_cents,
        repayment_batch_id
      ) VALUES (
        v_user_id,
        v_debt.id,
        p_account_id,
        v_remaining_cents,
        v_batch_id
      )
      RETURNING id INTO v_repayment_id;

      v_delta_cents := CASE
        WHEN p_direction = 'owed_to_you' THEN v_remaining_cents
        ELSE -v_remaining_cents
      END;

      INSERT INTO public.account_ledger_entries (
        user_id,
        account_id,
        delta_cents,
        source_type,
        source_id
      ) VALUES (
        v_user_id,
        p_account_id,
        v_delta_cents,
        'debt_repayment',
        v_repayment_id
      );

      v_items_settled := v_items_settled + 1;
      v_total_settled_cents := v_total_settled_cents + v_remaining_cents;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'repayment_batch_id', CASE WHEN v_items_settled > 0 THEN v_batch_id ELSE NULL END,
    'items_settled', v_items_settled,
    'total_settled_cents', v_total_settled_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_mark_all_paid_for_person(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_mark_all_paid_for_person(UUID, TEXT, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. rpc_undo_debt_repayment(p_repayment_id)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_undo_debt_repayment(
  p_repayment_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.debt_repayments%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to undo a repayment.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  SELECT * INTO v_existing
  FROM public.debt_repayments
  WHERE id = p_repayment_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Debt repayment not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  DELETE FROM public.account_ledger_entries
  WHERE user_id = v_user_id
    AND source_type = 'debt_repayment'
    AND source_id = p_repayment_id;

  DELETE FROM public.debt_repayments
  WHERE id = p_repayment_id AND user_id = v_user_id;

  RETURN jsonb_build_object(
    'undone_repayment_id', p_repayment_id,
    'debt_item_id', v_existing.debt_item_id,
    'account_id', v_existing.account_id,
    'amount_cents', v_existing.amount_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_undo_debt_repayment(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_undo_debt_repayment(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. rpc_upsert_manual_debt(...) & 10. rpc_delete_manual_debt(p_debt_item_id)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_upsert_manual_debt(
  p_person_id UUID,
  p_direction TEXT,
  p_description TEXT,
  p_date DATE,
  p_amount_cents BIGINT,
  p_debt_item_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.debt_items%ROWTYPE;
  v_clean_description TEXT := btrim(COALESCE(p_description, ''));
  v_debt_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to save a manual debt.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_direction IS NULL OR p_direction NOT IN ('owed_to_you', 'you_owe') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Direction must be owed_to_you or you_owe.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF v_clean_description = '' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Description is required for manual debt.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Date is required for manual debt.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Amount must be greater than zero cents.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.people WHERE id = p_person_id AND user_id = v_user_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Person not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  IF p_debt_item_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.debt_items
    WHERE id = p_debt_item_id AND user_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Debt item not found.'
        USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
    END IF;

    IF v_existing.source_type <> 'manual' THEN
      RAISE EXCEPTION 'VALIDATION_ERROR: Only manual debt items can be edited here.'
        USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.debt_repayments
      WHERE user_id = v_user_id AND debt_item_id = p_debt_item_id
    ) THEN
      RAISE EXCEPTION 'REPAID_SHARE_LOCKED: Mark repaid amounts as unpaid before editing.'
        USING ERRCODE = 'P0001', HINT = 'REPAID_SHARE_LOCKED';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.debt_offsets
      WHERE user_id = v_user_id AND cleared_debt_item_id = p_debt_item_id
    ) THEN
      RAISE EXCEPTION 'OFFSET_DEBT_LOCKED: Edit or delete the linked "Someone paid for me" entry first.'
        USING ERRCODE = 'P0001', HINT = 'OFFSET_DEBT_LOCKED';
    END IF;

    UPDATE public.debt_items
    SET person_id = p_person_id,
        direction = p_direction,
        description = v_clean_description,
        date = p_date,
        original_amount_cents = p_amount_cents,
        updated_at = now()
    WHERE id = p_debt_item_id AND user_id = v_user_id;

    v_debt_id := p_debt_item_id;
  ELSE
    INSERT INTO public.debt_items (
      user_id,
      person_id,
      direction,
      source_type,
      source_id,
      linked_expense_id,
      description,
      date,
      original_amount_cents
    ) VALUES (
      v_user_id,
      p_person_id,
      p_direction,
      'manual',
      NULL,
      NULL,
      v_clean_description,
      p_date,
      p_amount_cents
    )
    RETURNING id INTO v_debt_id;
  END IF;

  RETURN jsonb_build_object(
    'debt_item_id', v_debt_id,
    'direction', p_direction,
    'original_amount_cents', p_amount_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_upsert_manual_debt(UUID, TEXT, TEXT, DATE, BIGINT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_manual_debt(UUID, TEXT, TEXT, DATE, BIGINT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_delete_manual_debt(
  p_debt_item_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.debt_items%ROWTYPE;
  v_reversed_repayments_cents BIGINT := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to delete a manual debt.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  SELECT * INTO v_existing
  FROM public.debt_items
  WHERE id = p_debt_item_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Debt item not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  IF v_existing.source_type <> 'manual' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Only manual debt items can be deleted here.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.debt_offsets
    WHERE user_id = v_user_id AND cleared_debt_item_id = p_debt_item_id
  ) THEN
    RAISE EXCEPTION 'OFFSET_DEBT_LOCKED: Edit or delete the linked "Someone paid for me" entry first.'
      USING ERRCODE = 'P0001', HINT = 'OFFSET_DEBT_LOCKED';
  END IF;

  SELECT COALESCE(SUM(amount_cents), 0)::BIGINT
    INTO v_reversed_repayments_cents
  FROM public.debt_repayments
  WHERE user_id = v_user_id AND debt_item_id = p_debt_item_id;

  DELETE FROM public.account_ledger_entries ale
  WHERE ale.user_id = v_user_id
    AND ale.source_type = 'debt_repayment'
    AND ale.source_id IN (
      SELECT dr.id
      FROM public.debt_repayments dr
      WHERE dr.user_id = v_user_id AND dr.debt_item_id = p_debt_item_id
    );

  DELETE FROM public.debt_items
  WHERE id = p_debt_item_id AND user_id = v_user_id;

  RETURN jsonb_build_object(
    'deleted_debt_item_id', p_debt_item_id,
    'reversed_repayments_cents', v_reversed_repayments_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_delete_manual_debt(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_delete_manual_debt(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 11. rpc_upsert_salary(...) & 12. rpc_delete_salary(p_salary_id)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_upsert_salary(
  p_date DATE,
  p_amount_cents BIGINT,
  p_revolut_transfer_cents BIGINT DEFAULT 0,
  p_salary_id UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_salary_id UUID;
  v_move_cents BIGINT := COALESCE(p_revolut_transfer_cents, 0);
  v_clean_note TEXT := NULLIF(btrim(p_note), '');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to log salary.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Salary date is required.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Salary amount must be greater than zero cents.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF v_move_cents < 0 OR v_move_cents > p_amount_cents THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Revolut transfer must be between 0 and salary amount.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_salary_id IS NOT NULL THEN
    PERFORM 1 FROM public.salary_entries WHERE id = p_salary_id AND user_id = v_user_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Salary entry not found.'
        USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
    END IF;

    DELETE FROM public.account_ledger_entries
    WHERE user_id = v_user_id
      AND source_type IN ('salary', 'salary_revolut_move')
      AND source_id = p_salary_id;

    UPDATE public.salary_entries
    SET date = p_date,
        amount_cents = p_amount_cents,
        revolut_transfer_cents = v_move_cents,
        note = v_clean_note,
        updated_at = now()
    WHERE id = p_salary_id AND user_id = v_user_id;

    v_salary_id := p_salary_id;
  ELSE
    INSERT INTO public.salary_entries (
      user_id,
      date,
      amount_cents,
      revolut_transfer_cents,
      note
    ) VALUES (
      v_user_id,
      p_date,
      p_amount_cents,
      v_move_cents,
      v_clean_note
    )
    RETURNING id INTO v_salary_id;
  END IF;

  INSERT INTO public.account_ledger_entries (
    user_id, account_id, delta_cents, source_type, source_id
  ) VALUES (
    v_user_id, 'aib', p_amount_cents, 'salary', v_salary_id
  );

  IF v_move_cents > 0 THEN
    INSERT INTO public.account_ledger_entries (
      user_id, account_id, delta_cents, source_type, source_id
    ) VALUES
      (v_user_id, 'aib', -v_move_cents, 'salary_revolut_move', v_salary_id),
      (v_user_id, 'revolut', v_move_cents, 'salary_revolut_move', v_salary_id);
  END IF;

  RETURN jsonb_build_object(
    'salary_id', v_salary_id,
    'amount_cents', p_amount_cents,
    'revolut_transfer_cents', v_move_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_upsert_salary(DATE, BIGINT, BIGINT, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_salary(DATE, BIGINT, BIGINT, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_delete_salary(
  p_salary_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to delete salary.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  PERFORM 1 FROM public.salary_entries WHERE id = p_salary_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Salary entry not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  DELETE FROM public.account_ledger_entries
  WHERE user_id = v_user_id
    AND source_type IN ('salary', 'salary_revolut_move')
    AND source_id = p_salary_id;

  DELETE FROM public.salary_entries
  WHERE id = p_salary_id AND user_id = v_user_id;

  RETURN jsonb_build_object('deleted_salary_id', p_salary_id);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_delete_salary(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_delete_salary(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 13. rpc_upsert_transfer(...) & 14. rpc_delete_transfer(p_transfer_id)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_upsert_transfer(
  p_from_account_id TEXT,
  p_to_account_id TEXT,
  p_amount_cents BIGINT,
  p_date DATE,
  p_transfer_id UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_transfer_id UUID;
  v_clean_note TEXT := NULLIF(btrim(p_note), '');
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to save a transfer.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_from_account_id IS NULL OR p_from_account_id NOT IN ('aib', 'revolut')
     OR p_to_account_id IS NULL OR p_to_account_id NOT IN ('aib', 'revolut') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Transfer accounts must be aib or revolut.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_from_account_id = p_to_account_id THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Transfer source and destination accounts must differ.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Transfer amount must be greater than zero cents.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Transfer date is required.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_transfer_id IS NOT NULL THEN
    PERFORM 1 FROM public.account_transfers WHERE id = p_transfer_id AND user_id = v_user_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Transfer not found.'
        USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
    END IF;

    DELETE FROM public.account_ledger_entries
    WHERE user_id = v_user_id
      AND source_type = 'transfer'
      AND source_id = p_transfer_id;

    UPDATE public.account_transfers
    SET from_account_id = p_from_account_id,
        to_account_id = p_to_account_id,
        amount_cents = p_amount_cents,
        date = p_date,
        note = v_clean_note,
        updated_at = now()
    WHERE id = p_transfer_id AND user_id = v_user_id;

    v_transfer_id := p_transfer_id;
  ELSE
    INSERT INTO public.account_transfers (
      user_id,
      from_account_id,
      to_account_id,
      amount_cents,
      date,
      note
    ) VALUES (
      v_user_id,
      p_from_account_id,
      p_to_account_id,
      p_amount_cents,
      p_date,
      v_clean_note
    )
    RETURNING id INTO v_transfer_id;
  END IF;

  INSERT INTO public.account_ledger_entries (
    user_id, account_id, delta_cents, source_type, source_id
  ) VALUES
    (v_user_id, p_from_account_id, -p_amount_cents, 'transfer', v_transfer_id),
    (v_user_id, p_to_account_id, p_amount_cents, 'transfer', v_transfer_id);

  RETURN jsonb_build_object(
    'transfer_id', v_transfer_id,
    'from_account_id', p_from_account_id,
    'to_account_id', p_to_account_id,
    'amount_cents', p_amount_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_upsert_transfer(TEXT, TEXT, BIGINT, DATE, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_transfer(TEXT, TEXT, BIGINT, DATE, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_delete_transfer(
  p_transfer_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to delete a transfer.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  PERFORM 1 FROM public.account_transfers WHERE id = p_transfer_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Transfer not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  DELETE FROM public.account_ledger_entries
  WHERE user_id = v_user_id
    AND source_type = 'transfer'
    AND source_id = p_transfer_id;

  DELETE FROM public.account_transfers
  WHERE id = p_transfer_id AND user_id = v_user_id;

  RETURN jsonb_build_object('deleted_transfer_id', p_transfer_id);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_delete_transfer(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_delete_transfer(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 15. rpc_upsert_savings_entry(...) & 16. rpc_delete_savings_entry(p_entry_id)
--     Opening entries never link to an account. Deposits/withdrawals only
--     affect account_ledger_entries when linked_account_id IS NOT NULL.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_upsert_savings_entry(
  p_entry_type TEXT,
  p_amount_cents BIGINT,
  p_date DATE,
  p_entry_id UUID DEFAULT NULL,
  p_linked_account_id TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_entry_id UUID;
  v_clean_note TEXT := NULLIF(btrim(p_note), '');
  v_delta_cents BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to save a savings entry.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_entry_type IS NULL OR p_entry_type NOT IN ('opening', 'deposit', 'withdrawal') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Savings entry type must be opening, deposit, or withdrawal.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Savings amount must be greater than zero cents.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Savings date is required.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_entry_type = 'opening' AND p_linked_account_id IS NOT NULL THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Opening savings entries must not link to an account.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_linked_account_id IS NOT NULL AND p_linked_account_id NOT IN ('aib', 'revolut') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR: Linked account must be aib or revolut.'
      USING ERRCODE = 'P0001', HINT = 'VALIDATION_ERROR';
  END IF;

  IF p_entry_id IS NOT NULL THEN
    PERFORM 1 FROM public.savings_entries WHERE id = p_entry_id AND user_id = v_user_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'NOT_FOUND: Savings entry not found.'
        USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
    END IF;

    DELETE FROM public.account_ledger_entries
    WHERE user_id = v_user_id
      AND source_type = 'savings'
      AND source_id = p_entry_id;

    UPDATE public.savings_entries
    SET entry_type = p_entry_type,
        amount_cents = p_amount_cents,
        linked_account_id = p_linked_account_id,
        date = p_date,
        note = v_clean_note,
        updated_at = now()
    WHERE id = p_entry_id AND user_id = v_user_id;

    v_entry_id := p_entry_id;
  ELSE
    INSERT INTO public.savings_entries (
      user_id,
      entry_type,
      amount_cents,
      linked_account_id,
      date,
      note
    ) VALUES (
      v_user_id,
      p_entry_type,
      p_amount_cents,
      p_linked_account_id,
      p_date,
      v_clean_note
    )
    RETURNING id INTO v_entry_id;
  END IF;

  IF p_linked_account_id IS NOT NULL THEN
    v_delta_cents := CASE
      WHEN p_entry_type = 'deposit' THEN -p_amount_cents
      ELSE p_amount_cents
    END;

    INSERT INTO public.account_ledger_entries (
      user_id, account_id, delta_cents, source_type, source_id
    ) VALUES (
      v_user_id, p_linked_account_id, v_delta_cents, 'savings', v_entry_id
    );
  END IF;

  RETURN jsonb_build_object(
    'entry_id', v_entry_id,
    'entry_type', p_entry_type,
    'amount_cents', p_amount_cents,
    'linked_account_id', p_linked_account_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_upsert_savings_entry(TEXT, BIGINT, DATE, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_savings_entry(TEXT, BIGINT, DATE, UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.rpc_delete_savings_entry(
  p_entry_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED: Must be authenticated to delete a savings entry.'
      USING ERRCODE = 'P0001', HINT = 'AUTHENTICATION_REQUIRED';
  END IF;

  PERFORM 1 FROM public.savings_entries WHERE id = p_entry_id AND user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Savings entry not found.'
      USING ERRCODE = 'P0001', HINT = 'NOT_FOUND';
  END IF;

  DELETE FROM public.account_ledger_entries
  WHERE user_id = v_user_id
    AND source_type = 'savings'
    AND source_id = p_entry_id;

  DELETE FROM public.savings_entries
  WHERE id = p_entry_id AND user_id = v_user_id;

  RETURN jsonb_build_object('deleted_entry_id', p_entry_id);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_delete_savings_entry(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_delete_savings_entry(UUID) TO authenticated;
