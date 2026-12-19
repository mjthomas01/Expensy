import { redirect } from "next/navigation";
import { LogOut, Wallet } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { formatCents, sumCents } from "@/lib/money";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Account, Category, CurrencyCode } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    redirect("/login");
  }

  // Idempotently ensure settings, empty AIB/Revolut accounts, and the 14 default categories exist.
  const { error: bootstrapError } = await supabase.rpc("rpc_bootstrap_user");

  const [settingsResult, accountsResult, categoriesResult] = await Promise.all([
    supabase
      .from("user_settings")
      .select("currency_code")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("accounts")
      .select("user_id, id, name, is_initialized, manual_offset_cents, updated_at")
      .eq("user_id", user.id)
      .order("id", { ascending: true }),
    supabase
      .from("categories")
      .select(
        "id, user_id, slug, name, planned_amount_cents, sort_order, is_system_default, first_log_plan_prompt_pending, created_at",
      )
      .eq("user_id", user.id)
      .order("sort_order", { ascending: true }),
  ]);

  const currencyCode = (settingsResult.data?.currency_code ?? "EUR") as CurrencyCode;
  const accounts = (accountsResult.data ?? []) as Account[];
  const categories = (categoriesResult.data ?? []) as Category[];

  const bothAccountsInitialized =
    accounts.length === 2 && accounts.every((acc) => acc.is_initialized);

  const planTotalCents = sumCents(
    categories.map((category) => Number(category.planned_amount_cents)),
  );

  const schemaNotPushed =
    Boolean(bootstrapError) ||
    Boolean(accountsResult.error) ||
    Boolean(categoriesResult.error);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-4 pb-[calc(32px+env(safe-area-inset-bottom))] pt-[calc(16px+env(safe-area-inset-top))]">
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-[20px] font-bold leading-tight text-[var(--text-primary)]">
              Expensy
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">{user.email}</p>
          </div>
        </div>

        <form action={signOut}>
          <button
            type="submit"
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </form>
      </header>

      {schemaNotPushed ? (
        <section className="mb-4 rounded-2xl border border-[var(--semantic-warning)]/30 bg-[var(--semantic-warning-bg)] p-4 text-sm text-[var(--semantic-warning)]">
          <p className="font-semibold">Database setup pending</p>
          <p className="mt-1 opacity-90">
            Run{" "}
            <code className="font-mono text-xs">
              supabase/migrations/0001_schema_and_rls.sql
            </code>{" "}
            in Supabase SQL Editor or via CLI to initialize your tables and{" "}
            <code className="font-mono text-xs">rpc_bootstrap_user()</code>.
          </p>
        </section>
      ) : null}

      <section className="mb-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Your accounts
          </h2>
          {bothAccountsInitialized ? (
            <span className="tabular-nums text-sm font-semibold text-[var(--text-primary)]">
              Combined ready
            </span>
          ) : (
            <span className="rounded-full bg-[var(--bg-surface-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
              Not set yet
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {(accounts.length > 0
            ? accounts
            : [
                { id: "aib", name: "AIB", is_initialized: false },
                { id: "revolut", name: "Revolut", is_initialized: false },
              ]
          ).map((acc) => (
            <div
              key={acc.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {acc.name}
              </p>
              <p className="tabular-nums mt-1 text-base font-bold text-[var(--text-muted)]">
                {acc.is_initialized ? "Initialized" : "Not set"}
              </p>
            </div>
          ))}
        </div>
        {!bothAccountsInitialized ? (
          <p className="mt-3 text-xs text-[var(--text-secondary)]">
            Combined total stays hidden until both AIB and Revolut balances are
            set (Phase 3).
          </p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            A typical month
          </h2>
          <span className="tabular-nums text-base font-bold text-[var(--text-primary)]">
            {formatCents(planTotalCents, currencyCode)}
          </span>
        </div>

        {categories.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No categories loaded yet.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {categories.map((category) => (
              <li
                key={category.id}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[var(--text-primary)]">
                    {category.name}
                  </span>
                  {category.first_log_plan_prompt_pending ? (
                    <span className="rounded-full bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      Prompt pending
                    </span>
                  ) : null}
                </div>
                <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                  {formatCents(Number(category.planned_amount_cents), currencyCode)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
