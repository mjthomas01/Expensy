import type { SavingsEntry, SavingsGoal } from "@/types/database";

export interface SavingsSummary {
  totalSavedCents: number;
  openingTotalCents: number;
  depositsTotalCents: number;
  withdrawalsTotalCents: number;
  entryCount: number;
  hasGoal: boolean;
  targetCents: number;
  remainingCents: number;
  surplusCents: number;
  progressPercent: number;
  progressBarPercent: number;
  goalReached: boolean;
}

/**
 * Computes exact integer-cent savings totals and goal progress.
 * Uses BigInt arithmetic internally so totals never drift.
 * Strictly isolated from accounts, spending, monthly plan, summary, and charts.
 */
export function calculateSavingsSummary(
  entries: readonly SavingsEntry[],
  goal: SavingsGoal | null,
): SavingsSummary {
  let openingBig = 0n;
  let depositsBig = 0n;
  let withdrawalsBig = 0n;

  for (const entry of entries) {
    const amountBig = BigInt(entry.amount_cents);
    if (entry.entry_type === "opening") {
      openingBig += amountBig;
    } else if (entry.entry_type === "deposit") {
      depositsBig += amountBig;
    } else {
      withdrawalsBig += amountBig;
    }
  }

  const totalBig = openingBig + depositsBig - withdrawalsBig;
  const hasGoal = goal !== null && goal.target_amount_cents > 0;
  const targetBig = hasGoal ? BigInt(goal.target_amount_cents) : 0n;

  let remainingBig = 0n;
  let surplusBig = 0n;
  let progressPercent = 0;
  let progressBarPercent = 0;
  let goalReached = false;

  if (hasGoal && targetBig > 0n) {
    if (totalBig >= targetBig) {
      goalReached = true;
      surplusBig = totalBig - targetBig;
      remainingBig = 0n;
    } else {
      remainingBig = targetBig - totalBig;
      surplusBig = 0n;
    }

    if (totalBig <= 0n) {
      progressPercent = 0;
      progressBarPercent = 0;
    } else {
      // Integer rounding: floor((total * 100 + target / 2) / target)
      progressPercent = Number(
        (totalBig * 100n + targetBig / 2n) / targetBig,
      );
      progressBarPercent = Math.min(100, progressPercent);
    }
  }

  return {
    totalSavedCents: Number(totalBig),
    openingTotalCents: Number(openingBig),
    depositsTotalCents: Number(depositsBig),
    withdrawalsTotalCents: Number(withdrawalsBig),
    entryCount: entries.length,
    hasGoal,
    targetCents: Number(targetBig),
    remainingCents: Number(remainingBig),
    surplusCents: Number(surplusBig),
    progressPercent,
    progressBarPercent,
    goalReached,
  };
}
