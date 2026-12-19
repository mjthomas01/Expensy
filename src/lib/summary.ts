import {
  formatDisplayDate,
  formatMonthLabel,
  getMonthDateRange,
  getMonthKey,
  getPreviousMonthKey,
  getSameDaysComparisonRange,
  type DateRange,
} from "@/lib/dates";
import { assertSafeIntegerCents, sumCents } from "@/lib/money";
import type { Category, Expense, SalaryEntry } from "@/types/database";

export type ComparisonMode = "same_days" | "full_month";

export type SummaryExpenseSlice = Pick<
  Expense,
  "category_id" | "date" | "user_share_cents"
>;

export type SummarySalarySlice = Pick<SalaryEntry, "date" | "amount_cents">;

/**
 * Colorblind-friendly, distinct categorical palette calibrated for legibility
 * on both light (#FFFFFF) and dark (#131A29) surfaces.
 */
export const CATEGORY_CHART_COLORS = [
  "#2563EB", // Royal blue
  "#0D9488", // Teal
  "#D97706", // Amber
  "#7C3AED", // Violet
  "#DB2777", // Pink/magenta
  "#059669", // Emerald
  "#EA580C", // Orange
  "#4F46E5", // Indigo
  "#0284C7", // Sky blue
  "#CA8A04", // Mustard
  "#9333EA", // Purple
  "#16A34A", // Green
  "#E11D48", // Rose
  "#475569", // Slate
] as const;

export const CATEGORY_CHART_COLORS_DARK = [
  "#60A5FA", // Light blue
  "#2DD4BF", // Light teal
  "#FBBF24", // Light amber
  "#A78BFA", // Light violet
  "#F472B6", // Light pink
  "#34D399", // Light emerald
  "#FB923C", // Light orange
  "#818CF8", // Light indigo
  "#38BDF8", // Light sky
  "#FACC15", // Light yellow
  "#C084FC", // Light purple
  "#4ADE80", // Light green
  "#FB7185", // Light rose
  "#94A3B8", // Light slate
] as const;

export function getCategoryColor(
  index: number,
  isDark = false,
): string {
  const palette = isDark ? CATEGORY_CHART_COLORS_DARK : CATEGORY_CHART_COLORS;
  const safeIndex = Math.abs(Math.trunc(index)) % palette.length;
  return palette[safeIndex] ?? "#2563EB";
}

export interface CategoryTotalRow {
  category: Category;
  categoryIndex: number;
  spentCents: number;
}

export interface BiggestCategoryRow {
  category: Category;
  categoryIndex: number;
  spentCents: number;
  /** Whole integer share of total monthly own spending (e.g. 42 means 42%). */
  sharePercent: number;
}

export type ChangeDirection = "up" | "down" | "flat";

export interface SummaryDelta {
  currentCents: number;
  previousCents: number;
  deltaCents: number;
  direction: ChangeDirection;
  /** Whole integer percent change vs previous, or null when previousCents === 0. */
  percentChange: number | null;
}

export interface CategoryChangeRow {
  category: Category;
  categoryIndex: number;
  currentCents: number;
  previousCents: number;
  deltaCents: number;
  absDeltaCents: number;
  direction: ChangeDirection;
  percentChange: number | null;
}

export interface ComparisonWindowSpec {
  mode: ComparisonMode;
  isMonthInProgress: boolean;
  currentRange: DateRange;
  previousRange: DateRange;
  currentShortLabel: string;
  previousShortLabel: string;
  descriptionLabel: string;
}

export interface MonthlyTrendPoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  spentCents: number;
  isSelectedMonth: boolean;
}

export interface MonthlySalarySummary {
  totalCents: number;
  entryCount: number;
}

const SHORT_MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Exact rounded integer division for non-negative or signed BigInt values.
 * Uses half-up rounding away from zero.
 */
function divRoundBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new RangeError("Denominator must be positive.");
  }
  const negative = numerator < 0n;
  const absNum = negative ? -numerator : numerator;
  const quotient = (absNum + denominator / 2n) / denominator;
  return negative ? -quotient : quotient;
}

function getShortMonthName(monthKey: string): string {
  const monthPart = Number(monthKey.slice(5, 7));
  return SHORT_MONTH_LABELS[monthPart - 1] ?? monthKey;
}

function formatCompactDateRange(range: DateRange): string {
  const startDay = Number(range.start.slice(8, 10));
  const endDay = Number(range.end.slice(8, 10));
  const monthName = getShortMonthName(range.start.slice(0, 7));
  if (startDay === endDay) {
    return `${startDay} ${monthName}`;
  }
  return `${startDay}–${endDay} ${monthName}`;
}

/**
 * Computes the exact comparison windows for "Same days" vs "Full month".
 * Automatically forces full-month comparison when viewing a past month or
 * when the current month is on its final day.
 */
export function resolveComparisonWindow(
  selectedMonthKey: string,
  todayDublin: string,
  requestedMode: ComparisonMode,
): ComparisonWindowSpec {
  const sameDays = getSameDaysComparisonRange(selectedMonthKey, todayDublin);
  const prevMonthKey = getPreviousMonthKey(selectedMonthKey);
  const fullPrevRange = getMonthDateRange(prevMonthKey);
  const fullCurrentRange = getMonthDateRange(selectedMonthKey);

  const selectedShort = getShortMonthName(selectedMonthKey);
  const prevShort = getShortMonthName(prevMonthKey);

  if (!sameDays.isMonthInProgress) {
    return {
      mode: "full_month",
      isMonthInProgress: false,
      currentRange: fullCurrentRange,
      previousRange: fullPrevRange,
      currentShortLabel: selectedShort,
      previousShortLabel: prevShort,
      descriptionLabel: `${formatMonthLabel(selectedMonthKey)} vs ${formatMonthLabel(prevMonthKey)}`,
    };
  }

  if (requestedMode === "full_month") {
    const currentLabel = formatCompactDateRange(sameDays.current);
    return {
      mode: "full_month",
      isMonthInProgress: true,
      currentRange: sameDays.current,
      previousRange: fullPrevRange,
      currentShortLabel: currentLabel,
      previousShortLabel: `Full ${prevShort}`,
      descriptionLabel: `${currentLabel} vs full ${prevShort}`,
    };
  }

  const currentLabel = formatCompactDateRange(sameDays.current);
  const previousLabel = formatCompactDateRange(sameDays.previous);
  return {
    mode: "same_days",
    isMonthInProgress: true,
    currentRange: sameDays.current,
    previousRange: sameDays.previous,
    currentShortLabel: currentLabel,
    previousShortLabel: previousLabel,
    descriptionLabel: `${currentLabel} vs ${previousLabel}`,
  };
}

/**
 * Filters expenses to an inclusive ISO date range and sums ONLY Melvin's
 * own share (`user_share_cents`) per category. Exact integer/BigInt math.
 */
export function calculateCategoryTotalsInRange(
  categories: readonly Category[],
  expenses: readonly SummaryExpenseSlice[],
  range: DateRange,
): CategoryTotalRow[] {
  const buckets = new Map<string, number[]>();

  for (const expense of expenses) {
    if (expense.date < range.start || expense.date > range.end) {
      continue;
    }
    const share = Number(expense.user_share_cents);
    assertSafeIntegerCents(share, "user_share_cents");
    const bucket = buckets.get(expense.category_id);
    if (bucket) {
      bucket.push(share);
    } else {
      buckets.set(expense.category_id, [share]);
    }
  }

  return categories.map((category, categoryIndex) => ({
    category,
    categoryIndex,
    spentCents: sumCents(buckets.get(category.id) ?? []),
  }));
}

/**
 * Computes exact cent delta and rounded integer percentage change between two
 * own-spending totals. Returns percentChange = null when previousCents === 0.
 */
export function calculateSummaryDelta(
  currentCents: number,
  previousCents: number,
): SummaryDelta {
  assertSafeIntegerCents(currentCents, "currentCents");
  assertSafeIntegerCents(previousCents, "previousCents");

  const deltaCents = Number(BigInt(currentCents) - BigInt(previousCents));
  const direction: ChangeDirection =
    deltaCents > 0 ? "up" : deltaCents < 0 ? "down" : "flat";

  const percentChange =
    previousCents > 0
      ? Number(
          divRoundBigInt(BigInt(deltaCents) * 100n, BigInt(previousCents)),
        )
      : null;

  return {
    currentCents,
    previousCents,
    deltaCents,
    direction,
    percentChange,
  };
}

/**
 * Ranks non-zero spending categories highest first, computing each category's
 * integer share percentage of total own spending.
 */
export function calculateBiggestCategories(
  categoryTotals: readonly CategoryTotalRow[],
  totalSpentCents: number,
): BiggestCategoryRow[] {
  assertSafeIntegerCents(totalSpentCents, "totalSpentCents");

  const nonZero = categoryTotals
    .filter((row) => row.spentCents > 0)
    .slice()
    .sort((a, b) => {
      if (b.spentCents !== a.spentCents) {
        return b.spentCents - a.spentCents;
      }
      return a.category.name.localeCompare(b.category.name);
    });

  return nonZero.map((row) => ({
    category: row.category,
    categoryIndex: row.categoryIndex,
    spentCents: row.spentCents,
    sharePercent:
      totalSpentCents > 0
        ? Number(
            divRoundBigInt(
              BigInt(row.spentCents) * 100n,
              BigInt(totalSpentCents),
            ),
          )
        : 0,
  }));
}

/**
 * Ranks categories with non-zero change vs previous month by largest absolute
 * cent difference (increases and decreases together).
 */
export function calculateMostChangedCategories(
  currentTotals: readonly CategoryTotalRow[],
  previousTotals: readonly CategoryTotalRow[],
): CategoryChangeRow[] {
  const prevById = new Map(
    previousTotals.map((row) => [row.category.id, row.spentCents]),
  );

  const changes: CategoryChangeRow[] = [];
  for (const row of currentTotals) {
    const previousCents = prevById.get(row.category.id) ?? 0;
    const delta = calculateSummaryDelta(row.spentCents, previousCents);
    if (delta.deltaCents === 0) {
      continue;
    }

    changes.push({
      category: row.category,
      categoryIndex: row.categoryIndex,
      currentCents: row.spentCents,
      previousCents,
      deltaCents: delta.deltaCents,
      absDeltaCents: Math.abs(delta.deltaCents),
      direction: delta.direction,
      percentChange: delta.percentChange,
    });
  }

  return changes.sort((a, b) => {
    if (b.absDeltaCents !== a.absDeltaCents) {
      return b.absDeltaCents - a.absDeltaCents;
    }
    return a.category.name.localeCompare(b.category.name);
  });
}

/**
 * Builds grouped-bar rows for categories that have spending in either window,
 * sorted by largest spend across either window so the mobile chart stays crisp.
 */
export function calculatePreviousMonthComparisonData(
  currentTotals: readonly CategoryTotalRow[],
  previousTotals: readonly CategoryTotalRow[],
): Array<{
  categoryId: string;
  name: string;
  categoryIndex: number;
  currentCents: number;
  previousCents: number;
}> {
  const prevById = new Map(
    previousTotals.map((row) => [row.category.id, row.spentCents]),
  );

  return currentTotals
    .map((row) => {
      const previousCents = prevById.get(row.category.id) ?? 0;
      return {
        categoryId: row.category.id,
        name: row.category.name,
        categoryIndex: row.categoryIndex,
        currentCents: row.spentCents,
        previousCents,
      };
    })
    .filter((row) => row.currentCents > 0 || row.previousCents > 0)
    .sort((a, b) => {
      const maxA = Math.max(a.currentCents, a.previousCents);
      const maxB = Math.max(b.currentCents, b.previousCents);
      if (maxB !== maxA) {
        return maxB - maxA;
      }
      return a.name.localeCompare(b.name);
    });
}

/**
 * Builds a 6-month chronological own-spending series ending at selectedMonthKey.
 * Uses user_share_cents exclusively and zero-fills months with no expenses.
 */
export function calculateSixMonthTrend(
  monthKeys: readonly string[],
  expenses: readonly SummaryExpenseSlice[],
  selectedMonthKey: string,
): MonthlyTrendPoint[] {
  const buckets = new Map<string, number[]>();
  for (const key of monthKeys) {
    buckets.set(key, []);
  }

  for (const expense of expenses) {
    const key = getMonthKey(expense.date);
    const bucket = buckets.get(key);
    if (!bucket) {
      continue;
    }
    const share = Number(expense.user_share_cents);
    assertSafeIntegerCents(share, "user_share_cents");
    bucket.push(share);
  }

  return monthKeys.map((monthKey) => ({
    monthKey,
    shortLabel: getShortMonthName(monthKey),
    fullLabel: formatMonthLabel(monthKey),
    spentCents: sumCents(buckets.get(monthKey) ?? []),
    isSelectedMonth: monthKey === selectedMonthKey,
  }));
}

/**
 * Sums gross salary logged in the month (`amount_cents` only).
 * Revolut transfers and hidden savings are strictly excluded.
 */
export function calculateMonthlySalarySummary(
  salaryEntries: readonly SummarySalarySlice[],
  monthKey: string,
): MonthlySalarySummary {
  const { start, end } = getMonthDateRange(monthKey);
  const matching = salaryEntries.filter(
    (entry) => entry.date >= start && entry.date <= end,
  );
  return {
    totalCents: sumCents(
      matching.map((entry) => {
        const amt = Number(entry.amount_cents);
        assertSafeIntegerCents(amt, "salary amount_cents");
        return amt;
      }),
    ),
    entryCount: matching.length,
  };
}

/**
 * Builds the Home link filtered to the active month and tapped category.
 * Lands smoothly at the #expenses section below the sticky MonthNavigator.
 */
export function buildFilteredHomeHref(
  selectedMonthKey: string,
  currentMonthKey: string,
  categoryId: string,
): string {
  const params = new URLSearchParams();
  if (selectedMonthKey !== currentMonthKey) {
    params.set("month", selectedMonthKey);
  }
  params.set("category", categoryId);
  return `/?${params.toString()}#expenses`;
}

/**
 * Formats a compact axis currency value (e.g. "€120" or "€1.2k") for mobile charts.
 * Uses integer math on whole units (only for axis ticks; never for exact financial totals).
 */
export function formatAxisCurrency(
  cents: number,
  symbol: string,
): string {
  const absCents = Math.abs(Math.round(cents));
  const prefix = cents < 0 ? "-" : "";
  const whole = Math.round(absCents / 100);
  if (whole >= 1000) {
    const tenths = Math.round(whole / 100);
    const kWhole = Math.floor(tenths / 10);
    const kFrac = tenths % 10;
    return kFrac === 0 ? `${prefix}${symbol}${kWhole}k` : `${prefix}${symbol}${kWhole}.${kFrac}k`;
  }
  return `${prefix}${symbol}${whole}`;
}

export function formatShortComparisonDay(dateStr: string): string {
  return formatDisplayDate(dateStr);
}
