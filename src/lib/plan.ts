import type { AccountId, Category, Expense } from "@/types/database";
import { assertSafeIntegerCents, sumCents } from "@/lib/money";

export type CategoryPlanStatus =
  | "unplanned_empty"
  | "unplanned_spent"
  | "on_track"
  | "near_limit"
  | "over_plan";

export interface CategoryPlanRow {
  category: Category;
  plannedCents: number;
  spentCents: number;
  remainingCents: number;
  overByCents: number;
  /** Whole integer percentage (e.g. 85 means 85%), or null when plannedCents === 0. */
  percentOfPlan: number | null;
  /** Progress bar fill clamped 0..100 for visual rendering. */
  barFillPercent: number;
  status: CategoryPlanStatus;
}

export type SpendingPaceStatus = "on_pace" | "near_plan" | "over_pace" | "no_plan";

export interface OverallPlanSummary {
  totalPlannedCents: number;
  totalSpentCents: number;
  totalRemainingCents: number;
  overByCents: number;
  percentOfPlan: number | null;
  elapsedDays: number;
  daysInMonth: number;
  isCurrentMonth: boolean;
  dailyAverageCents: number;
  projectedMonthEndCents: number;
  paceVarianceCents: number;
  paceStatus: SpendingPaceStatus;
}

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

/**
 * Computes per-category spending against plan using Melvin's own share ONLY
 * (`expense.user_share_cents`). Exact integer/BigInt math throughout.
 */
export function calculateCategoryPlanRows(
  categories: readonly Category[],
  expenses: readonly Pick<Expense, "category_id" | "user_share_cents">[],
): CategoryPlanRow[] {
  const spentByCategory = new Map<string, number[]>();
  for (const expense of expenses) {
    const share = Number(expense.user_share_cents);
    assertSafeIntegerCents(share, "user_share_cents");
    const bucket = spentByCategory.get(expense.category_id);
    if (bucket) {
      bucket.push(share);
    } else {
      spentByCategory.set(expense.category_id, [share]);
    }
  }

  return categories.map((category) => {
    const plannedCents = Number(category.planned_amount_cents);
    assertSafeIntegerCents(plannedCents, "planned_amount_cents");

    const spentList = spentByCategory.get(category.id) ?? [];
    const spentCents = sumCents(spentList);
    const remainingCents = plannedCents - spentCents;
    const overByCents = remainingCents < 0 ? -remainingCents : 0;

    if (plannedCents === 0) {
      return {
        category,
        plannedCents,
        spentCents,
        remainingCents,
        overByCents,
        percentOfPlan: null,
        barFillPercent: spentCents > 0 ? 100 : 0,
        status: spentCents > 0 ? "unplanned_spent" : "unplanned_empty",
      };
    }

    const percentOfPlan = Number(
      divRoundBigInt(BigInt(spentCents) * 100n, BigInt(plannedCents)),
    );
    const barFillPercent = Math.min(100, Math.max(0, percentOfPlan));

    let status: CategoryPlanStatus;
    if (spentCents > plannedCents) {
      status = "over_plan";
    } else if (BigInt(spentCents) * 100n >= BigInt(plannedCents) * 85n) {
      status = "near_limit";
    } else {
      status = "on_track";
    }

    return {
      category,
      plannedCents,
      spentCents,
      remainingCents,
      overByCents,
      percentOfPlan,
      barFillPercent,
      status,
    };
  });
}

/**
 * Computes overall monthly plan metrics, daily average, and spending pace
 * using exact integer/BigInt math.
 */
export function calculateOverallPlanSummary(
  rows: readonly CategoryPlanRow[],
  elapsedDays: number,
  daysInMonth: number,
  isCurrentMonth: boolean,
): OverallPlanSummary {
  const safeDaysInMonth = Math.max(1, Math.trunc(daysInMonth));
  const safeElapsedDays = Math.min(
    safeDaysInMonth,
    Math.max(1, Math.trunc(elapsedDays)),
  );

  const totalPlannedCents = sumCents(rows.map((r) => r.plannedCents));
  const totalSpentCents = sumCents(rows.map((r) => r.spentCents));
  const totalRemainingCents = totalPlannedCents - totalSpentCents;
  const overByCents = totalRemainingCents < 0 ? -totalRemainingCents : 0;

  const percentOfPlan =
    totalPlannedCents > 0
      ? Number(
          divRoundBigInt(
            BigInt(totalSpentCents) * 100n,
            BigInt(totalPlannedCents),
          ),
        )
      : null;

  const dailyAverageCents = Number(
    divRoundBigInt(BigInt(totalSpentCents), BigInt(safeElapsedDays)),
  );

  const projectedMonthEndCents = isCurrentMonth
    ? Number(
        divRoundBigInt(
          BigInt(totalSpentCents) * BigInt(safeDaysInMonth),
          BigInt(safeElapsedDays),
        ),
      )
    : totalSpentCents;

  const paceVarianceCents = totalPlannedCents - projectedMonthEndCents;

  let paceStatus: SpendingPaceStatus;
  if (totalPlannedCents === 0) {
    paceStatus = "no_plan";
  } else if (projectedMonthEndCents > totalPlannedCents) {
    paceStatus = "over_pace";
  } else if (
    BigInt(projectedMonthEndCents) * 100n >=
    BigInt(totalPlannedCents) * 85n
  ) {
    paceStatus = "near_plan";
  } else {
    paceStatus = "on_pace";
  }

  return {
    totalPlannedCents,
    totalSpentCents,
    totalRemainingCents,
    overByCents,
    percentOfPlan,
    elapsedDays: safeElapsedDays,
    daysInMonth: safeDaysInMonth,
    isCurrentMonth,
    dailyAverageCents,
    projectedMonthEndCents,
    paceVarianceCents,
    paceStatus,
  };
}

export interface ProjectedBalanceInput {
  accountId: AccountId;
  currentBalanceCents: number;
  isInitialized: boolean;
  /** Positive cents typed into the form (null/0 if invalid or empty). */
  newAmountCents: number | null;
  selectedAccountId: AccountId;
  /** When editing an existing standard expense, pass its original values so deltas cancel accurately. */
  existingExpense?: {
    account_id: AccountId | null;
    total_amount_cents: number;
  } | null;
}

/**
 * Computes the live "After: ..." projected balance for an account tile in the Expense Form.
 * Correctly accounts for:
 * - Creating a new expense (deducts full amount from selected account only)
 * - Editing amount on the same account (refunds old amount, deducts new amount)
 * - Swapping accounts on edit (refunds old account, deducts new amount from new account)
 */
export function computeProjectedAccountBalance(
  input: ProjectedBalanceInput,
): number | null {
  if (!input.isInitialized) {
    return null;
  }

  let projected = BigInt(input.currentBalanceCents);

  if (
    input.existingExpense &&
    input.existingExpense.account_id === input.accountId
  ) {
    projected += BigInt(input.existingExpense.total_amount_cents);
  }

  if (input.selectedAccountId === input.accountId && input.newAmountCents !== null) {
    projected -= BigInt(input.newAmountCents);
  }

  return Number(projected);
}

/**
 * Generates a unique-safe snake_case slug for a custom category.
 */
export function generateCategorySlug(
  name: string,
  existingSlugs: readonly string[] = [],
): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "custom_category";

  const taken = new Set(existingSlugs.map((s) => s.toLowerCase()));
  if (!taken.has(base)) {
    return base;
  }

  let counter = 2;
  while (taken.has(`${base}_${counter}`)) {
    counter += 1;
  }
  return `${base}_${counter}`;
}
