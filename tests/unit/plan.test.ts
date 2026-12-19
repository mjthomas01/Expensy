import { describe, expect, it } from "vitest";
import { formatDisplayDate, formatMonthLabel } from "@/lib/dates";
import { centsToInputString } from "@/lib/money";
import {
  calculateCategoryPlanRows,
  calculateOverallPlanSummary,
  computeProjectedAccountBalance,
  generateCategorySlug,
} from "@/lib/plan";
import { mapSupabaseError } from "@/lib/supabase/errors";
import type { Category } from "@/types/database";

function makeCategory(overrides: Partial<Category> & { id: string; name: string }): Category {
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

describe("calculateCategoryPlanRows", () => {
  it("counts user_share_cents only and classifies status thresholds accurately", () => {
    const groceries = makeCategory({
      id: "cat-groceries",
      name: "Groceries",
      planned_amount_cents: 10000,
    });
    const petrol = makeCategory({
      id: "cat-petrol",
      name: "Petrol",
      planned_amount_cents: 5000,
    });
    const eatingOut = makeCategory({
      id: "cat-eating",
      name: "Eating out",
      planned_amount_cents: 7000,
    });
    const shopping = makeCategory({
      id: "cat-shopping",
      name: "Shopping",
      planned_amount_cents: 0,
    });
    const health = makeCategory({
      id: "cat-health",
      name: "Health",
      planned_amount_cents: 0,
    });

    const rows = calculateCategoryPlanRows(
      [groceries, petrol, eatingOut, shopping, health],
      [
        { category_id: "cat-groceries", user_share_cents: 8500 }, // exactly 85%
        { category_id: "cat-petrol", user_share_cents: 2900 }, // e.g. split petrol share
        { category_id: "cat-eating", user_share_cents: 8550 }, // over by €15.50
        { category_id: "cat-shopping", user_share_cents: 1200 }, // unplanned spent
      ],
    );

    expect(rows[0]).toMatchObject({
      spentCents: 8500,
      remainingCents: 1500,
      overByCents: 0,
      percentOfPlan: 85,
      barFillPercent: 85,
      status: "near_limit",
    });

    expect(rows[1]).toMatchObject({
      spentCents: 2900,
      remainingCents: 2100,
      overByCents: 0,
      percentOfPlan: 58,
      status: "on_track",
    });

    expect(rows[2]).toMatchObject({
      spentCents: 8550,
      remainingCents: -1550,
      overByCents: 1550,
      percentOfPlan: 122,
      barFillPercent: 100,
      status: "over_plan",
    });

    expect(rows[3]).toMatchObject({
      spentCents: 1200,
      remainingCents: -1200,
      overByCents: 1200,
      percentOfPlan: null,
      barFillPercent: 100,
      status: "unplanned_spent",
    });

    expect(rows[4]).toMatchObject({
      spentCents: 0,
      remainingCents: 0,
      overByCents: 0,
      percentOfPlan: null,
      barFillPercent: 0,
      status: "unplanned_empty",
    });
  });
});

describe("calculateOverallPlanSummary", () => {
  it("computes daily average and projected end-of-month pace for an in-progress month", () => {
    const categories = [
      makeCategory({ id: "c1", name: "Housing", planned_amount_cents: 50000 }),
      makeCategory({ id: "c2", name: "Groceries", planned_amount_cents: 33000 }),
    ];
    const rows = calculateCategoryPlanRows(categories, [
      { category_id: "c1", user_share_cents: 30000 },
    ]);

    const summary = calculateOverallPlanSummary(rows, 10, 30, true);
    expect(summary).toMatchObject({
      totalPlannedCents: 83000,
      totalSpentCents: 30000,
      totalRemainingCents: 53000,
      overByCents: 0,
      percentOfPlan: 36,
      dailyAverageCents: 3000,
      projectedMonthEndCents: 90000,
      paceVarianceCents: -7000,
      paceStatus: "over_pace",
    });
  });

  it("uses actual spent (not extrapolated) for past months", () => {
    const categories = [
      makeCategory({ id: "c1", name: "Housing", planned_amount_cents: 50000 }),
    ];
    const rows = calculateCategoryPlanRows(categories, [
      { category_id: "c1", user_share_cents: 40000 },
    ]);

    const summary = calculateOverallPlanSummary(rows, 30, 30, false);
    expect(summary.projectedMonthEndCents).toBe(40000);
    expect(summary.paceVarianceCents).toBe(10000);
    expect(summary.paceStatus).toBe("on_pace");
    expect(summary.dailyAverageCents).toBe(1333);
  });

  it("reports no_plan cleanly when total plan is zero", () => {
    const categories = [
      makeCategory({ id: "c1", name: "Other", planned_amount_cents: 0 }),
    ];
    const rows = calculateCategoryPlanRows(categories, [
      { category_id: "c1", user_share_cents: 2500 },
    ]);
    const summary = calculateOverallPlanSummary(rows, 5, 31, true);
    expect(summary.percentOfPlan).toBeNull();
    expect(summary.paceStatus).toBe("no_plan");
  });
});

describe("computeProjectedAccountBalance", () => {
  it("returns null for uninitialized accounts", () => {
    expect(
      computeProjectedAccountBalance({
        accountId: "aib",
        currentBalanceCents: 0,
        isInitialized: false,
        newAmountCents: 2500,
        selectedAccountId: "aib",
      }),
    ).toBeNull();
  });

  it("deducts full amount from selected account and allows negative/overdrawn preview", () => {
    expect(
      computeProjectedAccountBalance({
        accountId: "aib",
        currentBalanceCents: 1000,
        isInitialized: true,
        newAmountCents: 2550,
        selectedAccountId: "aib",
      }),
    ).toBe(-1550);

    expect(
      computeProjectedAccountBalance({
        accountId: "revolut",
        currentBalanceCents: 5000,
        isInitialized: true,
        newAmountCents: 2550,
        selectedAccountId: "aib",
      }),
    ).toBe(5000);
  });

  it("handles edit amount changes and account swaps accurately", () => {
    // Previously €40 from AIB; now editing to €55 from Revolut
    const aibProjected = computeProjectedAccountBalance({
      accountId: "aib",
      currentBalanceCents: 6000,
      isInitialized: true,
      newAmountCents: 5500,
      selectedAccountId: "revolut",
      existingExpense: { account_id: "aib", total_amount_cents: 4000 },
    });
    const revolutProjected = computeProjectedAccountBalance({
      accountId: "revolut",
      currentBalanceCents: 10000,
      isInitialized: true,
      newAmountCents: 5500,
      selectedAccountId: "revolut",
      existingExpense: { account_id: "aib", total_amount_cents: 4000 },
    });

    expect(aibProjected).toBe(10000);
    expect(revolutProjected).toBe(4500);
  });
});

describe("generateCategorySlug", () => {
  it("normalizes names and avoids slug collisions", () => {
    expect(generateCategorySlug("Car & NCT!")).toBe("car_nct");
    expect(generateCategorySlug("Café", [])).toBe("cafe");
    expect(generateCategorySlug("Gym", ["gym"])).toBe("gym_2");
    expect(generateCategorySlug("Gym", ["gym", "gym_2"])).toBe("gym_3");
  });
});

describe("centsToInputString and date display helpers", () => {
  it("formats cents back to exact decimal input strings without floating point", () => {
    expect(centsToInputString(50000)).toBe("500");
    expect(centsToInputString(50000, { trimWholeZeros: false })).toBe("500.00");
    expect(centsToInputString(3550)).toBe("35.50");
    expect(centsToInputString(-1205)).toBe("-12.05");
    expect(centsToInputString(0)).toBe("0");
  });

  it("formats month labels and display dates cleanly", () => {
    expect(formatMonthLabel("2026-12")).toBe("December 2026");
    expect(formatMonthLabel("2026-01")).toBe("January 2026");
    expect(formatDisplayDate("2026-12-19")).toBe("19 Dec");
    expect(formatDisplayDate("2026-11-30", { includeYear: true })).toBe(
      "30 Nov 2026",
    );
  });
});

describe("mapSupabaseError", () => {
  it("maps lock hints to clear user-facing messages", () => {
    const mapped = mapSupabaseError({
      hint: "REPAID_SHARE_LOCKED",
      message: "REPAID_SHARE_LOCKED: details",
    });
    expect(mapped.code).toBe("REPAID_SHARE_LOCKED");
    expect(mapped.message).toMatch(/Mark them unpaid before editing/i);
  });
});
