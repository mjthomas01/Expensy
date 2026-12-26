"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BottomNav } from "@/components/layout/BottomNav";
import { MonthNavigator } from "@/components/layout/MonthNavigator";
import { CategoryPieChart } from "@/components/summary/CategoryPieChart";
import { MonthlySummaryCards } from "@/components/summary/MonthlySummaryCards";
import { PrevMonthBarChart } from "@/components/summary/PrevMonthBarChart";
import { SixMonthTrendChart } from "@/components/summary/SixMonthTrendChart";
import { useTheme } from "@/components/theme/ThemeProvider";
import { getMonthDateRange } from "@/lib/dates";
import { sumCents } from "@/lib/money";
import {
  calculateCategoryPlanRows,
  calculateOverallPlanSummary,
} from "@/lib/plan";
import type { SummaryPageData } from "@/lib/queries/summary";
import {
  calculateBiggestCategories,
  calculateCategoryTotalsInRange,
  calculateMonthlySalarySummary,
  calculateMostChangedCategories,
  calculatePreviousMonthComparisonData,
  calculateSixMonthTrend,
  calculateSummaryDelta,
  resolveComparisonWindow,
  type ComparisonMode,
} from "@/lib/summary";

interface SummaryWorkspaceProps {
  data: SummaryPageData;
}

export function SummaryWorkspace({ data }: SummaryWorkspaceProps) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const [isNavigating, startTransition] = useTransition();

  const [comparisonMode, setComparisonMode] =
    useState<ComparisonMode>("same_days");

  const handleSelectMonth = useCallback(
    (nextMonthKey: string) => {
      startTransition(() => {
        if (nextMonthKey === data.currentMonthKey) {
          router.push("/summary");
        } else {
          router.push(`/summary?month=${nextMonthKey}`);
        }
      });
    },
    [router, data.currentMonthKey],
  );

  // Full viewed-month own spending (used for Plan, Pie Chart, Biggest Categories).
  const fullMonthRange = useMemo(
    () => getMonthDateRange(data.selectedMonthKey),
    [data.selectedMonthKey],
  );

  const selectedMonthExpenses = useMemo(
    () =>
      data.expensesSixMonths.filter(
        (exp) =>
          exp.date >= fullMonthRange.start && exp.date <= fullMonthRange.end,
      ),
    [data.expensesSixMonths, fullMonthRange],
  );

  const planRows = useMemo(
    () => calculateCategoryPlanRows(data.categories, selectedMonthExpenses),
    [data.categories, selectedMonthExpenses],
  );

  const planSummary = useMemo(
    () =>
      calculateOverallPlanSummary(
        planRows,
        data.elapsedDays,
        data.daysInMonth,
        data.isCurrentMonth,
      ),
    [planRows, data.elapsedDays, data.daysInMonth, data.isCurrentMonth],
  );

  const fullMonthCategoryTotals = useMemo(
    () =>
      calculateCategoryTotalsInRange(
        data.categories,
        data.expensesSixMonths,
        fullMonthRange,
      ),
    [data.categories, data.expensesSixMonths, fullMonthRange],
  );

  const biggestCategories = useMemo(
    () =>
      calculateBiggestCategories(
        fullMonthCategoryTotals,
        planSummary.totalSpentCents,
      ),
    [fullMonthCategoryTotals, planSummary.totalSpentCents],
  );

  // Synced comparison window for "vs. previous month" card, "Changed most" card, and bar chart.
  const comparisonWindow = useMemo(
    () =>
      resolveComparisonWindow(
        data.selectedMonthKey,
        data.todayDublin,
        comparisonMode,
      ),
    [data.selectedMonthKey, data.todayDublin, comparisonMode],
  );

  const comparisonCurrentTotals = useMemo(
    () =>
      calculateCategoryTotalsInRange(
        data.categories,
        data.expensesSixMonths,
        comparisonWindow.currentRange,
      ),
    [data.categories, data.expensesSixMonths, comparisonWindow.currentRange],
  );

  const comparisonPreviousTotals = useMemo(
    () =>
      calculateCategoryTotalsInRange(
        data.categories,
        data.expensesSixMonths,
        comparisonWindow.previousRange,
      ),
    [data.categories, data.expensesSixMonths, comparisonWindow.previousRange],
  );

  const overallDelta = useMemo(() => {
    const currentTotal = sumCents(
      comparisonCurrentTotals.map((row) => row.spentCents),
    );
    const previousTotal = sumCents(
      comparisonPreviousTotals.map((row) => row.spentCents),
    );
    return calculateSummaryDelta(currentTotal, previousTotal);
  }, [comparisonCurrentTotals, comparisonPreviousTotals]);

  const mostChangedCategories = useMemo(
    () =>
      calculateMostChangedCategories(
        comparisonCurrentTotals,
        comparisonPreviousTotals,
      ),
    [comparisonCurrentTotals, comparisonPreviousTotals],
  );

  const comparisonChartRows = useMemo(
    () =>
      calculatePreviousMonthComparisonData(
        comparisonCurrentTotals,
        comparisonPreviousTotals,
      ),
    [comparisonCurrentTotals, comparisonPreviousTotals],
  );

  const sixMonthTrendPoints = useMemo(
    () =>
      calculateSixMonthTrend(
        data.sixMonthKeys,
        data.expensesSixMonths,
        data.selectedMonthKey,
      ),
    [data.sixMonthKeys, data.expensesSixMonths, data.selectedMonthKey],
  );

  const salarySummary = useMemo(
    () =>
      calculateMonthlySalarySummary(data.salaryEntries, data.selectedMonthKey),
    [data.salaryEntries, data.selectedMonthKey],
  );

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <MonthNavigator
        selectedMonthKey={data.selectedMonthKey}
        currentMonthKey={data.currentMonthKey}
        onSelectMonth={handleSelectMonth}
        isNavigating={isNavigating}
      />

      <main className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4">
        {data.schemaNotPushed ? (
          <section className="rounded-2xl border border-[var(--semantic-warning)]/30 bg-[var(--semantic-warning-bg)] p-4 text-[13px] text-[var(--semantic-warning)]">
            <p className="font-semibold">Database setup pending</p>
            <p className="mt-1 opacity-90">
              Push{" "}
              <code className="font-mono text-[12px]">
                0001_schema_and_rls.sql
              </code>{" "}
              and{" "}
              <code className="font-mono text-[12px]">
                0002_financial_rpcs.sql
              </code>{" "}
              to Supabase to view your monthly summary and charts.
            </p>
          </section>
        ) : null}

        {data.loadError ? (
          <section className="rounded-2xl border border-[var(--semantic-danger)]/30 bg-[var(--semantic-danger-bg)] p-4 text-[13px] font-medium text-[var(--semantic-danger)]">
            {data.loadError}
          </section>
        ) : null}

        {/* Category breakdown chart pinned at top of /summary */}
        <CategoryPieChart
          rows={biggestCategories}
          totalSpentCents={planSummary.totalSpentCents}
          currencyCode={data.currencyCode}
          selectedMonthKey={data.selectedMonthKey}
          currentMonthKey={data.currentMonthKey}
          isDark={isDark}
        />

        {/* Subtitle & Comparison Window Toggle */}
        <div className="flex flex-col gap-2.5">
          <div>
            <p className="text-[13px] font-medium text-[var(--text-secondary)]">
              Monthly Summary · Own share only · Savings excluded
            </p>
          </div>

          {data.isMonthInProgress ? (
            <div
              role="group"
              aria-label="Comparison window"
              className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
            >
              <button
                type="button"
                aria-pressed={comparisonMode === "same_days"}
                onClick={() => setComparisonMode("same_days")}
                className={`min-h-[44px] rounded-xl px-3 text-[14px] font-semibold transition active:scale-[0.98] ${
                  comparisonMode === "same_days"
                    ? "bg-[var(--accent-primary)] text-[var(--accent-ink)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Same days
              </button>
              <button
                type="button"
                aria-pressed={comparisonMode === "full_month"}
                onClick={() => setComparisonMode("full_month")}
                className={`min-h-[44px] rounded-xl px-3 text-[14px] font-semibold transition active:scale-[0.98] ${
                  comparisonMode === "full_month"
                    ? "bg-[var(--accent-primary)] text-[var(--accent-ink)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Full month
              </button>
            </div>
          ) : null}
        </div>

        <MonthlySummaryCards
          currencyCode={data.currencyCode}
          selectedMonthKey={data.selectedMonthKey}
          currentMonthKey={data.currentMonthKey}
          isDark={isDark}
          planSummary={planSummary}
          overallDelta={overallDelta}
          comparisonWindow={comparisonWindow}
          biggestCategories={biggestCategories}
          mostChangedCategories={mostChangedCategories}
          salarySummary={salarySummary}
          liveOwedToYouCents={data.liveOwedToYouCents}
          liveYouOweCents={data.liveYouOweCents}
        />

        <PrevMonthBarChart
          rows={comparisonChartRows}
          comparisonWindow={comparisonWindow}
          currencyCode={data.currencyCode}
          isDark={isDark}
        />

        <SixMonthTrendChart
          points={sixMonthTrendPoints}
          totalPlannedCents={planSummary.totalPlannedCents}
          currencyCode={data.currencyCode}
          isDark={isDark}
        />
      </main>

      <BottomNav />
    </div>
  );
}
