import { getDublinToday } from "@/lib/dates";
import { buildDebtOverview, deriveDebtItemViews, type DebtOverview } from "@/lib/debts";
import { fetchDerivedAccounts } from "@/lib/queries/accounts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  Category,
  CurrencyCode,
  DebtDirection,
  DebtItem,
  DebtOffset,
  DebtRepayment,
  DerivedAccountBalance,
  Person,
} from "@/types/database";

export interface OwedPageData {
  currencyCode: CurrencyCode;
  todayDublin: string;
  initialTab: DebtDirection;
  highlightedPersonId: string | null;
  accounts: DerivedAccountBalance[];
  categories: Category[];
  people: Person[];
  overview: DebtOverview;
  loadError: string | null;
}

export async function loadOwedPageData(
  userId: string,
  searchParams: Record<string, string | string[] | undefined>,
): Promise<OwedPageData> {
  const todayDublin = getDublinToday();
  const rawTab = Array.isArray(searchParams.tab)
    ? searchParams.tab[0]
    : searchParams.tab;
  const initialTab: DebtDirection =
    rawTab === "you_owe" ? "you_owe" : "owed_to_you";
  const rawPerson = Array.isArray(searchParams.person)
    ? searchParams.person[0]
    : searchParams.person;
  const highlightedPersonId = rawPerson && rawPerson.trim() !== "" ? rawPerson.trim() : null;

  const supabase = await createSupabaseServerClient();
  await supabase.rpc("rpc_bootstrap_user");

  const [
    settingsResult,
    derivedAccounts,
    categoriesResult,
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
      .from("debt_items")
      .select(
        "id, user_id, person_id, direction, source_type, source_id, linked_expense_id, description, date, original_amount_cents, created_at, updated_at",
      )
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("debt_repayments")
      .select("id, user_id, debt_item_id, account_id, amount_cents, repayment_batch_id, paid_at")
      .eq("user_id", userId)
      .order("paid_at", { ascending: false }),
    supabase
      .from("debt_offsets")
      .select("id, user_id, paid_for_me_expense_id, cleared_debt_item_id, amount_cents, created_at")
      .eq("user_id", userId),
  ]);

  const currencyCode = (settingsResult.data?.currency_code ?? "EUR") as CurrencyCode;
  const categories = ((categoriesResult.data ?? []) as Category[]).map((cat) => ({
    ...cat,
    planned_amount_cents: Number(cat.planned_amount_cents),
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

  const views = deriveDebtItemViews(
    debtItems,
    people,
    repayments,
    offsets,
    todayDublin,
  );
  const overview = buildDebtOverview(views, people);

  const loadError =
    derivedAccounts.accountsError ??
    derivedAccounts.ledgerError ??
    peopleResult.error?.message ??
    debtItemsResult.error?.message ??
    repaymentsResult.error?.message ??
    offsetsResult.error?.message ??
    null;

  return {
    currencyCode,
    todayDublin,
    initialTab,
    highlightedPersonId,
    accounts: derivedAccounts.accounts,
    categories,
    people,
    overview,
    loadError,
  };
}
