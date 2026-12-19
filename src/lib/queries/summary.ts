import {
  getDaysInMonth,
  getDublinToday,
  getLastSixMonthKeys,
  getMonthDateRange,
  getMonthKey,
  getSameDaysComparisonRange,
  parseISODate,
} from "@/lib/dates";
import { buildDebtOverview, deriveDebtItemViews } from "@/lib/debts";
import { resolveSelectedMonthKey } from "@/lib/queries/home";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SummaryExpenseSlice, SummarySalarySlice } from "@/lib/summary";
import type {
  Category,
  CurrencyCode,
  DebtItem,
  DebtOffset,
  DebtRepayment,
  Person,
} from "@/types/database";

const PAGE_SIZE = 1000;

export interface SummaryPageData {
  currencyCode: CurrencyCode;
  todayDublin: string;
  currentMonthKey: string;
  selectedMonthKey: string;
  elapsedDays: number;
  daysInMonth: number;
  isCurrentMonth: boolean;
  isMonthInProgress: boolean;
  sixMonthKeys: string[];
  categories: Category[];
  /** Own-share expense slices strictly covering the 6-month window ending at selectedMonthKey. */
  expensesSixMonths: SummaryExpenseSlice[];
  salaryEntries: SummarySalarySlice[];
  /** Live current owed balances (not restricted to the viewed month). */
  liveOwedToYouCents: number;
  liveYouOweCents: number;
  schemaNotPushed: boolean;
  loadError: string | null;
}

/**
 * Loads all rows needed for the /summary page.
 *
 * Financial guardrails enforced structurally:
 * - Expenses select `user_share_cents` only (never `total_amount_cents`).
 * - Hidden savings (`savings_goals`, `savings_entries`) are NEVER queried.
 * - Paginates the 6-month expense query so PostgREST's 1000-row cap cannot drop records.
 */
async function fetchPaginatedSummaryExpenses(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
  rangeStart: string,
  rangeEnd: string,
): Promise<{ rows: SummaryExpenseSlice[]; error: string | null }> {
  const rows: SummaryExpenseSlice[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from("expenses")
      .select("category_id, date, user_share_cents")
      .eq("user_id", userId)
      .gte("date", rangeStart)
      .lte("date", rangeEnd)
      .order("date", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      return { rows, error: error.message };
    }

    const batch = (data ?? []) as Array<{
      category_id: string;
      date: string;
      user_share_cents: number | string;
    }>;
    for (const item of batch) {
      rows.push({
        category_id: item.category_id,
        date: item.date,
        user_share_cents: Number(item.user_share_cents),
      });
    }

    if (batch.length < PAGE_SIZE) {
      break;
    }
    offset += PAGE_SIZE;
  }

  return { rows, error: null };
}

export async function loadSummaryPageData(
  userId: string,
  rawMonthParam: string | string[] | undefined,
): Promise<SummaryPageData> {
  const todayDublin = getDublinToday();
  const currentMonthKey = getMonthKey(todayDublin);
  const selectedMonthKey = resolveSelectedMonthKey(rawMonthParam, currentMonthKey);
  const isCurrentMonth = selectedMonthKey === currentMonthKey;
  const daysInMonth = getDaysInMonth(selectedMonthKey);
  const elapsedDays = isCurrentMonth ? parseISODate(todayDublin).day : daysInMonth;
  const isMonthInProgress = getSameDaysComparisonRange(
    selectedMonthKey,
    todayDublin,
  ).isMonthInProgress;

  const sixMonthKeys = getLastSixMonthKeys(selectedMonthKey);
  const oldestMonthKey = sixMonthKeys[0] ?? selectedMonthKey;
  const sixMonthStart = getMonthDateRange(oldestMonthKey).start;
  const selectedMonthRange = getMonthDateRange(selectedMonthKey);

  const supabase = await createSupabaseServerClient();
  const { error: bootstrapError } = await supabase.rpc("rpc_bootstrap_user");

  const [
    settingsResult,
    categoriesResult,
    expensesResult,
    salaryResult,
    peopleResult,
    debtItemsResult,
    repaymentsResult,
    offsetsResult,
  ] = await Promise.all([
    supabase
      .from("user_settings")
      .select("currency_code")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("categories")
      .select(
        "id, user_id, slug, name, planned_amount_cents, sort_order, is_system_default, first_log_plan_prompt_pending, created_at",
      )
      .eq("user_id", userId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    fetchPaginatedSummaryExpenses(
      supabase,
      userId,
      sixMonthStart,
      selectedMonthRange.end,
    ),
    supabase
      .from("salary_entries")
      .select("date, amount_cents")
      .eq("user_id", userId)
      .gte("date", selectedMonthRange.start)
      .lte("date", selectedMonthRange.end),
    supabase
      .from("people")
      .select("id, user_id, name, created_at")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    supabase
      .from("debt_items")
      .select(
        "id, user_id, person_id, direction, source_type, source_id, linked_expense_id, description, date, original_amount_cents, created_at, updated_at",
      )
      .eq("user_id", userId),
    supabase
      .from("debt_repayments")
      .select(
        "id, user_id, debt_item_id, account_id, amount_cents, repayment_batch_id, paid_at",
      )
      .eq("user_id", userId),
    supabase
      .from("debt_offsets")
      .select(
        "id, user_id, paid_for_me_expense_id, cleared_debt_item_id, amount_cents, created_at",
      )
      .eq("user_id", userId),
  ]);

  const currencyCode = (settingsResult.data?.currency_code ?? "EUR") as CurrencyCode;

  const categories = ((categoriesResult.data ?? []) as Category[]).map((cat) => ({
    ...cat,
    planned_amount_cents: Number(cat.planned_amount_cents),
  }));

  const salaryEntries: SummarySalarySlice[] = (
    (salaryResult.data ?? []) as Array<{ date: string; amount_cents: number | string }>
  ).map((entry) => ({
    date: entry.date,
    amount_cents: Number(entry.amount_cents),
  }));

  const people = (peopleResult.data ?? []) as Person[];
  const debtItems = ((debtItemsResult.data ?? []) as DebtItem[]).map((item) => ({
    ...item,
    original_amount_cents: Number(item.original_amount_cents),
  }));
  const repayments = ((repaymentsResult.data ?? []) as DebtRepayment[]).map((r) => ({
    ...r,
    amount_cents: Number(r.amount_cents),
  }));
  const offsets = ((offsetsResult.data ?? []) as DebtOffset[]).map((o) => ({
    ...o,
    amount_cents: Number(o.amount_cents),
  }));

  const debtViews = deriveDebtItemViews(
    debtItems,
    people,
    repayments,
    offsets,
    todayDublin,
  );
  const debtOverview = buildDebtOverview(debtViews, people);

  const schemaNotPushed =
    Boolean(bootstrapError) || Boolean(categoriesResult.error);

  const loadError =
    expensesResult.error ??
    salaryResult.error?.message ??
    peopleResult.error?.message ??
    debtItemsResult.error?.message ??
    repaymentsResult.error?.message ??
    offsetsResult.error?.message ??
    null;

  return {
    currencyCode,
    todayDublin,
    currentMonthKey,
    selectedMonthKey,
    elapsedDays,
    daysInMonth,
    isCurrentMonth,
    isMonthInProgress,
    sixMonthKeys,
    categories,
    expensesSixMonths: expensesResult.rows,
    salaryEntries,
    liveOwedToYouCents: debtOverview.totalOwedToYouCents,
    liveYouOweCents: debtOverview.totalYouOweCents,
    schemaNotPushed,
    loadError,
  };
}
