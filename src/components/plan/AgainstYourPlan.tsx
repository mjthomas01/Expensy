"use client";

import { AlertTriangle, Plus, SlidersHorizontal } from "lucide-react";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { formatCents } from "@/lib/money";
import type {
  CategoryPlanRow,
  OverallPlanSummary,
} from "@/lib/plan";
import type { CurrencyCode } from "@/types/database";

interface AgainstYourPlanProps {
  rows: CategoryPlanRow[];
  /** Category IDs that have at least one expense entry logged in the viewed month. */
  categoryIdsWithEntries: ReadonlySet<string>;
  summary: OverallPlanSummary;
  currencyCode: CurrencyCode;
  selectedCategoryFilterId: string | null;
  onFilterByCategory: (categoryId: string | null) => void;
  onOpenEditPlan: () => void;
  onOpenAddCategory: () => void;
}

export function AgainstYourPlan({
  rows,
  categoryIdsWithEntries,
  summary,
  currencyCode,
  selectedCategoryFilterId,
  onFilterByCategory,
  onOpenEditPlan,
  onOpenAddCategory,
}: AgainstYourPlanProps) {
  // Show only categories that actually have at least one expense entry logged in the viewed month.
  // Overall summary math above stays calculated against the full monthly plan.
  const visibleRows = rows.filter((row) =>
    categoryIdsWithEntries.has(row.category.id),
  );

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
        <div className="min-w-0">
          <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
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
            className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--bg-surface-subtle)] px-2.5 text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Category</span>
          </button>
          <button
            type="button"
            onClick={onOpenEditPlan}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.98]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit plan</span>
          </button>
        </div>
      </div>

      {/* Overall monthly plan summary (always against the full monthly plan) */}
      <div className="mb-4 rounded-2xl bg-[var(--bg-surface-subtle)] p-3.5">
        <div className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div>
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              Total spent
            </p>
            <p className="font-display tabular-nums mt-0.5 text-[24px] font-extrabold leading-tight text-[var(--text-primary)]">
              {formatCents(summary.totalSpentCents, currencyCode)}
            </p>
          </div>

          <div className="text-right">
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              {summary.totalRemainingCents < 0 ? "Over plan by" : "Total remaining"}
            </p>
            <p
              className={`font-display tabular-nums mt-0.5 text-[24px] font-extrabold leading-tight ${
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

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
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

      {/* Per-category rows (active categories with logged entries only) */}
      {visibleRows.length === 0 ? (
        <p className="rounded-xl bg-[var(--bg-surface-subtle)]/60 px-4 py-4 text-center text-[13px] font-medium text-[var(--text-secondary)]">
          No category spending logged yet this month
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {visibleRows.map((row) => {
            const isSelected = selectedCategoryFilterId === row.category.id;
            const isOver = row.status === "over_plan";
            const isNear = row.status === "near_limit";
            const barColor = isOver
              ? "bg-[var(--semantic-danger)]"
              : isNear
                ? "bg-[var(--semantic-warning)]"
                : row.status === "unplanned_spent"
                  ? "bg-[var(--accent-secondary)]"
                  : "bg-[var(--semantic-positive)]";

            return (
              <li key={row.category.id}>
                <button
                  type="button"
                  onClick={() =>
                    onFilterByCategory(isSelected ? null : row.category.id)
                  }
                  className={`flex min-h-[60px] w-full flex-col gap-2 rounded-xl px-2 py-2.5 text-left transition hover:bg-[var(--bg-surface-subtle)]/60 active:scale-[0.98] ${
                    isSelected
                      ? "bg-[var(--bg-surface-subtle)] ring-1 ring-[var(--accent-secondary)]/50"
                      : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CategoryIcon
                        slug={row.category.slug}
                        name={row.category.name}
                        size="md"
                      />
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
                          ) : (
                            "No monthly plan set"
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`font-display tabular-nums text-[16px] font-bold ${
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
