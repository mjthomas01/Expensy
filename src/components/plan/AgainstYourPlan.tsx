"use client";

import { AlertTriangle, Plus, SlidersHorizontal } from "lucide-react";
import { formatCents } from "@/lib/money";
import type {
  CategoryPlanRow,
  OverallPlanSummary,
} from "@/lib/plan";
import type { CurrencyCode } from "@/types/database";

interface AgainstYourPlanProps {
  rows: CategoryPlanRow[];
  summary: OverallPlanSummary;
  currencyCode: CurrencyCode;
  selectedCategoryFilterId: string | null;
  onFilterByCategory: (categoryId: string | null) => void;
  onOpenEditPlan: () => void;
  onOpenAddCategory: () => void;
}

export function AgainstYourPlan({
  rows,
  summary,
  currencyCode,
  selectedCategoryFilterId,
  onFilterByCategory,
  onOpenEditPlan,
  onOpenAddCategory,
}: AgainstYourPlanProps) {
  const paceLabel =
    summary.paceStatus === "no_plan"
      ? "No plan set"
      : summary.paceStatus === "over_pace"
        ? summary.isCurrentMonth
          ? `Over pace by ${formatCents(-summary.paceVarianceCents, currencyCode)}`
          : `Over plan by ${formatCents(summary.overByCents, currencyCode)}`
        : summary.paceStatus === "near_plan"
          ? summary.isCurrentMonth
            ? `Projected ${formatCents(summary.projectedMonthEndCents, currencyCode)}`
            : "Near plan"
          : summary.isCurrentMonth
            ? `Projected ${formatCents(summary.projectedMonthEndCents, currencyCode)}`
            : "Under plan";

  const paceBadgeClasses =
    summary.paceStatus === "over_pace"
      ? "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
      : summary.paceStatus === "near_plan"
        ? "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]"
        : summary.paceStatus === "on_pace"
          ? "bg-[var(--semantic-positive-bg)] text-[var(--semantic-positive)]"
          : "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]";

  const overallBarColor =
    summary.overByCents > 0
      ? "bg-[var(--semantic-danger)]"
      : summary.percentOfPlan !== null && summary.percentOfPlan >= 85
        ? "bg-[var(--semantic-warning)]"
        : "bg-[var(--semantic-positive)]";

  const overallBarWidth =
    summary.totalPlannedCents > 0
      ? Math.min(100, Math.max(0, summary.percentOfPlan ?? 0))
      : summary.totalSpentCents > 0
        ? 100
        : 0;

  return (
    <section
      aria-label="Against your plan"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Against your plan
          </h2>
          <p className="tabular-nums text-[13px] text-[var(--text-secondary)]">
            A typical month: {formatCents(summary.totalPlannedCents, currencyCode)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenAddCategory}
            aria-label="Add category"
            className="flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[13px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-primary)]/50 active:scale-95"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Category</span>
          </button>
          <button
            type="button"
            onClick={onOpenEditPlan}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13px] font-semibold text-[var(--accent-primary)] transition hover:border-[var(--accent-primary)]/50 active:scale-95"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Edit plan</span>
          </button>
        </div>
      </div>

      {/* Overall monthly plan summary */}
      <div className="mb-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              Total spent
            </p>
            <p className="tabular-nums mt-0.5 text-[22px] font-bold leading-tight text-[var(--text-primary)]">
              {formatCents(summary.totalSpentCents, currencyCode)}
            </p>
          </div>

          <div className="text-right">
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              {summary.totalRemainingCents < 0 ? "Over plan by" : "Total remaining"}
            </p>
            <p
              className={`tabular-nums mt-0.5 text-[22px] font-bold leading-tight ${
                summary.totalRemainingCents < 0
                  ? "text-[var(--semantic-danger)]"
                  : "text-[var(--semantic-positive)]"
              }`}
            >
              {formatCents(
                summary.totalRemainingCents < 0
                  ? -summary.totalRemainingCents
                  : summary.totalRemainingCents,
                currencyCode,
              )}
            </p>
          </div>
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${overallBarColor}`}
            style={{ width: `${overallBarWidth}%` }}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Daily average
            </p>
            <p className="tabular-nums text-[14px] font-semibold text-[var(--text-primary)]">
              {formatCents(summary.dailyAverageCents, currencyCode)}/day
              <span className="ml-1 text-[12px] font-normal text-[var(--text-secondary)]">
                (day {summary.elapsedDays}/{summary.daysInMonth})
              </span>
            </p>
          </div>

          <div className="text-right">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Spending pace
            </p>
            <span
              className={`tabular-nums mt-0.5 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${paceBadgeClasses}`}
            >
              {summary.paceStatus === "over_pace" ? (
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              ) : null}
              {paceLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Per-category rows */}
      {rows.length === 0 ? (
        <p className="py-3 text-center text-[14px] text-[var(--text-secondary)]">
          No categories yet. Tap + Category to add your first one.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {rows.map((row) => {
            const isSelected = selectedCategoryFilterId === row.category.id;
            const isOver = row.status === "over_plan";
            const isNear = row.status === "near_limit";
            const barColor = isOver
              ? "bg-[var(--semantic-danger)]"
              : isNear
                ? "bg-[var(--semantic-warning)]"
                : row.status === "unplanned_spent"
                  ? "bg-[var(--accent-primary)]"
                  : "bg-[var(--semantic-positive)]";

            return (
              <li key={row.category.id}>
                <button
                  type="button"
                  onClick={() =>
                    onFilterByCategory(isSelected ? null : row.category.id)
                  }
                  className={`flex min-h-[56px] w-full flex-col gap-1.5 rounded-xl px-1.5 py-2.5 text-left transition hover:bg-[var(--bg-canvas)] ${
                    isSelected ? "bg-[var(--bg-canvas)] ring-1 ring-[var(--accent-primary)]/40" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                          {row.category.name}
                        </span>
                        {isOver ? (
                          <span className="tabular-nums inline-flex items-center gap-1 rounded-full bg-[var(--semantic-danger-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--semantic-danger)]">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Over by {formatCents(row.overByCents, currencyCode)}
                          </span>
                        ) : isNear ? (
                          <span className="rounded-full bg-[var(--semantic-warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--semantic-warning)]">
                            Near limit
                          </span>
                        ) : null}
                      </div>
                      <p className="tabular-nums mt-0.5 text-[12px] text-[var(--text-secondary)]">
                        {row.plannedCents > 0 ? (
                          <>
                            Plan {formatCents(row.plannedCents, currencyCode)} ·{" "}
                            {isOver
                              ? `${row.percentOfPlan}% of plan`
                              : `${formatCents(row.remainingCents, currencyCode)} left (${row.percentOfPlan}%)`}
                          </>
                        ) : row.spentCents > 0 ? (
                          "No monthly plan set"
                        ) : (
                          `Plan ${formatCents(0, currencyCode)}`
                        )}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`tabular-nums text-[15px] font-bold ${
                          isOver
                            ? "text-[var(--semantic-danger)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {formatCents(row.spentCents, currencyCode)}
                      </p>
                      {row.plannedCents > 0 ? (
                        <p className="tabular-nums text-[11px] font-medium text-[var(--text-muted)]">
                          {row.percentOfPlan}%
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {row.plannedCents > 0 || row.spentCents > 0 ? (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${row.barFillPercent}%` }}
                      />
                    </div>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
