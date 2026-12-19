import {
  getDaysInMonth,
  getDublinToday,
  getMonthDateRange,
  getMonthKey,
  getMostRecentThursdayOnOrBefore,
  parseISODate,
} from "@/lib/dates";
import { sumCents } from "@/lib/money";
import { fetchDerivedAccounts } from "@/lib/queries/accounts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AccountTransfer,
  Category,
  CurrencyCode,
  DebtItem,
  DebtOffset,
  DebtRepayment,
  DerivedAccountBalance,
  Expense,
  Person,
  PetrolSplit,
  SalaryEntry,
  SavingsEntry,
  SavingsGoal,
} from "@/types/database";

export interface SplitShareSummary {
  debtItemId: string;
  personId: string;
  personName: string;
  amountCents: number;
  isRepaidLocked: boolean;
  isOffsetLocked: boolean;
}

export interface PetrolSplitView {
  id: string;
  petrolExpenseId: string;
  date: string;
  note: string | null;
  totalCents: number;
  shares: SplitShareSummary[];
  isRepaidLocked: boolean;
  isOffsetLocked: boolean;
  lockedPersonId: string | null;
}

export interface ExpenseDetailMeta {
  expenseId: string;
  paidByPersonName: string | null;
  splitShares: SplitShareSummary[];
  petrolSplits: PetrolSplitView[];
  isRepaidLocked: boolean;
  isOffsetLocked: boolean;
  lockedPersonId: string | null;
  lockedTab: "owed_to_you" | "you_owe";
  clearedByPaidForMeCents: number;
  overflowYouOweCents: number;
}

export interface PetrolExpenseOption {
  expense: Expense;
  totalSplitsCents: number;
  availableToSplitCents: number;
}

export interface IsolatedSavingsData {
  goal: SavingsGoal | null;
  entries: SavingsEntry[];
}

export interface HomePageData {
  userEmail: string;
  currencyCode: CurrencyCode;
  todayDublin: string;
  currentMonthKey: string;
  selectedMonthKey: string;
  elapsedDays: number;
  daysInMonth: number;
  isCurrentMonth: boolean;
  accounts: DerivedAccountBalance[];
  bothAccountsInitialized: boolean;
  combinedBalanceCents: number | null;
  categories: Category[];
  people: Person[];
  expenses: Expense[];
  expenseDetails: Record<string, ExpenseDetailMeta>;
  petrolExpenseOptions: PetrolExpenseOption[];
  dueThursdayDate: string;
  hasLoggedDueThursdaySalary: boolean;
  salaryEntries: SalaryEntry[];
  transfers: AccountTransfer[];
  savings: IsolatedSavingsData;
  schemaNotPushed: boolean;
  loadError: string | null;
}

const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Resolves the requested ?month=YYYY-MM param, defaulting to the current
 * Europe/Dublin month and disallowing future months.
 */
export function resolveSelectedMonthKey(
  rawMonthParam: string | string[] | undefined,
  currentMonthKey: string,
): string {
  const candidate = Array.isArray(rawMonthParam)
    ? rawMonthParam[0]
    : rawMonthParam;

  if (!candidate || !MONTH_KEY_PATTERN.test(candidate)) {
    return currentMonthKey;
  }

  if (candidate > currentMonthKey) {
    return currentMonthKey;
  }

  return candidate;
}

export async function loadHomePageData(
  userId: string,
  userEmail: string,
  rawMonthParam: string | string[] | undefined,
): Promise<HomePageData> {
  const todayDublin = getDublinToday();
  const currentMonthKey = getMonthKey(todayDublin);
  const selectedMonthKey = resolveSelectedMonthKey(rawMonthParam, currentMonthKey);
  const isCurrentMonth = selectedMonthKey === currentMonthKey;
  const daysInMonth = getDaysInMonth(selectedMonthKey);
  const elapsedDays = isCurrentMonth ? parseISODate(todayDublin).day : daysInMonth;
  const { start, end } = getMonthDateRange(selectedMonthKey);
  const dueThursdayDate = getMostRecentThursdayOnOrBefore(todayDublin);

  const supabase = await createSupabaseServerClient();

  // Idempotently ensure settings, empty AIB/Revolut accounts, and 14 default categories exist.
  const { error: bootstrapError } = await supabase.rpc("rpc_bootstrap_user");

  const [
    settingsResult,
    derivedAccounts,
    categoriesResult,
    peopleResult,
    expensesResult,
    salaryEntriesResult,
    dueThursdaySalaryResult,
    transfersResult,
    savingsGoalResult,
    savingsEntriesResult,
  ] = await Promise.all([
    supabase
      .from("user_settings")
      .select("currency_code")
      .eq("user_id", userId)
      .maybeSingle(),
    fetchDerivedAccounts(supabase, userId),
    supabase
      .from("categories")
      .select(
        "id, user_id, slug, name, planned_amount_cents, sort_order, is_system_default, first_log_plan_prompt_pending, created_at",
      )
      .eq("user_id", userId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("people")
      .select("id, user_id, name, created_at")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    supabase
      .from("expenses")
      .select(
        "id, user_id, entry_type, category_id, date, total_amount_cents, user_share_cents, account_id, paid_by_person_id, split_mode, personal_amount_cents, common_amount_cents, note, created_at, updated_at",
      )
      .eq("user_id", userId)
      .gte("date", start)
      .lte("date", end)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("salary_entries")
      .select(
        "id, user_id, date, amount_cents, revolut_transfer_cents, note, created_at, updated_at",
      )
      .eq("user_id", userId)
      .gte("date", start)
      .lte("date", end)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("salary_entries")
      .select("id")
      .eq("user_id", userId)
      .eq("date", dueThursdayDate)
      .limit(1),
    supabase
      .from("account_transfers")
      .select(
        "id, user_id, from_account_id, to_account_id, amount_cents, date, note, created_at, updated_at",
      )
      .eq("user_id", userId)
      .gte("date", start)
      .lte("date", end)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("savings_goals")
      .select("id, user_id, name, target_amount_cents, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("savings_entries")
      .select(
        "id, user_id, entry_type, amount_cents, linked_account_id, date, note, created_at, updated_at",
      )
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);

  const currencyCode = (settingsResult.data?.currency_code ?? "EUR") as CurrencyCode;

  const categories = ((categoriesResult.data ?? []) as Category[]).map((cat) => ({
    ...cat,
    planned_amount_cents: Number(cat.planned_amount_cents),
  }));

  const people = (peopleResult.data ?? []) as Person[];
  const personNameById = new Map(people.map((p) => [p.id, p.name]));

  const normalizeExpense = (exp: Expense): Expense => ({
    ...exp,
    total_amount_cents: Number(exp.total_amount_cents),
    user_share_cents: Number(exp.user_share_cents),
    personal_amount_cents:
      exp.personal_amount_cents === null ? null : Number(exp.personal_amount_cents),
    common_amount_cents:
      exp.common_amount_cents === null ? null : Number(exp.common_amount_cents),
  });

  const expenses = ((expensesResult.data ?? []) as Expense[]).map(normalizeExpense);

  // Load all standard Petrol expenses across past/current months so cross-month splits work.
  const petrolCategory = categories.find((cat) => cat.slug === "petrol");
  const allPetrolExpensesResult = petrolCategory
    ? await supabase
        .from("expenses")
        .select(
          "id, user_id, entry_type, category_id, date, total_amount_cents, user_share_cents, account_id, paid_by_person_id, split_mode, personal_amount_cents, common_amount_cents, note, created_at, updated_at",
        )
        .eq("user_id", userId)
        .eq("category_id", petrolCategory.id)
        .eq("entry_type", "standard")
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
    : { data: [] as Expense[], error: null };

  const allPetrolExpenses = (
    (allPetrolExpensesResult.data ?? []) as Expense[]
  ).map(normalizeExpense);

  // Fetch debt metadata, petrol splits, repayments & offsets for relevant expenses.
  const relevantExpenseIds = Array.from(
    new Set([
      ...expenses.map((e) => e.id),
      ...allPetrolExpenses.map((e) => e.id),
    ]),
  );

  const [petrolSplitsResult, linkedDebtItemsResult, paidForMeOffsetsResult] =
    relevantExpenseIds.length > 0
      ? await Promise.all([
          supabase
            .from("petrol_splits")
            .select("id, user_id, petrol_expense_id, date, note, created_at, updated_at")
            .eq("user_id", userId)
            .in("petrol_expense_id", relevantExpenseIds)
            .order("date", { ascending: false })
            .order("created_at", { ascending: false }),
          supabase
            .from("debt_items")
            .select(
              "id, user_id, person_id, direction, source_type, source_id, linked_expense_id, description, date, original_amount_cents, created_at, updated_at",
            )
            .eq("user_id", userId)
            .in("linked_expense_id", relevantExpenseIds),
          supabase
            .from("debt_offsets")
            .select("id, user_id, paid_for_me_expense_id, cleared_debt_item_id, amount_cents, created_at")
            .eq("user_id", userId)
            .in("paid_for_me_expense_id", relevantExpenseIds),
        ])
      : [
          { data: [] as PetrolSplit[], error: null },
          { data: [] as DebtItem[], error: null },
          { data: [] as DebtOffset[], error: null },
        ];

  const petrolSplits = (petrolSplitsResult.data ?? []) as PetrolSplit[];
  const linkedDebtItems = ((linkedDebtItemsResult.data ?? []) as DebtItem[]).map(
    (d) => ({
      ...d,
      original_amount_cents: Number(d.original_amount_cents),
    }),
  );
  const outgoingOffsets = (
    (paidForMeOffsetsResult.data ?? []) as DebtOffset[]
  ).map((o) => ({
    ...o,
    amount_cents: Number(o.amount_cents),
  }));

  const linkedDebtIds = linkedDebtItems.map((d) => d.id);
  const [repaymentsResult, incomingOffsetsResult] =
    linkedDebtIds.length > 0
      ? await Promise.all([
          supabase
            .from("debt_repayments")
            .select("id, user_id, debt_item_id, account_id, amount_cents, repayment_batch_id, paid_at")
            .eq("user_id", userId)
            .in("debt_item_id", linkedDebtIds),
          supabase
            .from("debt_offsets")
            .select("id, user_id, paid_for_me_expense_id, cleared_debt_item_id, amount_cents, created_at")
            .eq("user_id", userId)
            .in("cleared_debt_item_id", linkedDebtIds),
        ])
      : [
          { data: [] as DebtRepayment[], error: null },
          { data: [] as DebtOffset[], error: null },
        ];

  const repaidDebtIdSet = new Set(
    ((repaymentsResult.data ?? []) as DebtRepayment[]).map((r) => r.debt_item_id),
  );
  const offsetDebtIdSet = new Set(
    ((incomingOffsetsResult.data ?? []) as DebtOffset[]).map(
      (o) => o.cleared_debt_item_id,
    ),
  );

  // Build petrol expense options with exact available capacity
  const petrolSplitTotalsByExpenseId = new Map<string, number[]>();
  for (const debt of linkedDebtItems) {
    if (debt.source_type === "petrol_split" && debt.linked_expense_id) {
      const bucket = petrolSplitTotalsByExpenseId.get(debt.linked_expense_id);
      if (bucket) {
        bucket.push(debt.original_amount_cents);
      } else {
        petrolSplitTotalsByExpenseId.set(debt.linked_expense_id, [
          debt.original_amount_cents,
        ]);
      }
    }
  }

  const petrolExpenseOptions: PetrolExpenseOption[] = allPetrolExpenses.map(
    (expense) => {
      const totalSplitsCents = sumCents(
        petrolSplitTotalsByExpenseId.get(expense.id) ?? [],
      );
      return {
        expense,
        totalSplitsCents,
        availableToSplitCents: Math.max(
          0,
          expense.total_amount_cents - totalSplitsCents,
        ),
      };
    },
  );

  // Build per-expense detail metadata for the selected month's expenses
  const debtItemsBySourceId = new Map<string, DebtItem[]>();
  const debtItemsByExpenseId = new Map<string, DebtItem[]>();
  for (const debt of linkedDebtItems) {
    if (debt.source_id) {
      const srcBucket = debtItemsBySourceId.get(debt.source_id);
      if (srcBucket) {
        srcBucket.push(debt);
      } else {
        debtItemsBySourceId.set(debt.source_id, [debt]);
      }
    }
    if (debt.linked_expense_id) {
      const expBucket = debtItemsByExpenseId.get(debt.linked_expense_id);
      if (expBucket) {
        expBucket.push(debt);
      } else {
        debtItemsByExpenseId.set(debt.linked_expense_id, [debt]);
      }
    }
  }

  const petrolSplitsByExpenseId = new Map<string, PetrolSplitView[]>();
  for (const ps of petrolSplits) {
    const debts = debtItemsBySourceId.get(ps.id) ?? [];
    const shares: SplitShareSummary[] = debts.map((d) => ({
      debtItemId: d.id,
      personId: d.person_id,
      personName: personNameById.get(d.person_id) ?? "Unknown",
      amountCents: d.original_amount_cents,
      isRepaidLocked: repaidDebtIdSet.has(d.id),
      isOffsetLocked: offsetDebtIdSet.has(d.id),
    }));
    const lockedShare = shares.find((s) => s.isRepaidLocked || s.isOffsetLocked);
    const view: PetrolSplitView = {
      id: ps.id,
      petrolExpenseId: ps.petrol_expense_id,
      date: ps.date,
      note: ps.note,
      totalCents: sumCents(shares.map((s) => s.amountCents)),
      shares,
      isRepaidLocked: shares.some((s) => s.isRepaidLocked),
      isOffsetLocked: shares.some((s) => s.isOffsetLocked),
      lockedPersonId: lockedShare?.personId ?? null,
    };
    const bucket = petrolSplitsByExpenseId.get(ps.petrol_expense_id);
    if (bucket) {
      bucket.push(view);
    } else {
      petrolSplitsByExpenseId.set(ps.petrol_expense_id, [view]);
    }
  }

  const outgoingOffsetsByExpenseId = new Map<string, number[]>();
  for (const off of outgoingOffsets) {
    const bucket = outgoingOffsetsByExpenseId.get(off.paid_for_me_expense_id);
    if (bucket) {
      bucket.push(off.amount_cents);
    } else {
      outgoingOffsetsByExpenseId.set(off.paid_for_me_expense_id, [off.amount_cents]);
    }
  }

  const expenseDetails: Record<string, ExpenseDetailMeta> = {};
  for (const exp of expenses) {
    const linked = debtItemsByExpenseId.get(exp.id) ?? [];
    const splitShares: SplitShareSummary[] = linked
      .filter((d) => d.source_type === "expense_split")
      .map((d) => ({
        debtItemId: d.id,
        personId: d.person_id,
        personName: personNameById.get(d.person_id) ?? "Unknown",
        amountCents: d.original_amount_cents,
        isRepaidLocked: repaidDebtIdSet.has(d.id),
        isOffsetLocked: offsetDebtIdSet.has(d.id),
      }));

    const attachedPetrolSplits = petrolSplitsByExpenseId.get(exp.id) ?? [];
    const overflowDebts = linked.filter(
      (d) => d.source_type === "paid_for_me_overflow",
    );

    const anyRepaidLocked =
      linked.some((d) => repaidDebtIdSet.has(d.id)) ||
      attachedPetrolSplits.some((ps) => ps.isRepaidLocked);
    const anyOffsetLocked =
      linked.some((d) => offsetDebtIdSet.has(d.id)) ||
      attachedPetrolSplits.some((ps) => ps.isOffsetLocked);

    const firstLockedDebt = linked.find(
      (d) => repaidDebtIdSet.has(d.id) || offsetDebtIdSet.has(d.id),
    );
    const firstLockedPetrol = attachedPetrolSplits.find(
      (ps) => ps.isRepaidLocked || ps.isOffsetLocked,
    );

    expenseDetails[exp.id] = {
      expenseId: exp.id,
      paidByPersonName: exp.paid_by_person_id
        ? (personNameById.get(exp.paid_by_person_id) ?? null)
        : null,
      splitShares,
      petrolSplits: attachedPetrolSplits,
      isRepaidLocked: anyRepaidLocked,
      isOffsetLocked: anyOffsetLocked,
      lockedPersonId:
        firstLockedDebt?.person_id ?? firstLockedPetrol?.lockedPersonId ?? null,
      lockedTab:
        exp.entry_type === "paid_for_me" ? "you_owe" : "owed_to_you",
      clearedByPaidForMeCents: sumCents(
        outgoingOffsetsByExpenseId.get(exp.id) ?? [],
      ),
      overflowYouOweCents: sumCents(
        overflowDebts.map((d) => d.original_amount_cents),
      ),
    };
  }

  const salaryEntries: SalaryEntry[] = (
    (salaryEntriesResult.data ?? []) as SalaryEntry[]
  ).map((entry) => ({
    ...entry,
    amount_cents: Number(entry.amount_cents),
    revolut_transfer_cents: Number(entry.revolut_transfer_cents),
  }));

  const hasLoggedDueThursdaySalary =
    (dueThursdaySalaryResult.data ?? []).length > 0;

  const transfers: AccountTransfer[] = (
    (transfersResult.data ?? []) as AccountTransfer[]
  ).map((transfer) => ({
    ...transfer,
    amount_cents: Number(transfer.amount_cents),
  }));

  const rawSavingsGoal = savingsGoalResult.data as SavingsGoal | null;
  const savingsGoal: SavingsGoal | null = rawSavingsGoal
    ? {
        ...rawSavingsGoal,
        target_amount_cents: Number(rawSavingsGoal.target_amount_cents),
      }
    : null;

  const savingsEntries: SavingsEntry[] = (
    (savingsEntriesResult.data ?? []) as SavingsEntry[]
  ).map((entry) => ({
    ...entry,
    amount_cents: Number(entry.amount_cents),
  }));

  const schemaNotPushed =
    Boolean(bootstrapError) ||
    Boolean(derivedAccounts.accountsError) ||
    Boolean(categoriesResult.error);

  const loadError =
    derivedAccounts.ledgerError ??
    expensesResult.error?.message ??
    peopleResult.error?.message ??
    allPetrolExpensesResult.error?.message ??
    petrolSplitsResult.error?.message ??
    linkedDebtItemsResult.error?.message ??
    paidForMeOffsetsResult.error?.message ??
    repaymentsResult.error?.message ??
    incomingOffsetsResult.error?.message ??
    salaryEntriesResult.error?.message ??
    dueThursdaySalaryResult.error?.message ??
    transfersResult.error?.message ??
    savingsGoalResult.error?.message ??
    savingsEntriesResult.error?.message ??
    null;

  return {
    userEmail,
    currencyCode,
    todayDublin,
    currentMonthKey,
    selectedMonthKey,
    elapsedDays,
    daysInMonth,
    isCurrentMonth,
    accounts: derivedAccounts.accounts,
    bothAccountsInitialized: derivedAccounts.bothAccountsInitialized,
    combinedBalanceCents: derivedAccounts.combinedBalanceCents,
    categories,
    people,
    expenses,
    expenseDetails,
    petrolExpenseOptions,
    dueThursdayDate,
    hasLoggedDueThursdaySalary,
    salaryEntries,
    transfers,
    savings: {
      goal: savingsGoal,
      entries: savingsEntries,
    },
    schemaNotPushed,
    loadError,
  };
}
