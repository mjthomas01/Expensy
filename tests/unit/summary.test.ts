import { describe, expect, it } from "vitest";
import { getLastSixMonthKeys } from "@/lib/dates";
import {
  buildFilteredHomeHref,
  calculateBiggestCategories,
  calculateCategoryTotalsInRange,
  calculateMonthlySalarySummary,
  calculateMostChangedCategories,
  calculatePreviousMonthComparisonData,
  calculateSixMonthTrend,
  calculateSummaryDelta,
  formatAxisCurrency,
  getCategoryColor,
  resolveComparisonWindow,
} from "@/lib/summary";
import type { Category } from "@/types/database";

function makeCategory(
  overrides: Partial<Category> & { id: string; name: string },
): Category {
  return {
    user_id: "user-1",
    slug: overrides.name.toLowerCase().replace(/\s+/g, "_"),
    planned_amount_cents: 0,
    sort_order: 10,
    is_system_default: false,
    first_log_plan_prompt_pending: false,
    created_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("resolveComparisonWindow", () => {
  it("defaults to Same days while the current month is in progress", () => {
    const window = resolveComparisonWindow("2026-12", "2026-12-19", "same_days");
    expect(window).toEqual({
      mode: "same_days",
      isMonthInProgress: true,
      currentRange: { start: "2026-12-01", end: "2026-12-19" },
      previousRange: { start: "2026-11-01", end: "2026-11-19" },
      currentShortLabel: "1–19 Dec",
      previousShortLabel: "1–19 Nov",
      descriptionLabel: "1–19 Dec vs 1–19 Nov",
    });
  });

  it("clamps shorter previous months cleanly in Same days mode (e.g. Mar 30 vs Feb 28)", () => {
    const window = resolveComparisonWindow("2026-03", "2026-03-30", "same_days");
    expect(window).toEqual({
      mode: "same_days",
      isMonthInProgress: true,
      currentRange: { start: "2026-03-01", end: "2026-03-30" },
      previousRange: { start: "2026-02-01", end: "2026-02-28" },
      currentShortLabel: "1–30 Mar",
      previousShortLabel: "1–28 Feb",
      descriptionLabel: "1–30 Mar vs 1–28 Feb",
    });
  });

  it("compares elapsed current month against full previous month when Full month is selected", () => {
    const window = resolveComparisonWindow("2026-12", "2026-12-19", "full_month");
    expect(window).toEqual({
      mode: "full_month",
      isMonthInProgress: true,
      currentRange: { start: "2026-12-01", end: "2026-12-19" },
      previousRange: { start: "2026-11-01", end: "2026-11-30" },
      currentShortLabel: "1–19 Dec",
      previousShortLabel: "Full Nov",
      descriptionLabel: "1–19 Dec vs full Nov",
    });
  });

  it("forces full-month comparison when viewing a completed past month", () => {
    const window = resolveComparisonWindow("2026-10", "2026-12-19", "same_days");
    expect(window).toEqual({
      mode: "full_month",
      isMonthInProgress: false,
      currentRange: { start: "2026-10-01", end: "2026-10-31" },
      previousRange: { start: "2026-09-01", end: "2026-09-30" },
      currentShortLabel: "Oct",
      previousShortLabel: "Sep",
      descriptionLabel: "October 2026 vs September 2026",
    });
  });
});

describe("calculateCategoryTotalsInRange", () => {
  it("sums ONLY user_share_cents inside the exact inclusive date range", () => {
    const groceries = makeCategory({ id: "g", name: "Groceries" });
    const petrol = makeCategory({ id: "p", name: "Petrol" });

    // Even if a caller accidentally passes extra fields like total_amount_cents,
    // calculateCategoryTotalsInRange reads only user_share_cents.
    const expenses = [
      { category_id: "g", date: "2026-12-01", user_share_cents: 4500 },
      { category_id: "g", date: "2026-12-19", user_share_cents: 2250 },
      { category_id: "g", date: "2026-12-20", user_share_cents: 9999 }, // outside window
      { category_id: "p", date: "2026-11-30", user_share_cents: 2900 }, // cross-month petrol split share
    ];

    const totals = calculateCategoryTotalsInRange(
      [groceries, petrol],
      expenses,
      { start: "2026-12-01", end: "2026-12-19" },
    );

    expect(totals.map((t) => [t.category.id, t.spentCents])).toEqual([
      ["g", 6750],
      ["p", 0],
    ]);
  });

  it("ignores split friends' shares and never includes savings fields", () => {
    const petrol = makeCategory({ id: "p", name: "Petrol" });
    const withTotal = [
      {
        category_id: "p",
        date: "2026-12-05",
        total_amount_cents: 6000, // €60 paid from AIB
        user_share_cents: 2900, // €29 Melvin's own share
      },
    ];
    const totals = calculateCategoryTotalsInRange(
      [petrol],
      withTotal,
      { start: "2026-12-01", end: "2026-12-31" },
    );
    expect(totals[0]?.spentCents).toBe(2900);
  });
});

describe("calculateSummaryDelta", () => {
  it("handles increases, decreases, identical totals, and zero baseline", () => {
    expect(calculateSummaryDelta(12000, 10000)).toEqual({
      currentCents: 12000,
      previousCents: 10000,
      deltaCents: 2000,
      direction: "up",
      percentChange: 20,
    });

    expect(calculateSummaryDelta(7500, 10000)).toEqual({
      currentCents: 7500,
      previousCents: 10000,
      deltaCents: -2500,
      direction: "down",
      percentChange: -25,
    });

    expect(calculateSummaryDelta(5000, 5000)).toEqual({
      currentCents: 5000,
      previousCents: 5000,
      deltaCents: 0,
      direction: "flat",
      percentChange: 0,
    });

    expect(calculateSummaryDelta(3000, 0)).toEqual({
      currentCents: 3000,
      previousCents: 0,
      deltaCents: 3000,
      direction: "up",
      percentChange: null,
    });
  });
});

describe("calculateBiggestCategories & calculateMostChangedCategories", () => {
  const housing = makeCategory({ id: "h", name: "Housing" });
  const groceries = makeCategory({ id: "g", name: "Groceries" });
  const petrol = makeCategory({ id: "p", name: "Petrol" });
  const eatingOut = makeCategory({ id: "e", name: "Eating out" });
  const health = makeCategory({ id: "he", name: "Health" });

  it("ranks biggest categories descending and excludes zero-spend categories", () => {
    const totals = [
      { category: housing, categoryIndex: 0, spentCents: 50000 },
      { category: groceries, categoryIndex: 1, spentCents: 15000 },
      { category: petrol, categoryIndex: 2, spentCents: 0 },
      { category: eatingOut, categoryIndex: 3, spentCents: 35000 },
    ];

    const biggest = calculateBiggestCategories(totals, 100000);
    expect(biggest.map((r) => [r.category.id, r.spentCents, r.sharePercent])).toEqual([
      ["h", 50000, 50],
      ["e", 35000, 35],
      ["g", 15000, 15],
    ]);
  });

  it("ranks most-changed categories by absolute delta and excludes unchanged", () => {
    const current = [
      { category: housing, categoryIndex: 0, spentCents: 50000 }, // flat
      { category: groceries, categoryIndex: 1, spentCents: 14000 }, // +€40
      { category: petrol, categoryIndex: 2, spentCents: 0 }, // -€50 (dropped)
      { category: eatingOut, categoryIndex: 3, spentCents: 8000 }, // +€15
      { category: health, categoryIndex: 4, spentCents: 2000 }, // +€20 (new)
    ];
    const previous = [
      { category: housing, categoryIndex: 0, spentCents: 50000 },
      { category: groceries, categoryIndex: 1, spentCents: 10000 },
      { category: petrol, categoryIndex: 2, spentCents: 5000 },
      { category: eatingOut, categoryIndex: 3, spentCents: 6500 },
      { category: health, categoryIndex: 4, spentCents: 0 },
    ];

    const changed = calculateMostChangedCategories(current, previous);
    expect(
      changed.map((r) => [r.category.id, r.deltaCents, r.direction, r.percentChange]),
    ).toEqual([
      ["p", -5000, "down", -100],
      ["g", 4000, "up", 40],
      ["he", 2000, "up", null],
      ["e", 1500, "up", 23],
    ]);

    const chartRows = calculatePreviousMonthComparisonData(current, previous);
    expect(chartRows.map((r) => r.categoryId)).toEqual([
      "h",
      "g",
      "e",
      "p",
      "he",
    ]);
  });
});

describe("calculateSixMonthTrend", () => {
  it("returns 6 chronological months ending in selectedMonthKey and zero-fills gaps", () => {
    const keys = getLastSixMonthKeys("2026-02");
    const expenses = [
      { category_id: "g", date: "2025-09-10", user_share_cents: 12000 },
      { category_id: "p", date: "2025-11-30", user_share_cents: 2900 },
      { category_id: "g", date: "2026-02-01", user_share_cents: 5000 },
      { category_id: "h", date: "2026-02-15", user_share_cents: 50000 },
      { category_id: "g", date: "2025-08-31", user_share_cents: 80000 }, // outside 6-month window
    ];

    const series = calculateSixMonthTrend(keys, expenses, "2026-02");
    expect(series.map((p) => [p.monthKey, p.shortLabel, p.spentCents, p.isSelectedMonth])).toEqual([
      ["2025-09", "Sep", 12000, false],
      ["2025-10", "Oct", 0, false],
      ["2025-11", "Nov", 2900, false],
      ["2025-12", "Dec", 0, false],
      ["2026-01", "Jan", 0, false],
      ["2026-02", "Feb", 55000, true],
    ]);
  });
});

describe("calculateMonthlySalarySummary", () => {
  it("sums only gross salary entries in the selected month", () => {
    const result = calculateMonthlySalarySummary(
      [
        { date: "2026-12-03", amount_cents: 65000 },
        { date: "2026-12-10", amount_cents: 65000 },
        { date: "2026-11-26", amount_cents: 65000 }, // previous month
      ],
      "2026-12",
    );
    expect(result).toEqual({
      totalCents: 130000,
      entryCount: 2,
    });
  });
});

describe("buildFilteredHomeHref & chart formatting helpers", () => {
  it("omits ?month= for current month and includes it for past months", () => {
    expect(buildFilteredHomeHref("2026-12", "2026-12", "cat-1")).toBe(
      "/?category=cat-1#expenses",
    );
    expect(buildFilteredHomeHref("2026-11", "2026-12", "cat-1")).toBe(
      "/?month=2026-11&category=cat-1#expenses",
    );
  });

  it("formats compact axis ticks and cycles palette safely", () => {
    expect(formatAxisCurrency(0, "€")).toBe("€0");
    expect(formatAxisCurrency(50000, "€")).toBe("€500");
    expect(formatAxisCurrency(120000, "£")).toBe("£1.2k");
    expect(formatAxisCurrency(200000, "$")).toBe("$2k");
    expect(getCategoryColor(0, false)).not.toBe(getCategoryColor(1, false));
    expect(getCategoryColor(14, false)).toBe(getCategoryColor(0, false));
    expect(getCategoryColor(0, true)).toBe("#60A5FA");
  });
});
