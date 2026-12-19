import { redirect } from "next/navigation";
import { ChatWorkspace } from "@/components/chat/ChatWorkspace";
import type { ChatBalanceSnapshot } from "@/components/chat/LoggedExpenseReceiptCard";
import { getDublinToday } from "@/lib/dates";
import { fetchDerivedAccounts } from "@/lib/queries/accounts";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CurrencyCode } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    redirect("/login");
  }

  const [settingsResult, accountsResult] = await Promise.all([
    supabase
      .from("user_settings")
      .select("currency_code")
      .eq("user_id", user.id)
      .maybeSingle(),
    fetchDerivedAccounts(supabase, user.id),
  ]);

  const currencyCode =
    (settingsResult.data?.currency_code as CurrencyCode | undefined) ?? "EUR";

  const initialBalances: ChatBalanceSnapshot[] = accountsResult.accounts.map(
    (item) => ({
      accountId: item.account.id,
      name: item.account.name,
      isInitialized: item.account.is_initialized,
      balanceCents: item.balance_cents,
    }),
  );

  return (
    <ChatWorkspace
      currencyCode={currencyCode}
      todayDublin={getDublinToday()}
      initialBalances={initialBalances}
    />
  );
}
