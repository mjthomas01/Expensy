"use client";

import { ArrowLeftRight, Banknote, ChevronRight } from "lucide-react";
import { formatDisplayDate, formatMonthLabel } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { calculateMonthlySalarySummary } from "@/lib/salary";
import type {
  AccountId,
  AccountTransfer,
  CurrencyCode,
  SalaryEntry,
} from "@/types/database";

interface SalaryAndTransfersSectionProps {
  selectedMonthKey: string;
  salaryEntries: SalaryEntry[];
  transfers: AccountTransfer[];
  currencyCode: CurrencyCode;
  onAddSalary: () => void;
  onEditSalary: (entry: SalaryEntry) => void;
  onAddTransfer: () => void;
  onEditTransfer: (transfer: AccountTransfer) => void;
}

function accountName(accountId: AccountId): string {
  return accountId === "aib" ? "AIB" : "Revolut";
}

export function SalaryAndTransfersSection({
  selectedMonthKey,
  salaryEntries,
  transfers,
  currencyCode,
  onAddSalary,
  onEditSalary,
  onAddTransfer,
  onEditTransfer,
}: SalaryAndTransfersSectionProps) {
  const monthLabel = formatMonthLabel(selectedMonthKey);
  const salarySummary = calculateMonthlySalarySummary(salaryEntries);
  const hasAnyEntries = salaryEntries.length > 0 || transfers.length > 0;

  return (
    <section
      aria-label="Salary and moving money"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Salary &amp; moving money
          </h2>
          <p className="text-[13px] text-[var(--text-secondary)]">
            {monthLabel}
          </p>
        </div>

        {salarySummary.entryCount > 0 ? (
          <div className="shrink-0 text-right">
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              Salary logged
            </p>
            <p className="tabular-nums text-[16px] font-bold text-[var(--semantic-positive)]">
              {formatCents(salarySummary.totalSalaryCents, currencyCode)}
            </p>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onAddSalary}
          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[14px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-primary)]/50 active:scale-[0.98]"
        >
          <Banknote
            className="h-4 w-4 text-[var(--semantic-positive)]"
            aria-hidden="true"
          />
          Log salary
        </button>

        <button
          type="button"
          onClick={onAddTransfer}
          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[14px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-primary)]/50 active:scale-[0.98]"
        >
          <ArrowLeftRight
            className="h-4 w-4 text-[var(--accent-primary)]"
            aria-hidden="true"
          />
          Transfer
        </button>
      </div>

      {!hasAnyEntries ? (
        <p className="mt-3 rounded-xl bg-[var(--bg-canvas)] px-3 py-3 text-center text-[13px] text-[var(--text-secondary)]">
          No salary or account transfers logged in {monthLabel}.
        </p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {salaryEntries.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Salary entries
              </p>
              {salaryEntries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onEditSalary(entry)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-left transition hover:border-[var(--accent-primary)]/50 active:scale-[0.99]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                      {entry.note ?? "Thursday salary"}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                      {formatDisplayDate(entry.date)} · Into AIB
                      {entry.revolut_transfer_cents > 0 ? (
                        <span className="tabular-nums">
                          {" "}
                          ·{" "}
                          {formatCents(
                            entry.revolut_transfer_cents,
                            currencyCode,
                          )}{" "}
                          to Revolut
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="tabular-nums text-[15px] font-bold text-[var(--semantic-positive)]">
                      +{formatCents(entry.amount_cents, currencyCode)}
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {transfers.length > 0 ? (
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Transfers
              </p>
              {transfers.map((transfer) => (
                <button
                  key={transfer.id}
                  type="button"
                  onClick={() => onEditTransfer(transfer)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-left transition hover:border-[var(--accent-primary)]/50 active:scale-[0.99]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                      {accountName(transfer.from_account_id)} →{" "}
                      {accountName(transfer.to_account_id)}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                      {formatDisplayDate(transfer.date)}
                      {transfer.note ? ` · ${transfer.note}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="tabular-nums text-[15px] font-bold text-[var(--text-primary)]">
                      {formatCents(transfer.amount_cents, currencyCode)}
                    </span>
                    <ChevronRight
                      className="h-4 w-4 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
