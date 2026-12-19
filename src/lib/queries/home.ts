import {
  getDaysInMonth,
  getDublinToday,
  getMonthDateRange,
  getMonthKey,
  parseISODate,
} from "@/lib/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  Account,
  AccountId,
  Category,
  CurrencyCode,
  DerivedAccountBalance,
  Expense,
} from "@/types/database";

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
  expenses: Expense[];
  schemaNotPushed: boolean;
  loadError: string | null;
}

const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const LEDGER_PAGE_SIZE = 1000;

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

/**
 * Paginates all account_ledger_entries for the authenticated user and sums
 * delta_cents per account using BigInt so PostgREST's 1000-row cap never drifts balances.
 */
async function fetchLedgerSumsByAccount(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
): Promise<{ sums: Record<AccountId, bigint>; error: string | null }> {
  const sums: Record<AccountId, bigint> = {
    aib: 0n,
    revolut: 0n,
  };

  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from("account_ledger_entries")
      .select("account_id, delta_cents")
      .eq("user_id", userId)
      .order("id", { ascending: true })
      .range(offset, offset + LEDGER_PAGE_SIZE - 1);

    if (error) {
      return { sums, error: error.message };
    }

    const rows = (data ?? []) as Array<{
      account_id: string;
      delta_cents: number | string;
    }>;
    for (const row of rows) {
      if (row.account_id === "aib" || row.account_id === "revolut") {
        sums[row.account_id] += BigInt(row.delta_cents);
      }
    }

    if (rows.length < LEDGER_PAGE_SIZE) {
      break;
    }
    offset += LEDGER_PAGE_SIZE;
  }

  return { sums, error: null };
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

  const supabase = await createSupabaseServerClient();

  // Idempotently ensure settings, empty AIB/Revolut accounts, and 14 default categories exist.
  const { error: bootstrapError } = await supabase.rpc("rpc_bootstrap_user");

  const [settingsResult, accountsResult, ledgerResult, categoriesResult, expensesResult] =
    await Promise.all([
      supabase
        .from("user_settings")
        .select("currency_code")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("accounts")
        .select("user_id, id, name, is_initialized, manual_offset_cents, updated_at")
        .eq("user_id", userId)
        .order("id", { ascending: true }),
      fetchLedgerSumsByAccount(supabase, userId),
      supabase
        .from("categories")
        .select(
          "id, user_id, slug, name, planned_amount_cents, sort_order, is_system_default, first_log_plan_prompt_pending, created_at",
        )
        .eq("user_id", userId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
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
    ]);

  const currencyCode = (settingsResult.data?.currency_code ?? "EUR") as CurrencyCode;

  const rawAccounts = (accountsResult.data ?? []) as Account[];
  const aibRaw = rawAccounts.find((a) => a.id === "aib");
  const revolutRaw = rawAccounts.find((a) => a.id === "revolut");

  const accounts: DerivedAccountBalance[] = [];
  if (aibRaw) {
    const offset = BigInt(aibRaw.manual_offset_cents);
    accounts.push({
      account: { ...aibRaw, manual_offset_cents: Number(offset) },
      balance_cents: Number(offset + ledgerResult.sums.aib),
    });
  }
  if (revolutRaw) {
    const offset = BigInt(revolutRaw.manual_offset_cents);
    accounts.push({
      account: { ...revolutRaw, manual_offset_cents: Number(offset) },
      balance_cents: Number(offset + ledgerResult.sums.revolut),
    });
  }

  const bothAccountsInitialized =
    accounts.length === 2 && accounts.every((item) => item.account.is_initialized);

  const combinedBalanceCents = bothAccountsInitialized
    ? Number(
        accounts.reduce((acc, item) => acc + BigInt(item.balance_cents), 0n),
      )
    : null;

  const categories = ((categoriesResult.data ?? []) as Category[]).map((cat) => ({
    ...cat,
    planned_amount_cents: Number(cat.planned_amount_cents),
  }));

  const expenses = ((expensesResult.data ?? []) as Expense[]).map((exp) => ({
    ...exp,
    total_amount_cents: Number(exp.total_amount_cents),
    user_share_cents: Number(exp.user_share_cents),
    personal_amount_cents:
      exp.personal_amount_cents === null ? null : Number(exp.personal_amount_cents),
    common_amount_cents:
      exp.common_amount_cents === null ? null : Number(exp.common_amount_cents),
  }));

  const schemaNotPushed =
    Boolean(bootstrapError) ||
    Boolean(accountsResult.error) ||
    Boolean(categoriesResult.error);

  const loadError =
    ledgerResult.error ?? expensesResult.error?.message ?? null;

  return {
    userEmail,
    currencyCode,
    todayDublin,
    currentMonthKey,
    selectedMonthKey,
    elapsedDays,
    daysInMonth,
    isCurrentMonth,
    accounts,
    bothAccountsInitialized,
    combinedBalanceCents,
    categories,
    expenses,
    schemaNotPushed,
    loadError,
  };
}
