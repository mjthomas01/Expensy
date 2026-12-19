"use client";

import { PencilLine, PiggyBank, Target } from "lucide-react";
import { formatCents } from "@/lib/money";
import type { SavingsSummary } from "@/lib/savings";
import type { CurrencyCode, SavingsGoal } from "@/types/database";

interface SavingsGoalCardProps {
  goal: SavingsGoal | null;
  summary: SavingsSummary;
  currencyCode: CurrencyCode;
  onEditGoal: () => void;
}

export function SavingsGoalCard({
  goal,
  summary,
  currencyCode,
  onEditGoal,
}: SavingsGoalCardProps) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
            <PiggyBank className="h-3.5 w-3.5" aria-hidden="true" />
            Total saved (excluded from totals)
          </p>
          <p
            className={`tabular-nums mt-1 text-[26px] font-bold leading-tight ${
              summary.totalSavedCents < 0
                ? "text-[var(--semantic-danger)]"
                : "text-[var(--text-primary)]"
            }`}
          >
            {formatCents(summary.totalSavedCents, currencyCode)}
          </p>
        </div>

        <button
          type="button"
          onClick={onEditGoal}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-primary)]/50 active:scale-95"
        >
          {goal ? (
            <>
              <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
              Edit goal
            </>
          ) : (
            <>
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Set goal
            </>
          )}
        </button>
      </div>

      {goal && summary.hasGoal ? (
        <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
              {goal.name}
            </p>
            <span
              className={`tabular-nums shrink-0 text-[13px] font-bold ${
                summary.goalReached
                  ? "text-[var(--semantic-positive)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {summary.progressPercent}%
            </span>
          </div>

          <div
            className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]"
            role="progressbar"
            aria-valuenow={summary.progressBarPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${goal.name} progress`}
          >
            <div
              className={`h-full rounded-full transition-all ${
                summary.goalReached
                  ? "bg-[var(--semantic-positive)]"
                  : "bg-[var(--accent-primary)]"
              }`}
              style={{ width: `${summary.progressBarPercent}%` }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
            <span className="tabular-nums">
              Target:{" "}
              <span className="font-semibold text-[var(--text-primary)]">
                {formatCents(summary.targetCents, currencyCode)}
              </span>
            </span>
            {summary.goalReached ? (
              <span className="tabular-nums rounded-full bg-[var(--semantic-positive-bg)] px-2 py-0.5 font-semibold text-[var(--semantic-positive)]">
                Goal reached
                {summary.surplusCents > 0
                  ? ` (+${formatCents(summary.surplusCents, currencyCode)})`
                  : ""}
              </span>
            ) : (
              <span className="tabular-nums">
                Remaining:{" "}
                <span className="font-semibold text-[var(--text-primary)]">
                  {formatCents(summary.remainingCents, currencyCode)}
                </span>
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-[12px] text-[var(--text-secondary)]">
          Set a savings goal name and target to track progress.
        </p>
      )}
    </div>
  );
}
