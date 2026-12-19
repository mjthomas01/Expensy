import { describe, expect, it } from "vitest";
import { calculateSavingsSummary } from "@/lib/savings";
import type { SavingsEntry, SavingsGoal } from "@/types/database";

function makeEntry(
  partial: Partial<SavingsEntry> & Pick<SavingsEntry, "id" | "entry_type" | "amount_cents">,
): SavingsEntry {
  return {
    user_id: "user-1",
    linked_account_id: partial.entry_type === "opening" ? null : "aib",
    date: "2026-12-01",
    note: null,
    created_at: "",
    updated_at: "",
    ...partial,
  };
}

const GOAL: SavingsGoal = {
  id: "goal-1",
  user_id: "user-1",
  name: "Emergency fund",
  target_amount_cents: 100000, // €1,000.00
  updated_at: "",
};

describe("calculateSavingsSummary", () => {
  it("computes empty state cleanly with no goal", () => {
    expect(calculateSavingsSummary([], null)).toEqual({
      totalSavedCents: 0,
      openingTotalCents: 0,
      depositsTotalCents: 0,
      withdrawalsTotalCents: 0,
      entryCount: 0,
      hasGoal: false,
      targetCents: 0,
      remainingCents: 0,
      surplusCents: 0,
      progressPercent: 0,
      progressBarPercent: 0,
      goalReached: false,
    });
  });

  it("computes exact totals, remaining, and rounded integer percentage", () => {
    const summary = calculateSavingsSummary(
      [
        makeEntry({ id: "1", entry_type: "opening", amount_cents: 30000 }),
        makeEntry({ id: "2", entry_type: "deposit", amount_cents: 12550 }),
        makeEntry({ id: "3", entry_type: "withdrawal", amount_cents: 5025 }),
      ],
      GOAL,
    );

    expect(summary.totalSavedCents).toBe(37525);
    expect(summary.remainingCents).toBe(62475);
    expect(summary.surplusCents).toBe(0);
    expect(summary.progressPercent).toBe(38);
    expect(summary.progressBarPercent).toBe(38);
    expect(summary.goalReached).toBe(false);
  });

  it("handles reached and exceeded goals accurately, clamping bar width to 100%", () => {
    const summary = calculateSavingsSummary(
      [
        makeEntry({ id: "1", entry_type: "opening", amount_cents: 100000 }),
        makeEntry({ id: "2", entry_type: "deposit", amount_cents: 25000 }),
      ],
      GOAL,
    );

    expect(summary.totalSavedCents).toBe(125000);
    expect(summary.remainingCents).toBe(0);
    expect(summary.surplusCents).toBe(25000);
    expect(summary.progressPercent).toBe(125);
    expect(summary.progressBarPercent).toBe(100);
    expect(summary.goalReached).toBe(true);
  });

  it("clamps negative totals to 0% progress", () => {
    const summary = calculateSavingsSummary(
      [makeEntry({ id: "1", entry_type: "withdrawal", amount_cents: 5000 })],
      GOAL,
    );

    expect(summary.totalSavedCents).toBe(-5000);
    expect(summary.remainingCents).toBe(105000);
    expect(summary.progressPercent).toBe(0);
    expect(summary.progressBarPercent).toBe(0);
    expect(summary.goalReached).toBe(false);
  });
});
