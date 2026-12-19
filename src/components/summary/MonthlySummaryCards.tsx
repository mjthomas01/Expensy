"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Minus,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { formatCents } from "@/lib/money";
import type { OverallPlanSummary } from "@/lib/plan";
import {
  buildFilteredHomeHref,
  getCategoryColor,
  type BiggestCategoryRow,
  type CategoryChangeRow,
  type ComparisonWindowSpec,
  type MonthlySalarySummary,
  type SummaryDelta,
} from "@/lib/summary";
import type { CurrencyCode } from "@/types/database";

interface MonthlySummaryCardsProps {
  currencyCode: CurrencyCode;
  selectedMonthKey: string;
  currentMonthKey: string;
  isDark: boolean;
  planSummary: OverallPlanSummary;
  overallDelta: SummaryDelta;
  comparisonWindow: ComparisonWindowSpec;
  biggestCategories: BiggestCategoryRow[];
  mostChangedCategories: CategoryChangeRow[];
  salarySummary: MonthlySalarySummary;
  liveOwedToYouCents: number;
  liveYouOweCents: number;
}

const DEFAULT_VISIBLE_ROWS = 5;

export function MonthlySummaryCards({
  currencyCode,
  selectedMonthKey,
  currentMonthKey,
  isDark,
  planSummary,
  overallDelta,
  comparisonWindow,
  biggestCategories,
  mostChangedCategories,
  salarySummary,
  liveOwedToYouCents,
  liveYouOweCents,
}: MonthlySummaryCardsProps) {
  const [showAllBiggest, setShowAllBiggest] = useState(false);
  const [showAllChanged, setShowAllChanged] = useState(false);

  const planBarWidth =
    planSummary.totalPlannedCents > 0
      ? Math.min(100, Math.max(0, planSummary.percentOfPlan ?? 0))
      : planSummary.totalSpentCents > 0
        ? 100
        : 0;

  const planBarColor =
    planSummary.overByCents > 0
      ? "bg-[var(--semantic-danger)]"
      : planSummary.percentOfPlan !== null && planSummary.percentOfPlan >= 85
        ? "bg-[var(--semantic-warning)]"
        : "bg-[var(--semantic-positive)]";

  const planStatusBadge =
    planSummary.totalPlannedCents === 0
      ? {
          text: "No plan set",
          classes:
            "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]",
        }
      : planSummary.overByCents > 0
        ? {
            text: `Over by ${formatCents(planSummary.overByCents, currencyCode)}`,
            classes:
              "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]",
          }
        : {
            text: `${formatCents(planSummary.totalRemainingCents, currencyCode)} left`,
            classes:
              planSummary.percentOfPlan !== null &&
              planSummary.percentOfPlan >= 85
                ? "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]"
                : "bg-[var(--semantic-positive-bg)] text-[var(--semantic-positive)]",
          };

  const deltaBadgeClasses =
    overallDelta.direction === "up"
      ? "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
      : overallDelta.direction === "down"
        ? "bg-[var(--semantic-positive-bg)] text-[var(--semantic-positive)]"
        : "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]";

  const visibleBiggest = showAllBiggest
    ? biggestCategories
    : biggestCategories.slice(0, DEFAULT_VISIBLE_ROWS);
  const visibleChanged = showAllChanged
    ? mostChangedCategories
    : mostChangedCategories.slice(0, DEFAULT_VISIBLE_ROWS);

  return (
    <div className="flex flex-col gap-3">
      {/* Own spending vs monthly plan */}
      <section
        aria-label="Own spending versus monthly plan"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[13px] font-medium text-[var(--text-secondary)]">
              Own spending vs. plan
            </p>
            <p className="tabular-nums mt-1 text-[28px] font-bold leading-tight text-[var(--text-primary)]">
              {formatCents(planSummary.totalSpentCents, currencyCode)}
            </p>
          </div>
          <span
            className={`tabular-nums shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${planStatusBadge.classes}`}
          >
            {planStatusBadge.text}
          </span>
        </div>

        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${planBarColor}`}
            style={{ width: `${planBarWidth}%` }}
          />
        </div>

        <div className="tabular-nums mt-2 flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
          <span>
            Plan: {formatCents(planSummary.totalPlannedCents, currencyCode)}
          </span>
          <span className="font-semibold text-[var(--text-primary)]">
            {planSummary.percentOfPlan !== null
              ? `${planSummary.percentOfPlan}%`
              : "—"}
          </span>
        </div>
      </section>

      {/* Own spending vs previous month (synced with Same days / Full month toggle) */}
      <section
        aria-label="Own spending versus previous month"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-[var(--text-secondary)]">
              vs. previous month
            </p>
            <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
              {comparisonWindow.descriptionLabel}
            </p>
          </div>
          <span
            className={`tabular-nums inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold ${deltaBadgeClasses}`}
          >
            {overallDelta.direction === "up" ? (
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : overallDelta.direction === "down" ? (
              <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {overallDelta.deltaCents === 0
              ? "No change"
              : `${formatCents(overallDelta.deltaCents, currencyCode, { showPlus: true })}${
                  overallDelta.percentChange !== null
                    ? ` (${overallDelta.percentChange > 0 ? "+" : ""}${overallDelta.percentChange}%)`
                    : " (New)"
                }`}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-[var(--bg-canvas)] p-3">
          <div>
            <p className="text-[12px] text-[var(--text-secondary)]">
              {comparisonWindow.currentShortLabel}
            </p>
            <p className="tabular-nums mt-0.5 text-[16px] font-bold text-[var(--text-primary)]">
              {formatCents(overallDelta.currentCents, currencyCode)}
            </p>
          </div>
          <div className="border-l border-[var(--border-subtle)] pl-3">
            <p className="text-[12px] text-[var(--text-secondary)]">
              {comparisonWindow.previousShortLabel}
            </p>
            <p className="tabular-nums mt-0.5 text-[16px] font-bold text-[var(--text-primary)]">
              {formatCents(overallDelta.previousCents, currencyCode)}
            </p>
          </div>
        </div>
      </section>

      {/* Salary logged that month */}
      <section
        aria-label="Salary logged this month"
        className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl bg-[var(--semantic-positive-bg)] text-[var(--semantic-positive)]">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[13px] font-medium text-[var(--text-secondary)]">
              Salary logged
            </p>
            <p className="text-[12px] text-[var(--text-muted)]">
              {salarySummary.entryCount === 0
                ? "None logged this month"
                : `${salarySummary.entryCount} ${salarySummary.entryCount === 1 ? "entry" : "entries"}`}
            </p>
          </div>
        </div>
        <p className="tabular-nums text-[18px] font-bold text-[var(--semantic-positive)]">
          {formatCents(salarySummary.totalCents, currencyCode)}
        </p>
      </section>

      {/* Live owed balances */}
      <section
        aria-label="Live owed balances"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Owed balances
            </h2>
            <span className="rounded-full bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              Live
            </span>
          </div>
          <Link
            href="/owed"
            className="inline-flex min-h-[36px] items-center gap-0.5 text-[13px] font-semibold text-[var(--accent-primary)] hover:underline"
          >
            View all
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Link
            href="/owed?tab=owed_to_you"
            className="flex min-h-[64px] flex-col justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 transition hover:border-[var(--accent-primary)]/40"
          >
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              Owed to you
            </span>
            <span
              className={`tabular-nums mt-0.5 text-[17px] font-bold ${
                liveOwedToYouCents > 0
                  ? "text-[var(--semantic-positive)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {formatCents(liveOwedToYouCents, currencyCode)}
            </span>
          </Link>

          <Link
            href="/owed?tab=you_owe"
            className="flex min-h-[64px] flex-col justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 transition hover:border-[var(--accent-primary)]/40"
          >
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              You owe
            </span>
            <span
              className={`tabular-nums mt-0.5 text-[17px] font-bold ${
                liveYouOweCents > 0
                  ? "text-[var(--semantic-danger)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {formatCents(liveYouOweCents, currencyCode)}
            </span>
          </Link>
        </div>
      </section>

      {/* Biggest categories */}
      <section
        aria-label="Biggest categories"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
          Biggest categories
        </h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
          Tap a category to filter expenses on Home
        </p>

        {biggestCategories.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-5 text-center text-[13px] text-[var(--text-secondary)]">
            No own spending logged in this month yet.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
            {visibleBiggest.map((row, idx) => (
              <li key={row.category.id}>
                <Link
                  href={buildFilteredHomeHref(
                    selectedMonthKey,
                    currentMonthKey,
                    row.category.id,
                  )}
                  className="flex min-h-[48px] items-center justify-between gap-3 py-2.5 transition hover:opacity-85 active:scale-[0.99]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="tabular-nums w-5 shrink-0 text-[12px] font-semibold text-[var(--text-muted)]">
                      {idx + 1}
                    </span>
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{
                        backgroundColor: getCategoryColor(
                          row.categoryIndex,
                          isDark,
                        ),
                      }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[15px] font-medium text-[var(--text-primary)]">
                      {row.category.name}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <p className="tabular-nums text-[15px] font-semibold text-[var(--text-primary)]">
                        {formatCents(row.spentCents, currencyCode)}
                      </p>
                      <p className="tabular-nums text-[11px] text-[var(--text-muted)]">
                        {row.sharePercent}%
                      </p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {biggestCategories.length > DEFAULT_VISIBLE_ROWS ? (
          <button
            type="button"
            onClick={() => setShowAllBiggest((prev) => !prev)}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90"
          >
            {showAllBiggest
              ? "Show fewer"
              : `Show all ${biggestCategories.length} categories`}
          </button>
        ) : null}
      </section>

      {/* Categories that changed most (synced with Same days / Full month toggle) */}
      <section
        aria-label="Categories that changed most"
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
          Changed most
        </h2>
        <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
          {comparisonWindow.descriptionLabel}
        </p>

        {mostChangedCategories.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-5 text-center text-[13px] text-[var(--text-secondary)]">
            No category changes compared to the previous window yet.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
            {visibleChanged.map((row) => {
              const isUp = row.direction === "up";
              return (
                <li key={row.category.id}>
                  <Link
                    href={buildFilteredHomeHref(
                      selectedMonthKey,
                      currentMonthKey,
                      row.category.id,
                    )}
                    className="flex min-h-[48px] items-center justify-between gap-3 py-2.5 transition hover:opacity-85 active:scale-[0.99]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          isUp
                            ? "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
                            : "bg-[var(--semantic-positive-bg)] text-[var(--semantic-positive)]"
                        }`}
                      >
                        {isUp ? (
                          <TrendingUp
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <TrendingDown
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-medium text-[var(--text-primary)]">
                          {row.category.name}
                        </p>
                        <p className="tabular-nums text-[12px] text-[var(--text-muted)]">
                          {formatCents(row.previousCents, currencyCode)} →{" "}
                          {formatCents(row.currentCents, currencyCode)}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="text-right">
                        <p
                          className={`tabular-nums text-[14px] font-semibold ${
                            isUp
                              ? "text-[var(--semantic-danger)]"
                              : "text-[var(--semantic-positive)]"
                          }`}
                        >
                          {formatCents(row.deltaCents, currencyCode, {
                            showPlus: true,
                          })}
                        </p>
                        <p className="tabular-nums text-[11px] text-[var(--text-muted)]">
                          {row.percentChange !== null
                            ? `${row.percentChange > 0 ? "+" : ""}${row.percentChange}%`
                            : "New"}
                        </p>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {mostChangedCategories.length > DEFAULT_VISIBLE_ROWS ? (
          <button
            type="button"
            onClick={() => setShowAllChanged((prev) => !prev)}
            className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90"
          >
            {showAllChanged
              ? "Show fewer"
              : `Show all ${mostChangedCategories.length} categories`}
          </button>
        ) : null}
      </section>
    </div>
  );
}
