"use client";

import { PencilLine } from "lucide-react";
import { formatCents } from "@/lib/money";
import type {
  AccountId,
  CurrencyCode,
  DerivedAccountBalance,
} from "@/types/database";

interface YourAccountsCardProps {
  accounts: DerivedAccountBalance[];
  bothAccountsInitialized: boolean;
  combinedBalanceCents: number | null;
  currencyCode: CurrencyCode;
  onEditAccount: (accountId: AccountId) => void;
}

export function YourAccountsCard({
  accounts,
  bothAccountsInitialized,
  combinedBalanceCents,
  currencyCode,
  onEditAccount,
}: YourAccountsCardProps) {
  const aib = accounts.find((item) => item.account.id === "aib");
  const revolut = accounts.find((item) => item.account.id === "revolut");

  const displayItems: Array<{
    id: AccountId;
    name: string;
    isInitialized: boolean;
    balanceCents: number;
    accentColor: string;
  }> = [
    {
      id: "aib",
      name: "AIB",
      isInitialized: aib?.account.is_initialized ?? false,
      balanceCents: aib?.balance_cents ?? 0,
      accentColor: "var(--aib-brand)",
    },
    {
      id: "revolut",
      name: "Revolut",
      isInitialized: revolut?.account.is_initialized ?? false,
      balanceCents: revolut?.balance_cents ?? 0,
      accentColor: "var(--revolut-brand)",
    },
  ];

  return (
    <section
      aria-label="Your accounts"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Your accounts
          </h2>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Tap an account to enter or correct its balance
          </p>
        </div>

        {bothAccountsInitialized && combinedBalanceCents !== null ? (
          <div className="shrink-0 text-right">
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              Combined total
            </p>
            <p
              className={`tabular-nums text-[20px] font-bold leading-tight ${
                combinedBalanceCents < 0
                  ? "text-[var(--semantic-danger)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {formatCents(combinedBalanceCents, currencyCode)}
            </p>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {displayItems.map((item) => {
          const isNegative = item.isInitialized && item.balanceCents < 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onEditAccount(item.id)}
              className="group flex min-h-[84px] flex-col items-start justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left transition hover:border-[var(--accent-primary)]/50 active:scale-[0.98]"
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.accentColor }}
                    aria-hidden="true"
                  />
                  <span className="text-[13px] font-semibold text-[var(--text-secondary)]">
                    {item.name}
                  </span>
                </span>
                <PencilLine
                  className="h-3.5 w-3.5 text-[var(--text-muted)] transition group-hover:text-[var(--accent-primary)]"
                  aria-hidden="true"
                />
              </div>

              {item.isInitialized ? (
                <div className="mt-2 w-full">
                  <p
                    className={`tabular-nums truncate text-[20px] font-bold leading-tight ${
                      isNegative
                        ? "text-[var(--semantic-danger)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {formatCents(item.balanceCents, currencyCode)}
                  </p>
                  {isNegative ? (
                    <span className="mt-1 inline-flex rounded-full bg-[var(--semantic-danger-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--semantic-danger)]">
                      Overdrawn
                    </span>
                  ) : null}
                </div>
              ) : (
                <p className="mt-2 text-[14px] font-medium text-[var(--text-muted)]">
                  Tap to set balance
                </p>
              )}
            </button>
          );
        })}
      </div>

      {!bothAccountsInitialized ? (
        <p className="mt-3 text-[12px] text-[var(--text-secondary)]">
          Combined total appears once both AIB and Revolut balances are set.
        </p>
      ) : null}
    </section>
  );
}
