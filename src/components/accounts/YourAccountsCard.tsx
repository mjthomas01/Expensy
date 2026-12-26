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
      accentColor: "#CEF62E",
    },
    {
      id: "revolut",
      name: "Revolut",
      isInitialized: revolut?.account.is_initialized ?? false,
      balanceCents: revolut?.balance_cents ?? 0,
      accentColor: "#61A4F4",
    },
  ];

  return (
    <section
      aria-label="Your accounts"
      className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#201F1F] p-5 text-white shadow-[0_14px_36px_-14px_rgba(0,0,0,0.45)]"
    >
      {/* Subtle ambient lime glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none -right-12 -top-12 h-36 w-36 rounded-full bg-[#CEF62E]/10 blur-3xl absolute"
      />

      <div className="relative mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-[#A1A1AA]">
              {bothAccountsInitialized && combinedBalanceCents !== null
                ? "Combined balance"
                : "Your accounts"}
            </h2>
          </div>

          {bothAccountsInitialized && combinedBalanceCents !== null ? (
            <p
              className={`font-display tabular-nums mt-1 text-[34px] font-extrabold leading-none ${
                combinedBalanceCents < 0 ? "text-[#FF5C5C]" : "text-white"
              }`}
            >
              {formatCents(combinedBalanceCents, currencyCode)}
            </p>
          ) : (
            <p className="mt-1 text-[13px] text-[#A1A1AA]">
              Tap an account to enter or correct its balance
            </p>
          )}
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#CEF62E]/15 px-2.5 py-1 text-[11px] font-semibold text-[#CEF62E]">
          <span
            className="h-1.5 w-1.5 rounded-full bg-[#CEF62E]"
            aria-hidden="true"
          />
          Live
        </span>
      </div>

      <div className="relative grid grid-cols-2 gap-3">
        {displayItems.map((item) => {
          const isNegative = item.isInitialized && item.balanceCents < 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onEditAccount(item.id)}
              className="group flex min-h-[86px] flex-col items-start justify-between rounded-2xl border border-white/8 bg-[#2A2929] p-3.5 text-left transition hover:border-[#CEF62E]/40 active:scale-[0.98]"
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="inline-flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.accentColor }}
                    aria-hidden="true"
                  />
                  <span className="text-[13px] font-semibold text-[#A1A1AA]">
                    {item.name}
                  </span>
                </span>
                <PencilLine
                  className="h-3.5 w-3.5 text-[#71717A] transition group-hover:text-[#CEF62E]"
                  aria-hidden="true"
                />
              </div>

              {item.isInitialized ? (
                <div className="mt-2 w-full">
                  <p
                    className={`font-display tabular-nums truncate text-[21px] font-bold leading-tight ${
                      isNegative ? "text-[#FF5C5C]" : "text-white"
                    }`}
                  >
                    {formatCents(item.balanceCents, currencyCode)}
                  </p>
                  {isNegative ? (
                    <span className="mt-1 inline-flex rounded-full bg-[#FF5C5C]/20 px-2 py-0.5 text-[11px] font-semibold text-[#FF5C5C]">
                      Overdrawn
                    </span>
                  ) : null}
                </div>
              ) : (
                <p className="mt-2 text-[14px] font-medium text-[#CEF62E]">
                  Tap to set balance
                </p>
              )}
            </button>
          );
        })}
      </div>

      {!bothAccountsInitialized ? (
        <p className="relative mt-3 text-[12px] text-[#A1A1AA]">
          Combined total appears once both AIB and Revolut balances are set.
        </p>
      ) : null}
    </section>
  );
}
