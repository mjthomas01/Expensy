"use client";

import Link from "next/link";
import { CheckCircle2, Pencil, RotateCcw, Undo2 } from "lucide-react";
import { formatDisplayDate } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type { AccountId, CurrencyCode } from "@/types/database";

export interface ChatBalanceSnapshot {
  accountId: AccountId;
  name: string;
  isInitialized: boolean;
  balanceCents: number;
}

export type ChatReceiptEntityType =
  | "expense"
  | "petrol_split"
  | "salary"
  | "transfer";

export interface ChatReceiptData {
  entityType: ChatReceiptEntityType;
  id: string;
  monthKey: string;
  editHref: string;
  badgeLabel: string;
  title: string;
  date: string;
  totalAmountCents: number;
  userShareCents?: number;
  accountLabel?: string;
  note?: string | null;
  details?: string[];
  firstLogPlanPrompt?: {
    categoryName: string;
    newPlanTotalCents: number;
  } | null;
  balances: ChatBalanceSnapshot[];
  undone?: boolean;
  undoing?: boolean;
  undoError?: string | null;
}

interface LoggedExpenseReceiptCardProps {
  receipt: ChatReceiptData;
  currencyCode: CurrencyCode;
  onUndo: (receipt: ChatReceiptData) => void;
}

export function LoggedExpenseReceiptCard({
  receipt,
  currencyCode,
  onUndo,
}: LoggedExpenseReceiptCardProps) {
  const isUndone = receipt.undone === true;

  return (
    <div
      className={`mt-2 rounded-2xl border p-3.5 ${
        isUndone
          ? "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] opacity-85"
          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {isUndone ? (
              <RotateCcw
                className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-[var(--semantic-positive)]"
                aria-hidden="true"
              />
            )}
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                isUndone
                  ? "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                  : "bg-[var(--semantic-positive-bg)] text-[var(--semantic-positive)]"
              }`}
            >
              {isUndone ? "Undone" : receipt.badgeLabel}
            </span>
          </div>
          <p
            className={`mt-1.5 text-[15px] font-semibold text-[var(--text-primary)] ${
              isUndone ? "line-through opacity-75" : ""
            }`}
          >
            {receipt.title}
          </p>
          <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
            {formatDisplayDate(receipt.date, { includeYear: true })}
            {receipt.accountLabel ? ` · ${receipt.accountLabel}` : ""}
          </p>
        </div>

        <div className="shrink-0 text-right tabular-nums">
          <p
            className={`text-[18px] font-bold text-[var(--text-primary)] ${
              isUndone ? "line-through opacity-70" : ""
            }`}
          >
            {formatCents(receipt.totalAmountCents, currencyCode)}
          </p>
          {typeof receipt.userShareCents === "number" &&
          receipt.userShareCents !== receipt.totalAmountCents ? (
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              Your share: {formatCents(receipt.userShareCents, currencyCode)}
            </p>
          ) : null}
        </div>
      </div>

      {receipt.note ? (
        <p className="mt-2 rounded-xl bg-[var(--bg-surface-subtle)] px-2.5 py-1.5 text-[13px] text-[var(--text-secondary)]">
          {receipt.note}
        </p>
      ) : null}

      {receipt.details && receipt.details.length > 0 ? (
        <ul className="mt-2 space-y-1 text-[13px] text-[var(--text-secondary)] tabular-nums">
          {receipt.details.map((line, index) => (
            <li key={`${index}-${line}`}>{line}</li>
          ))}
        </ul>
      ) : null}

      {receipt.firstLogPlanPrompt && !isUndone ? (
        <div className="mt-2.5 rounded-xl border border-[var(--semantic-warning)]/30 bg-[var(--semantic-warning-bg)] px-3 py-2 text-[13px] text-[var(--semantic-warning)] tabular-nums">
          First time logging{" "}
          <span className="font-semibold">
            {receipt.firstLogPlanPrompt.categoryName}
          </span>
          . Tap Edit to adopt this amount as its monthly plan (new total:{" "}
          {formatCents(receipt.firstLogPlanPrompt.newPlanTotalCents, currencyCode)}
          ) or keep it at {formatCents(0, currencyCode)}.
        </div>
      ) : null}

      {/* Updated account balances */}
      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-2.5">
        {receipt.balances.map((account) => (
          <div
            key={account.accountId}
            className="rounded-xl bg-[var(--bg-surface-subtle)] px-2.5 py-1.5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              {account.name}
            </p>
            <p
              className={`text-[14px] font-bold tabular-nums ${
                account.isInitialized && account.balanceCents < 0
                  ? "text-[var(--semantic-danger)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {account.isInitialized
                ? formatCents(account.balanceCents, currencyCode)
                : "Not set"}
            </p>
          </div>
        ))}
      </div>

      {receipt.undoError ? (
        <p className="mt-2 text-[13px] font-medium text-[var(--semantic-danger)]">
          {receipt.undoError}
        </p>
      ) : null}

      {!isUndone ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link
            href={receipt.editHref}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 text-[14px] font-semibold text-[var(--text-primary)] transition hover:opacity-90"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Edit
          </Link>
          <button
            type="button"
            disabled={receipt.undoing}
            onClick={() => onUndo(receipt)}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[14px] font-semibold text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)] disabled:opacity-60"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            {receipt.undoing ? "Undoing…" : "Undo"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
