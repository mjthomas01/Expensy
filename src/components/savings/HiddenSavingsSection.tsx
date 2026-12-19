"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Eye,
  EyeOff,
  Landmark,
} from "lucide-react";
import { SavingsGoalCard } from "@/components/savings/SavingsGoalCard";
import { formatDisplayDate } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { calculateSavingsSummary } from "@/lib/savings";
import type {
  CurrencyCode,
  SavingsEntry,
  SavingsEntryType,
  SavingsGoal,
} from "@/types/database";

interface HiddenSavingsSectionProps {
  goal: SavingsGoal | null;
  entries: SavingsEntry[];
  currencyCode: CurrencyCode;
  onEditGoal: () => void;
  onAddEntry: (entryType: SavingsEntryType) => void;
  onEditEntry: (entry: SavingsEntry) => void;
}

function entryTypeLabel(entryType: SavingsEntryType): string {
  if (entryType === "opening") {
    return "Opening amount";
  }
  if (entryType === "deposit") {
    return "Deposit";
  }
  return "Withdrawal";
}

function linkedAccountLabel(accountId: SavingsEntry["linked_account_id"]): string {
  if (accountId === "aib") {
    return "AIB";
  }
  if (accountId === "revolut") {
    return "Revolut";
  }
  return "No account";
}

export function HiddenSavingsSection({
  goal,
  entries,
  currencyCode,
  onEditGoal,
  onAddEntry,
  onEditEntry,
}: HiddenSavingsSectionProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  const summary = useMemo(
    () => calculateSavingsSummary(entries, goal),
    [entries, goal],
  );

  return (
    <section aria-label="Hidden savings" className="pt-1">
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-[13px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-primary)]/40 hover:text-[var(--text-primary)] active:scale-[0.98]"
        >
          {isExpanded ? (
            <>
              <EyeOff className="h-4 w-4" aria-hidden="true" />
              Hide savings
            </>
          ) : (
            <>
              <Eye className="h-4 w-4" aria-hidden="true" />
              Show savings
            </>
          )}
        </button>
      </div>

      {isExpanded ? (
        <div className="mt-3 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
              Savings
            </h2>
            <span className="rounded-full bg-[var(--bg-surface-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              Hidden &amp; isolated
            </span>
          </div>

          <SavingsGoalCard
            goal={goal}
            summary={summary}
            currencyCode={currencyCode}
            onEditGoal={onEditGoal}
          />

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onAddEntry("opening")}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[13px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-primary)]/50 active:scale-[0.98]"
            >
              <Landmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Opening
            </button>
            <button
              type="button"
              onClick={() => onAddEntry("deposit")}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[13px] font-semibold text-[var(--semantic-positive)] transition hover:border-[var(--semantic-positive)]/50 active:scale-[0.98]"
            >
              <ArrowDownLeft
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              Deposit
            </button>
            <button
              type="button"
              onClick={() => onAddEntry("withdrawal")}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[13px] font-semibold text-[var(--semantic-danger)] transition hover:border-[var(--semantic-danger)]/50 active:scale-[0.98]"
            >
              <ArrowUpRight
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              Withdraw
            </button>
          </div>

          {entries.length === 0 ? (
            <p className="rounded-xl bg-[var(--bg-canvas)] px-3 py-3 text-center text-[13px] text-[var(--text-secondary)]">
              No savings entries yet. Start with an opening amount or add a
              deposit from AIB or Revolut.
            </p>
          ) : (
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                History
              </p>
              {entries.map((entry) => {
                const isWithdrawal = entry.entry_type === "withdrawal";
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onEditEntry(entry)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-left transition hover:border-[var(--accent-primary)]/50 active:scale-[0.99]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                        {entry.note ?? entryTypeLabel(entry.entry_type)}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                        {formatDisplayDate(entry.date, { includeYear: true })} ·{" "}
                        {entryTypeLabel(entry.entry_type)} ·{" "}
                        {entry.entry_type === "opening"
                          ? "No account touched"
                          : entry.linked_account_id
                            ? isWithdrawal
                              ? `To ${linkedAccountLabel(entry.linked_account_id)}`
                              : `From ${linkedAccountLabel(entry.linked_account_id)}`
                            : "Savings only"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`tabular-nums text-[15px] font-bold ${
                          isWithdrawal
                            ? "text-[var(--semantic-danger)]"
                            : "text-[var(--semantic-positive)]"
                        }`}
                      >
                        {isWithdrawal ? "−" : "+"}
                        {formatCents(entry.amount_cents, currencyCode)}
                      </span>
                      <ChevronRight
                        className="h-4 w-4 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
