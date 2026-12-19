import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  DeleteExpenseResult,
  DeleteManualDebtResult,
  DeletePetrolSplitResult,
  MarkAllPaidResult,
  RecordDebtRepaymentResult,
  SetAccountBalanceResult,
  UndoDebtRepaymentResult,
  UpsertExpenseResult,
  UpsertManualDebtResult,
  UpsertPetrolSplitResult,
  UpsertSalaryResult,
  UpsertSavingsEntryResult,
  UpsertTransferResult,
} from "@/types/database";

const USER_MELVIN = "11111111-1111-4111-8111-111111111111";
const USER_OTHER = "22222222-2222-4222-8222-222222222222";

const MIGRATION_0001_PATH = path.resolve(
  __dirname,
  "../../supabase/migrations/0001_schema_and_rls.sql",
);
const MIGRATION_0002_PATH = path.resolve(
  __dirname,
  "../../supabase/migrations/0002_financial_rpcs.sql",
);

async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();

  // Minimal Supabase auth & role shim so the verbatim migrations run with real RLS
  await db.exec(`
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (
      id UUID PRIMARY KEY,
      email TEXT UNIQUE
    );
    CREATE OR REPLACE FUNCTION auth.uid()
    RETURNS UUID
    LANGUAGE sql
    STABLE
    AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::UUID;
    $$;
    GRANT USAGE ON SCHEMA public TO authenticated;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;

    INSERT INTO auth.users (id, email) VALUES
      ('${USER_MELVIN}', 'melvin@example.com'),
      ('${USER_OTHER}', 'other@example.com');
  `);

  const migration0001 = readFileSync(MIGRATION_0001_PATH, "utf8").replace(
    /CREATE EXTENSION IF NOT EXISTS pgcrypto;\s*/i,
    "",
  );
  const migration0002 = readFileSync(MIGRATION_0002_PATH, "utf8");

  await db.exec(migration0001);
  await db.exec(migration0002);

  // Grant table DML to authenticated so RLS policies govern access
  await db.exec(`
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
  `);

  return db;
}

async function asUser(db: PGlite, userId: string): Promise<void> {
  await db.exec(`
    SET ROLE authenticated;
    SELECT set_config('request.jwt.claim.sub', '${userId}', false);
  `);
}

async function asAdmin(db: PGlite): Promise<void> {
  await db.exec(`
    RESET ROLE;
    SELECT set_config('request.jwt.claim.sub', '', false);
  `);
}

async function callRpc<T>(
  db: PGlite,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  const result = await db.query<{ result: T }>(sql, params);
  const row = result.rows[0];
  if (!row) {
    throw new Error(`RPC returned no rows for: ${sql}`);
  }
  return row.result;
}

async function expectRpcError(
  promise: Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeDefined();
  const message =
    caught instanceof Error ? caught.message : JSON.stringify(caught);
  const hint =
    typeof caught === "object" && caught !== null && "hint" in caught
      ? String((caught as { hint?: unknown }).hint ?? "")
      : "";
  expect(hint === expectedCode || message.includes(expectedCode)).toBe(true);
}

async function getDerivedBalance(
  db: PGlite,
  accountId: "aib" | "revolut",
): Promise<number> {
  const res = await db.query<{ balance_cents: string | number | bigint }>(
    `
    SELECT (
      a.manual_offset_cents + COALESCE(SUM(ale.delta_cents), 0)
    )::BIGINT AS balance_cents
    FROM public.accounts a
    LEFT JOIN public.account_ledger_entries ale
      ON ale.user_id = a.user_id AND ale.account_id = a.id
    WHERE a.id = $1
    GROUP BY a.user_id, a.id, a.manual_offset_cents
    `,
    [accountId],
  );
  const row = res.rows[0];
  if (!row) throw new Error(`Account ${accountId} not found`);
  return Number(row.balance_cents);
}

async function getCategoryId(db: PGlite, slug: string): Promise<string> {
  const res = await db.query<{ id: string }>(
    `SELECT id FROM public.categories WHERE slug = $1`,
    [slug],
  );
  const row = res.rows[0];
  if (!row) throw new Error(`Category ${slug} not found`);
  return row.id;
}

async function createPerson(db: PGlite, name: string): Promise<string> {
  const res = await db.query<{ id: string }>(
    `INSERT INTO public.people (user_id, name) VALUES (auth.uid(), $1) RETURNING id`,
    [name],
  );
  const row = res.rows[0];
  if (!row) throw new Error(`Failed to create person ${name}`);
  return row.id;
}

async function getDebtRemaining(db: PGlite, debtItemId: string): Promise<number> {
  const res = await db.query<{ remaining_cents: string | number | bigint }>(
    `
    SELECT (
      di.original_amount_cents
      - COALESCE((SELECT SUM(dr.amount_cents) FROM public.debt_repayments dr WHERE dr.debt_item_id = di.id), 0)
      - COALESCE((SELECT SUM(dof.amount_cents) FROM public.debt_offsets dof WHERE dof.cleared_debt_item_id = di.id), 0)
    )::BIGINT AS remaining_cents
    FROM public.debt_items di
    WHERE di.id = $1
    `,
    [debtItemId],
  );
  const row = res.rows[0];
  if (!row) throw new Error(`Debt item ${debtItemId} not found`);
  return Number(row.remaining_cents);
}

async function getMonthlyCategorySpend(
  db: PGlite,
  categorySlug: string,
  yearMonth: string,
): Promise<number> {
  const res = await db.query<{ spend_cents: string | number | bigint }>(
    `
    SELECT COALESCE(SUM(e.user_share_cents), 0)::BIGINT AS spend_cents
    FROM public.expenses e
    JOIN public.categories c ON c.id = e.category_id
    WHERE c.slug = $1
      AND to_char(e.date, 'YYYY-MM') = $2
    `,
    [categorySlug, yearMonth],
  );
  const row = res.rows[0];
  return Number(row?.spend_cents ?? 0);
}

async function getPersonTotalRemaining(
  db: PGlite,
  personId: string,
  direction: "owed_to_you" | "you_owe",
): Promise<number> {
  const res = await db.query<{ total_cents: string | number | bigint }>(
    `
    SELECT COALESCE(SUM(
      di.original_amount_cents
      - COALESCE((SELECT SUM(dr.amount_cents) FROM public.debt_repayments dr WHERE dr.debt_item_id = di.id), 0)
      - COALESCE((SELECT SUM(dof.amount_cents) FROM public.debt_offsets dof WHERE dof.cleared_debt_item_id = di.id), 0)
    ), 0)::BIGINT AS total_cents
    FROM public.debt_items di
    WHERE di.person_id = $1 AND di.direction = $2
    `,
    [personId, direction],
  );
  return Number(res.rows[0]?.total_cents ?? 0);
}

describe("Expensy financial integrity RPC suite (real PostgreSQL via PGlite)", () => {
  let db: PGlite;

  beforeEach(async () => {
    db = await createTestDb();
    await asUser(db, USER_MELVIN);
    await db.query(`SELECT public.rpc_bootstrap_user()`);
  });

  afterEach(async () => {
    await db.close();
  });

  it("bootstraps idempotently with 14 categories totaling €830 and zero invented personal data", async () => {
    // Calling twice must remain idempotent
    await db.query(`SELECT public.rpc_bootstrap_user()`);

    const cats = await db.query<{
      count: string;
      total_cents: string;
      prompt_slugs: string[];
    }>(`
      SELECT
        COUNT(*)::TEXT AS count,
        SUM(planned_amount_cents)::BIGINT::TEXT AS total_cents,
        ARRAY(
          SELECT slug FROM public.categories
          WHERE first_log_plan_prompt_pending = true
          ORDER BY slug
        ) AS prompt_slugs
      FROM public.categories
    `);

    expect(Number(cats.rows[0]?.count)).toBe(14);
    expect(Number(cats.rows[0]?.total_cents)).toBe(83000);
    expect(cats.rows[0]?.prompt_slugs).toEqual(["aib_loan", "car_insurance"]);

    const accounts = await db.query<{
      id: string;
      is_initialized: boolean;
      manual_offset_cents: string;
    }>(`SELECT id, is_initialized, manual_offset_cents FROM public.accounts ORDER BY id`);

    expect(accounts.rows).toEqual([
      { id: "aib", is_initialized: false, manual_offset_cents: 0 },
      { id: "revolut", is_initialized: false, manual_offset_cents: 0 },
    ]);

    const expenseCount = await db.query<{ c: string }>(
      `SELECT COUNT(*)::TEXT AS c FROM public.expenses`,
    );
    const peopleCount = await db.query<{ c: string }>(
      `SELECT COUNT(*)::TEXT AS c FROM public.people`,
    );
    const salaryCount = await db.query<{ c: string }>(
      `SELECT COUNT(*)::TEXT AS c FROM public.salary_entries`,
    );
    expect(Number(expenseCount.rows[0]?.c)).toBe(0);
    expect(Number(peopleCount.rows[0]?.c)).toBe(0);
    expect(Number(salaryCount.rows[0]?.c)).toBe(0);
  });

  it("sets account balances including negative/overdrawn values and preserves derived math on re-entry", async () => {
    const aibRes = await callRpc<SetAccountBalanceResult>(
      db,
      `SELECT public.rpc_set_account_balance('aib', -12345) AS result`,
    );
    expect(aibRes.is_initialized).toBe(true);
    expect(aibRes.balance_cents).toBe(-12345);
    expect(await getDerivedBalance(db, "aib")).toBe(-12345);

    // Log €25.50 expense from AIB
    const groceriesId = await getCategoryId(db, "groceries");
    await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_entry_type => 'standard',
        p_category_id => $1,
        p_date => '2026-12-10',
        p_total_amount_cents => 2550,
        p_user_share_cents => 2550,
        p_account_id => 'aib'
      ) AS result`,
      [groceriesId],
    );
    expect(await getDerivedBalance(db, "aib")).toBe(-14895);

    // Re-enter AIB balance to €500.00; manual_offset adjusts against existing ledger sum (-2550)
    const corrected = await callRpc<SetAccountBalanceResult>(
      db,
      `SELECT public.rpc_set_account_balance('aib', 50000) AS result`,
    );
    expect(corrected.manual_offset_cents).toBe(52550);
    expect(corrected.ledger_sum_cents).toBe(-2550);
    expect(corrected.balance_cents).toBe(50000);
    expect(await getDerivedBalance(db, "aib")).toBe(50000);
  });

  it("handles split expenses (custom, equal, personal_common), account swap on edit, and validation rejections", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 100000) AS result`);
    await callRpc(db, `SELECT public.rpc_set_account_balance('revolut', 50000) AS result`);

    const groceriesId = await getCategoryId(db, "groceries");
    const eatingOutId = await getCategoryId(db, "eating_out");
    const john = await createPerson(db, "John");
    const ayush = await createPerson(db, "Ayush");

    // Personal + Common groceries: €10 personal + €20 common split between Melvin & John => Melvin €20, John €10
    const pcRes = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_entry_type => 'split',
        p_category_id => $1,
        p_date => '2026-12-05',
        p_total_amount_cents => 3000,
        p_user_share_cents => 2000,
        p_account_id => 'aib',
        p_split_mode => 'personal_common',
        p_personal_amount_cents => 1000,
        p_common_amount_cents => 2000,
        p_note => 'Weekly shop',
        p_splits => $2::jsonb
      ) AS result`,
      [groceriesId, JSON.stringify([{ person_id: john, amount_cents: 1000 }])],
    );

    expect(pcRes.user_share_cents).toBe(2000);
    // Account moves by FULL amount (€30), spending counts ONLY Melvin's share (€20)
    expect(await getDerivedBalance(db, "aib")).toBe(97000);
    expect(await getMonthlyCategorySpend(db, "groceries", "2026-12")).toBe(2000);
    expect(await getPersonTotalRemaining(db, john, "owed_to_you")).toBe(1000);

    // Edit split: swap AIB -> Revolut, change to €10.00 equal split 3 ways (Melvin 334, John 333, Ayush 333)
    await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_expense_id => $1,
        p_entry_type => 'split',
        p_category_id => $2,
        p_date => '2026-12-05',
        p_total_amount_cents => 1000,
        p_user_share_cents => 334,
        p_account_id => 'revolut',
        p_split_mode => 'equal',
        p_note => 'Pizza night',
        p_splits => $3::jsonb
      ) AS result`,
      [
        pcRes.expense_id,
        eatingOutId,
        JSON.stringify([
          { person_id: john, amount_cents: 333 },
          { person_id: ayush, amount_cents: 333 },
        ]),
      ],
    );

    expect(await getDerivedBalance(db, "aib")).toBe(100000);
    expect(await getDerivedBalance(db, "revolut")).toBe(49000);
    expect(await getMonthlyCategorySpend(db, "groceries", "2026-12")).toBe(0);
    expect(await getMonthlyCategorySpend(db, "eating_out", "2026-12")).toBe(334);
    expect(await getPersonTotalRemaining(db, john, "owed_to_you")).toBe(333);
    expect(await getPersonTotalRemaining(db, ayush, "owed_to_you")).toBe(333);

    // Reject duplicate person in split
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_expense(
          p_entry_type => 'split',
          p_category_id => $1,
          p_date => '2026-12-06',
          p_total_amount_cents => 1000,
          p_user_share_cents => 400,
          p_account_id => 'aib',
          p_split_mode => 'custom',
          p_splits => $2::jsonb
        ) AS result`,
        [
          eatingOutId,
          JSON.stringify([
            { person_id: john, amount_cents: 300 },
            { person_id: john, amount_cents: 300 },
          ]),
        ],
      ),
      "VALIDATION_ERROR",
    );

    // Reject mismatched split sum
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_expense(
          p_entry_type => 'split',
          p_category_id => $1,
          p_date => '2026-12-06',
          p_total_amount_cents => 1000,
          p_user_share_cents => 500,
          p_account_id => 'aib',
          p_split_mode => 'custom',
          p_splits => $2::jsonb
        ) AS result`,
        [eatingOutId, JSON.stringify([{ person_id: john, amount_cents: 400 }])],
      ),
      "VALIDATION_ERROR",
    );
  });

  it("enforces the confirmed Petrol Split worked example (30 Nov €35 -> 2 Dec John €2 + Ayush €4) with zero double charge and full lock/reversal", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 100000) AS result`);
    await callRpc(db, `SELECT public.rpc_set_account_balance('revolut', 20000) AS result`);

    const petrolId = await getCategoryId(db, "petrol");
    const groceriesId = await getCategoryId(db, "groceries");
    const john = await createPerson(db, "John");
    const ayush = await createPerson(db, "Ayush");

    // Step 1: 30 Nov buy €35 petrol from AIB
    const petrolExp = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_entry_type => 'standard',
        p_category_id => $1,
        p_date => '2026-11-30',
        p_total_amount_cents => 3500,
        p_user_share_cents => 3500,
        p_account_id => 'aib',
        p_note => 'Circle K fill-up'
      ) AS result`,
      [petrolId],
    );
    expect(await getDerivedBalance(db, "aib")).toBe(96500);
    expect(await getMonthlyCategorySpend(db, "petrol", "2026-11")).toBe(3500);
    expect(await getMonthlyCategorySpend(db, "petrol", "2026-12")).toBe(0);

    // Step 2: 2 Dec log petrol split linked to 30 Nov fill-up: John €2, Ayush €4
    const splitRes = await callRpc<UpsertPetrolSplitResult>(
      db,
      `SELECT public.rpc_upsert_petrol_split(
        p_petrol_expense_id => $1,
        p_date => '2026-12-02',
        p_note => 'Drive to Galway',
        p_splits => $2::jsonb
      ) AS result`,
      [
        petrolExp.expense_id,
        JSON.stringify([
          { person_id: john, amount_cents: 200 },
          { person_id: ayush, amount_cents: 400 },
        ]),
      ],
    );

    expect(splitRes.split_total_cents).toBe(600);
    expect(splitRes.petrol_expense_user_share_cents).toBe(2900);
    // November drops to €29, December stays €0, AIB is NOT charged again
    expect(await getMonthlyCategorySpend(db, "petrol", "2026-11")).toBe(2900);
    expect(await getMonthlyCategorySpend(db, "petrol", "2026-12")).toBe(0);
    expect(await getDerivedBalance(db, "aib")).toBe(96500);
    expect(await getDerivedBalance(db, "revolut")).toBe(20000);
    expect(await getPersonTotalRemaining(db, john, "owed_to_you")).toBe(200);
    expect(await getPersonTotalRemaining(db, ayush, "owed_to_you")).toBe(400);

    // Reject petrol split that would exceed parent €35 fill-up (6 + 30 = 36 > 35)
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_petrol_split(
          p_petrol_expense_id => $1,
          p_date => '2026-12-03',
          p_splits => $2::jsonb
        ) AS result`,
        [petrolExp.expense_id, JSON.stringify([{ person_id: john, amount_cents: 3000 }])],
      ),
      "PETROL_SPLITS_EXCEED_TOTAL",
    );

    // Editing parent petrol expense total (€35 -> €40) recomputes user_share_cents (€40 - €6 = €34)
    const editedParent = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_expense_id => $1,
        p_entry_type => 'standard',
        p_category_id => $2,
        p_date => '2026-11-30',
        p_total_amount_cents => 4000,
        p_user_share_cents => 4000,
        p_account_id => 'aib',
        p_note => 'Circle K fill-up adjusted'
      ) AS result`,
      [petrolExp.expense_id, petrolId],
    );
    expect(editedParent.user_share_cents).toBe(3400);
    expect(await getMonthlyCategorySpend(db, "petrol", "2026-11")).toBe(3400);
    expect(await getDerivedBalance(db, "aib")).toBe(96000);

    // Reject lowering parent below attached splits (€5 < €6)
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_expense(
          p_expense_id => $1,
          p_entry_type => 'standard',
          p_category_id => $2,
          p_date => '2026-11-30',
          p_total_amount_cents => 500,
          p_user_share_cents => 500,
          p_account_id => 'aib'
        ) AS result`,
        [petrolExp.expense_id, petrolId],
      ),
      "PETROL_SPLITS_EXCEED_TOTAL",
    );

    // Reject changing category of parent petrol expense while splits exist
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_expense(
          p_expense_id => $1,
          p_entry_type => 'standard',
          p_category_id => $2,
          p_date => '2026-11-30',
          p_total_amount_cents => 4000,
          p_user_share_cents => 4000,
          p_account_id => 'aib'
        ) AS result`,
        [petrolExp.expense_id, groceriesId],
      ),
      "PETROL_EXPENSE_HAS_SPLITS",
    );

    // John repays €2 into Revolut -> both petrol split AND parent petrol expense edits are locked
    const johnDebtRes = await db.query<{ id: string }>(
      `SELECT id FROM public.debt_items WHERE person_id = $1 AND source_type = 'petrol_split'`,
      [john],
    );
    const johnDebtId = johnDebtRes.rows[0]?.id;
    expect(johnDebtId).toBeDefined();

    await callRpc<RecordDebtRepaymentResult>(
      db,
      `SELECT public.rpc_record_debt_repayment($1, 'revolut', 200) AS result`,
      [johnDebtId],
    );
    expect(await getDerivedBalance(db, "revolut")).toBe(20200);

    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_petrol_split(
          p_petrol_split_id => $1,
          p_petrol_expense_id => $2,
          p_date => '2026-12-02',
          p_splits => $3::jsonb
        ) AS result`,
        [
          splitRes.petrol_split_id,
          petrolExp.expense_id,
          JSON.stringify([{ person_id: john, amount_cents: 300 }]),
        ],
      ),
      "REPAID_SHARE_LOCKED",
    );

    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_expense(
          p_expense_id => $1,
          p_entry_type => 'standard',
          p_category_id => $2,
          p_date => '2026-11-30',
          p_total_amount_cents => 4500,
          p_user_share_cents => 4500,
          p_account_id => 'aib'
        ) AS result`,
        [petrolExp.expense_id, petrolId],
      ),
      "REPAID_SHARE_LOCKED",
    );

    // Deleting the parent Petrol expense reverses BOTH the €40 AIB charge AND John's €2 Revolut repayment
    const delParent = await callRpc<DeleteExpenseResult>(
      db,
      `SELECT public.rpc_delete_expense($1) AS result`,
      [petrolExp.expense_id],
    );
    expect(delParent.reversed_repayments_count).toBe(1);
    expect(delParent.reversed_repayments_cents).toBe(200);
    expect(await getDerivedBalance(db, "aib")).toBe(100000);
    expect(await getDerivedBalance(db, "revolut")).toBe(20000);
    expect(await getMonthlyCategorySpend(db, "petrol", "2026-11")).toBe(0);
    expect(await getPersonTotalRemaining(db, john, "owed_to_you")).toBe(0);
    expect(await getPersonTotalRemaining(db, ayush, "owed_to_you")).toBe(0);
  });

  it("reverses repayments and restores parent petrol share when deleting a petrol split directly", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 50000) AS result`);
    await callRpc(db, `SELECT public.rpc_set_account_balance('revolut', 10000) AS result`);

    const petrolId = await getCategoryId(db, "petrol");
    const john = await createPerson(db, "John");

    const petrolExp = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_entry_type => 'standard',
        p_category_id => $1,
        p_date => '2026-12-01',
        p_total_amount_cents => 5000,
        p_user_share_cents => 5000,
        p_account_id => 'aib'
      ) AS result`,
      [petrolId],
    );

    const splitRes = await callRpc<UpsertPetrolSplitResult>(
      db,
      `SELECT public.rpc_upsert_petrol_split(
        p_petrol_expense_id => $1,
        p_date => '2026-12-02',
        p_splits => $2::jsonb
      ) AS result`,
      [petrolExp.expense_id, JSON.stringify([{ person_id: john, amount_cents: 1500 }])],
    );
    expect(await getMonthlyCategorySpend(db, "petrol", "2026-12")).toBe(3500);

    const johnDebt = await db.query<{ id: string }>(
      `SELECT id FROM public.debt_items WHERE source_type = 'petrol_split' AND source_id = $1`,
      [splitRes.petrol_split_id],
    );
    await callRpc(
      db,
      `SELECT public.rpc_record_debt_repayment($1, 'revolut', 1500) AS result`,
      [johnDebt.rows[0]?.id],
    );
    expect(await getDerivedBalance(db, "revolut")).toBe(11500);

    const delSplit = await callRpc<DeletePetrolSplitResult>(
      db,
      `SELECT public.rpc_delete_petrol_split($1) AS result`,
      [splitRes.petrol_split_id],
    );
    expect(delSplit.reversed_repayments_cents).toBe(1500);
    expect(delSplit.petrol_expense_user_share_cents).toBe(5000);
    expect(await getDerivedBalance(db, "revolut")).toBe(10000);
    expect(await getDerivedBalance(db, "aib")).toBe(45000);
    expect(await getMonthlyCategorySpend(db, "petrol", "2026-12")).toBe(5000);
  });

  it("enforces 'Someone paid for me' worked example, FIFO partial clearance, OFFSET_DEBT_LOCKED, repaid overflow lock, and full delete restoration", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 80000) AS result`);
    await callRpc(db, `SELECT public.rpc_set_account_balance('revolut', 20000) AS result`);

    const groceriesId = await getCategoryId(db, "groceries");
    const ayush = await createPerson(db, "Ayush");

    // Seed two owed_to_you manual debts to verify FIFO ordering:
    // Oldest: €6.00 on 2026-11-01; Newer: €4.00 on 2026-11-15 (total €10.00)
    const debtOld = await callRpc<UpsertManualDebtResult>(
      db,
      `SELECT public.rpc_upsert_manual_debt($1, 'owed_to_you', 'Coffee', '2026-11-01', 600) AS result`,
      [ayush],
    );
    const debtNew = await callRpc<UpsertManualDebtResult>(
      db,
      `SELECT public.rpc_upsert_manual_debt($1, 'owed_to_you', 'Bus ticket', '2026-11-15', 400) AS result`,
      [ayush],
    );

    // Ayush pays €15.00 groceries for Melvin
    const pfm = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_entry_type => 'paid_for_me',
        p_category_id => $1,
        p_date => '2026-12-04',
        p_total_amount_cents => 1500,
        p_user_share_cents => 1500,
        p_paid_by_person_id => $2,
        p_note => 'Aldi run'
      ) AS result`,
      [groceriesId, ayush],
    );

    expect(pfm.cleared_cents).toBe(1000);
    expect(pfm.overflow_cents).toBe(500);
    expect(await getMonthlyCategorySpend(db, "groceries", "2026-12")).toBe(1500);
    expect(await getDebtRemaining(db, debtOld.debt_item_id)).toBe(0);
    expect(await getDebtRemaining(db, debtNew.debt_item_id)).toBe(0);
    expect(await getPersonTotalRemaining(db, ayush, "owed_to_you")).toBe(0);
    expect(await getPersonTotalRemaining(db, ayush, "you_owe")).toBe(500);
    // Zero account movement
    expect(await getDerivedBalance(db, "aib")).toBe(80000);
    expect(await getDerivedBalance(db, "revolut")).toBe(20000);

    // Editing or deleting an offset-cleared debt must fail with OFFSET_DEBT_LOCKED
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_manual_debt(
          p_debt_item_id => $1,
          p_person_id => $2,
          p_direction => 'owed_to_you',
          p_description => 'Coffee edited',
          p_date => '2026-11-01',
          p_amount_cents => 700
        ) AS result`,
        [debtOld.debt_item_id, ayush],
      ),
      "OFFSET_DEBT_LOCKED",
    );
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_delete_manual_debt($1) AS result`,
        [debtOld.debt_item_id],
      ),
      "OFFSET_DEBT_LOCKED",
    );

    // Editing €15 -> €8 while overflow is UNPAID restores €4 debtNew and leaves €2 remaining on debtNew (8 - 6 = 2)
    const editedPfm = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_expense_id => $1,
        p_entry_type => 'paid_for_me',
        p_category_id => $2,
        p_date => '2026-12-04',
        p_total_amount_cents => 800,
        p_user_share_cents => 800,
        p_paid_by_person_id => $3
      ) AS result`,
      [pfm.expense_id, groceriesId, ayush],
    );
    expect(editedPfm.cleared_cents).toBe(800);
    expect(editedPfm.overflow_cents).toBe(0);
    expect(await getDebtRemaining(db, debtOld.debt_item_id)).toBe(0);
    expect(await getDebtRemaining(db, debtNew.debt_item_id)).toBe(200);
    expect(await getPersonTotalRemaining(db, ayush, "you_owe")).toBe(0);

    // Edit back up to €15 -> €5 overflow in you_owe
    await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_expense_id => $1,
        p_entry_type => 'paid_for_me',
        p_category_id => $2,
        p_date => '2026-12-04',
        p_total_amount_cents => 1500,
        p_user_share_cents => 1500,
        p_paid_by_person_id => $3
      ) AS result`,
      [pfm.expense_id, groceriesId, ayush],
    );

    // Repay €5 overflow from Revolut -> edit must lock with REPAID_SHARE_LOCKED
    const overflowDebt = await db.query<{ id: string }>(
      `SELECT id FROM public.debt_items WHERE linked_expense_id = $1 AND source_type = 'paid_for_me_overflow'`,
      [pfm.expense_id],
    );
    const overflowDebtId = overflowDebt.rows[0]?.id;
    expect(overflowDebtId).toBeDefined();

    await callRpc(
      db,
      `SELECT public.rpc_record_debt_repayment($1, 'revolut', 500) AS result`,
      [overflowDebtId],
    );
    expect(await getDerivedBalance(db, "revolut")).toBe(19500);

    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_expense(
          p_expense_id => $1,
          p_entry_type => 'paid_for_me',
          p_category_id => $2,
          p_date => '2026-12-04',
          p_total_amount_cents => 1600,
          p_user_share_cents => 1600,
          p_paid_by_person_id => $3
        ) AS result`,
        [pfm.expense_id, groceriesId, ayush],
      ),
      "REPAID_SHARE_LOCKED",
    );

    // Deleting the paid_for_me expense refunds €5 to Revolut, removes you_owe entry, restores €10 owed_to_you!
    const delPfm = await callRpc<DeleteExpenseResult>(
      db,
      `SELECT public.rpc_delete_expense($1) AS result`,
      [pfm.expense_id],
    );
    expect(delPfm.reversed_repayments_cents).toBe(500);
    expect(delPfm.restored_offsets_cents).toBe(1000);
    expect(await getDerivedBalance(db, "revolut")).toBe(20000);
    expect(await getDerivedBalance(db, "aib")).toBe(80000);
    expect(await getMonthlyCategorySpend(db, "groceries", "2026-12")).toBe(0);
    expect(await getDebtRemaining(db, debtOld.debt_item_id)).toBe(600);
    expect(await getDebtRemaining(db, debtNew.debt_item_id)).toBe(400);
    expect(await getPersonTotalRemaining(db, ayush, "you_owe")).toBe(0);
  });

  it("handles repayments (partial, overpayment rejection, mark-all batch, undo) and manual debt lock/reversal", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 10000) AS result`);
    await callRpc(db, `SELECT public.rpc_set_account_balance('revolut', 5000) AS result`);

    const sam = await createPerson(db, "Sam");
    const m1 = await callRpc<UpsertManualDebtResult>(
      db,
      `SELECT public.rpc_upsert_manual_debt($1, 'owed_to_you', 'Old loan 1', '2026-10-01', 1000) AS result`,
      [sam],
    );
    await callRpc<UpsertManualDebtResult>(
      db,
      `SELECT public.rpc_upsert_manual_debt($1, 'owed_to_you', 'Old loan 2', '2026-10-15', 700) AS result`,
      [sam],
    );

    // Partial repayment €4 into AIB
    const partial = await callRpc<RecordDebtRepaymentResult>(
      db,
      `SELECT public.rpc_record_debt_repayment($1, 'aib', 400) AS result`,
      [m1.debt_item_id],
    );
    expect(partial.remaining_cents).toBe(600);
    expect(await getDerivedBalance(db, "aib")).toBe(10400);

    // Reject overpayment (€6.01 > €6.00)
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_record_debt_repayment($1, 'aib', 601) AS result`,
        [m1.debt_item_id],
      ),
      "REPAYMENT_EXCEEDS_REMAINING",
    );

    // Lock manual debt edit while partially repaid
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_manual_debt(
          p_debt_item_id => $1,
          p_person_id => $2,
          p_direction => 'owed_to_you',
          p_description => 'Changed',
          p_date => '2026-10-01',
          p_amount_cents => 1200
        ) AS result`,
        [m1.debt_item_id, sam],
      ),
      "REPAID_SHARE_LOCKED",
    );

    // Undo partial repayment -> restores €10 remaining and reverses AIB top-up
    const undone = await callRpc<UndoDebtRepaymentResult>(
      db,
      `SELECT public.rpc_undo_debt_repayment($1) AS result`,
      [partial.repayment_id],
    );
    expect(undone.amount_cents).toBe(400);
    expect(await getDerivedBalance(db, "aib")).toBe(10000);
    expect(await getDebtRemaining(db, m1.debt_item_id)).toBe(1000);

    // Mark all paid for Sam into Revolut -> settles €17.00 in one batch
    const batch = await callRpc<MarkAllPaidResult>(
      db,
      `SELECT public.rpc_mark_all_paid_for_person($1, 'owed_to_you', 'revolut') AS result`,
      [sam],
    );
    expect(batch.repayment_batch_id).not.toBeNull();
    expect(batch.items_settled).toBe(2);
    expect(batch.total_settled_cents).toBe(1700);
    expect(await getDerivedBalance(db, "revolut")).toBe(6700);
    expect(await getPersonTotalRemaining(db, sam, "owed_to_you")).toBe(0);

    // Delete m1 -> reverses €10.00 Revolut repayment
    const delManual = await callRpc<DeleteManualDebtResult>(
      db,
      `SELECT public.rpc_delete_manual_debt($1) AS result`,
      [m1.debt_item_id],
    );
    expect(delManual.reversed_repayments_cents).toBe(1000);
    expect(await getDerivedBalance(db, "revolut")).toBe(5700);
  });

  it("handles Thursday salary (+ optional Revolut move), standalone transfers, and exact edit/delete reversals", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 20000) AS result`);
    await callRpc(db, `SELECT public.rpc_set_account_balance('revolut', 5000) AS result`);

    // Salary €800 into AIB with optional €250 move to Revolut
    const sal = await callRpc<UpsertSalaryResult>(
      db,
      `SELECT public.rpc_upsert_salary('2026-12-17', 80000, 25000, NULL, 'Weekly pay') AS result`,
    );
    expect(await getDerivedBalance(db, "aib")).toBe(75000);
    expect(await getDerivedBalance(db, "revolut")).toBe(30000);

    // Edit salary to €850 with €0 Revolut move
    await callRpc<UpsertSalaryResult>(
      db,
      `SELECT public.rpc_upsert_salary('2026-12-17', 85000, 0, $1, 'Bonus pay') AS result`,
      [sal.salary_id],
    );
    expect(await getDerivedBalance(db, "aib")).toBe(105000);
    expect(await getDerivedBalance(db, "revolut")).toBe(5000);

    // Standalone transfer Revolut -> AIB €30
    const tr = await callRpc<UpsertTransferResult>(
      db,
      `SELECT public.rpc_upsert_transfer('revolut', 'aib', 3000, '2026-12-18', NULL, 'Move back') AS result`,
    );
    expect(await getDerivedBalance(db, "aib")).toBe(108000);
    expect(await getDerivedBalance(db, "revolut")).toBe(2000);

    // Reject self-transfer
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_transfer('aib', 'aib', 1000, '2026-12-18') AS result`,
      ),
      "VALIDATION_ERROR",
    );

    // Delete salary and transfer -> back to exact starting balances
    await callRpc(db, `SELECT public.rpc_delete_salary($1) AS result`, [sal.salary_id]);
    await callRpc(db, `SELECT public.rpc_delete_transfer($1) AS result`, [tr.transfer_id]);
    expect(await getDerivedBalance(db, "aib")).toBe(20000);
    expect(await getDerivedBalance(db, "revolut")).toBe(5000);
  });

  it("isolates Hidden Savings opening/linked entries and reverses account effects on edit/delete", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 100000) AS result`);
    await callRpc(db, `SELECT public.rpc_set_account_balance('revolut', 25000) AS result`);

    // Opening balance touches NO account
    await callRpc<UpsertSavingsEntryResult>(
      db,
      `SELECT public.rpc_upsert_savings_entry('opening', 300000, '2026-12-01', NULL, NULL, 'Existing pot') AS result`,
    );
    expect(await getDerivedBalance(db, "aib")).toBe(100000);
    expect(await getDerivedBalance(db, "revolut")).toBe(25000);

    // Opening entry MUST reject linked account
    await expectRpcError(
      callRpc(
        db,
        `SELECT public.rpc_upsert_savings_entry('opening', 5000, '2026-12-01', NULL, 'aib') AS result`,
      ),
      "VALIDATION_ERROR",
    );

    // Linked deposit from AIB (-€200)
    const dep = await callRpc<UpsertSavingsEntryResult>(
      db,
      `SELECT public.rpc_upsert_savings_entry('deposit', 20000, '2026-12-05', NULL, 'aib', 'Rainy day') AS result`,
    );
    expect(await getDerivedBalance(db, "aib")).toBe(80000);

    // Linked withdrawal to Revolut (+€50)
    const wd = await callRpc<UpsertSavingsEntryResult>(
      db,
      `SELECT public.rpc_upsert_savings_entry('withdrawal', 5000, '2026-12-06', NULL, 'revolut', 'Car service') AS result`,
    );
    expect(await getDerivedBalance(db, "revolut")).toBe(30000);

    // Edit deposit: switch linked account AIB -> Revolut and change amount €200 -> €120
    await callRpc<UpsertSavingsEntryResult>(
      db,
      `SELECT public.rpc_upsert_savings_entry('deposit', 12000, '2026-12-05', $1, 'revolut', 'Rainy day moved') AS result`,
      [dep.entry_id],
    );
    expect(await getDerivedBalance(db, "aib")).toBe(100000);
    expect(await getDerivedBalance(db, "revolut")).toBe(18000);

    // Edit deposit -> withdrawal to AIB (€40)
    await callRpc<UpsertSavingsEntryResult>(
      db,
      `SELECT public.rpc_upsert_savings_entry('withdrawal', 4000, '2026-12-05', $1, 'aib', 'Flipped') AS result`,
      [dep.entry_id],
    );
    expect(await getDerivedBalance(db, "aib")).toBe(104000);
    expect(await getDerivedBalance(db, "revolut")).toBe(30000);

    // Edit back to unlinked (RPC-level check stays supported) -> reverses AIB effect
    await callRpc<UpsertSavingsEntryResult>(
      db,
      `SELECT public.rpc_upsert_savings_entry('deposit', 4000, '2026-12-05', $1, NULL, 'Unlinked') AS result`,
      [dep.entry_id],
    );
    expect(await getDerivedBalance(db, "aib")).toBe(100000);
    expect(await getDerivedBalance(db, "revolut")).toBe(30000);

    // Savings never appears in spending
    const totalSpend = await db.query<{ s: string }>(
      `SELECT COALESCE(SUM(user_share_cents), 0)::BIGINT::TEXT AS s FROM public.expenses`,
    );
    expect(Number(totalSpend.rows[0]?.s)).toBe(0);

    // Delete deposit & withdrawal -> exact balances restored
    await callRpc(db, `SELECT public.rpc_delete_savings_entry($1) AS result`, [dep.entry_id]);
    await callRpc(db, `SELECT public.rpc_delete_savings_entry($1) AS result`, [wd.entry_id]);
    expect(await getDerivedBalance(db, "aib")).toBe(100000);
    expect(await getDerivedBalance(db, "revolut")).toBe(25000);
  });

  it("returns first_log_plan_prompt for aib_loan and car_insurance without auto-clearing the flag", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 200000) AS result`);

    const aibLoanId = await getCategoryId(db, "aib_loan");
    const groceriesId = await getCategoryId(db, "groceries");

    const normalExp = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_entry_type => 'standard',
        p_category_id => $1,
        p_date => '2026-12-10',
        p_total_amount_cents => 4000,
        p_user_share_cents => 4000,
        p_account_id => 'aib'
      ) AS result`,
      [groceriesId],
    );
    expect(normalExp.trigger_first_log_plan_prompt).toBe(false);
    expect(normalExp.new_plan_total_if_adopted_cents).toBeNull();

    const loanExp = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_entry_type => 'standard',
        p_category_id => $1,
        p_date => '2026-12-10',
        p_total_amount_cents => 25000,
        p_user_share_cents => 25000,
        p_account_id => 'aib'
      ) AS result`,
      [aibLoanId],
    );
    expect(loanExp.trigger_first_log_plan_prompt).toBe(true);
    // €830.00 initial plan + €250.00 loan = €1080.00 (108000 cents)
    expect(loanExp.new_plan_total_if_adopted_cents).toBe(108000);

    // Flag remains pending until the user answers the prompt
    const flagRes = await db.query<{ pending: boolean }>(
      `SELECT first_log_plan_prompt_pending AS pending FROM public.categories WHERE id = $1`,
      [aibLoanId],
    );
    expect(flagRes.rows[0]?.pending).toBe(true);
  });

  it("enforces strict cross-user RLS isolation across RPCs", async () => {
    await callRpc(db, `SELECT public.rpc_set_account_balance('aib', 50000) AS result`);
    const groceriesId = await getCategoryId(db, "groceries");
    const melvinExp = await callRpc<UpsertExpenseResult>(
      db,
      `SELECT public.rpc_upsert_expense(
        p_entry_type => 'standard',
        p_category_id => $1,
        p_date => '2026-12-10',
        p_total_amount_cents => 1200,
        p_user_share_cents => 1200,
        p_account_id => 'aib'
      ) AS result`,
      [groceriesId],
    );

    // Switch to another authenticated user
    await asUser(db, USER_OTHER);
    await db.query(`SELECT public.rpc_bootstrap_user()`);

    const visibleExpenses = await db.query<{ id: string }>(
      `SELECT id FROM public.expenses`,
    );
    expect(visibleExpenses.rows).toHaveLength(0);

    await expectRpcError(
      callRpc(db, `SELECT public.rpc_delete_expense($1) AS result`, [
        melvinExp.expense_id,
      ]),
      "NOT_FOUND",
    );

    // Switch back as admin check: Melvin's expense is intact
    await asAdmin(db);
    const intact = await db.query<{ c: string }>(
      `SELECT COUNT(*)::TEXT AS c FROM public.expenses WHERE user_id = $1`,
      [USER_MELVIN],
    );
    expect(Number(intact.rows[0]?.c)).toBe(1);
  });
});
