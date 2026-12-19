import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  Account,
  AccountId,
  DerivedAccountBalance,
} from "@/types/database";

const LEDGER_PAGE_SIZE = 1000;

export async function fetchDerivedAccounts(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
): Promise<{
  accounts: DerivedAccountBalance[];
  bothAccountsInitialized: boolean;
  combinedBalanceCents: number | null;
  accountsError: string | null;
  ledgerError: string | null;
}> {
  const sums: Record<AccountId, bigint> = {
    aib: 0n,
    revolut: 0n,
  };

  const accountsPromise = supabase
    .from("accounts")
    .select("user_id, id, name, is_initialized, manual_offset_cents, updated_at")
    .eq("user_id", userId)
    .order("id", { ascending: true });

  let ledgerError: string | null = null;
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from("account_ledger_entries")
      .select("account_id, delta_cents")
      .eq("user_id", userId)
      .order("id", { ascending: true })
      .range(offset, offset + LEDGER_PAGE_SIZE - 1);

    if (error) {
      ledgerError = error.message;
      break;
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

  const accountsResult = await accountsPromise;
  const rawAccounts = (accountsResult.data ?? []) as Account[];
  const aibRaw = rawAccounts.find((a) => a.id === "aib");
  const revolutRaw = rawAccounts.find((a) => a.id === "revolut");

  const accounts: DerivedAccountBalance[] = [];
  if (aibRaw) {
    const manualOffset = BigInt(aibRaw.manual_offset_cents);
    accounts.push({
      account: { ...aibRaw, manual_offset_cents: Number(manualOffset) },
      balance_cents: Number(manualOffset + sums.aib),
    });
  }
  if (revolutRaw) {
    const manualOffset = BigInt(revolutRaw.manual_offset_cents);
    accounts.push({
      account: { ...revolutRaw, manual_offset_cents: Number(manualOffset) },
      balance_cents: Number(manualOffset + sums.revolut),
    });
  }

  const bothAccountsInitialized =
    accounts.length === 2 && accounts.every((item) => item.account.is_initialized);

  const combinedBalanceCents = bothAccountsInitialized
    ? Number(
        accounts.reduce((acc, item) => acc + BigInt(item.balance_cents), 0n),
      )
    : null;

  return {
    accounts,
    bothAccountsInitialized,
    combinedBalanceCents,
    accountsError: accountsResult.error?.message ?? null,
    ledgerError,
  };
}
