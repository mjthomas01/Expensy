import { describe, expect, it } from "vitest";
import {
  buildDebtOverview,
  deriveDebtItemViews,
  formatDebtSourceLabel,
  getAvailablePetrolSplitCapacity,
  getRepaymentAccountPromptLabel,
} from "@/lib/debts";
import { computeSplitSummary } from "@/components/expenses/SplitHelper";
import type {
  DebtItem,
  DebtOffset,
  DebtRepayment,
  Person,
} from "@/types/database";

const ayush: Person = {
  id: "p-ayush",
  user_id: "u1",
  name: "Ayush",
  created_at: "2026-11-01T00:00:00Z",
};

const john: Person = {
  id: "p-john",
  user_id: "u1",
  name: "John",
  created_at: "2026-11-01T00:00:00Z",
};

function makeDebt(
  overrides: Partial<DebtItem> & { id: string; person_id: string },
): DebtItem {
  return {
    user_id: "u1",
    direction: "owed_to_you",
    source_type: "expense_split",
    source_id: "src-1",
    linked_expense_id: "exp-1",
    description: "Dinner",
    date: "2026-12-01",
    original_amount_cents: 1000,
    created_at: "2026-12-01T12:00:00Z",
    updated_at: "2026-12-01T12:00:00Z",
    ...overrides,
  };
}

describe("deriveDebtItemViews and buildDebtOverview", () => {
  it("subtracts partial repayments and FIFO offsets, sets lock flags and days outstanding", () => {
    const items: DebtItem[] = [
      makeDebt({
        id: "d1",
        person_id: "p-ayush",
        date: "2026-12-01",
        original_amount_cents: 2000,
      }),
      makeDebt({
        id: "d2",
        person_id: "p-ayush",
        direction: "you_owe",
        source_type: "paid_for_me_overflow",
        date: "2026-12-10",
        original_amount_cents: 500,
      }),
      makeDebt({
        id: "d3",
        person_id: "p-john",
        source_type: "petrol_split",
        date: "2026-12-02",
        original_amount_cents: 200,
      }),
    ];

    const repayments: DebtRepayment[] = [
      {
        id: "r1",
        user_id: "u1",
        debt_item_id: "d1",
        account_id: "aib",
        amount_cents: 600,
        repayment_batch_id: null,
        paid_at: "2026-12-05T10:00:00Z",
      },
    ];

    const offsets: DebtOffset[] = [
      {
        id: "o1",
        user_id: "u1",
        paid_for_me_expense_id: "exp-pfm",
        cleared_debt_item_id: "d1",
        amount_cents: 400,
        created_at: "2026-12-10T10:00:00Z",
      },
    ];

    const views = deriveDebtItemViews(
      items,
      [ayush, john],
      repayments,
      offsets,
      "2026-12-19",
    );
    const d1 = views.find((v) => v.item.id === "d1")!;
    expect(d1).toMatchObject({
      repaidCents: 600,
      offsetCents: 400,
      remainingCents: 1000,
      daysOutstanding: 18,
      isSettled: false,
      isRepaidLocked: true,
      isOffsetLocked: true,
    });

    const overview = buildDebtOverview(views, [ayush, john]);
    expect(overview.totalOwedToYouCents).toBe(1200);
    expect(overview.totalYouOweCents).toBe(500);
    expect(overview.netOverallCents).toBe(700);
    expect(overview.hasAnyTwoWay).toBe(true);

    const ayushSummary = overview.personSummaries.find(
      (p) => p.person.id === "p-ayush",
    )!;
    expect(ayushSummary.hasTwoWay).toBe(true);
    expect(ayushSummary.owedToYouCents).toBe(1000);
    expect(ayushSummary.youOweCents).toBe(500);
    expect(ayushSummary.netCents).toBe(500);

    const johnSummary = overview.personSummaries.find(
      (p) => p.person.id === "p-john",
    )!;
    expect(johnSummary.hasTwoWay).toBe(false);
    expect(johnSummary.netCents).toBe(200);
  });

  it("formats debt source labels and repayment account prompt labels accurately", () => {
    expect(formatDebtSourceLabel("expense_split")).toBe("Split");
    expect(formatDebtSourceLabel("petrol_split")).toBe("Petrol split");
    expect(formatDebtSourceLabel("paid_for_me_overflow")).toBe(
      "Paid for me extra",
    );
    expect(formatDebtSourceLabel("manual")).toBe("Manual");

    expect(getRepaymentAccountPromptLabel("owed_to_you")).toBe("Paid into");
    expect(getRepaymentAccountPromptLabel("you_owe")).toBe("Paid from");
  });
});

describe("getAvailablePetrolSplitCapacity", () => {
  it("subtracts other petrol splits and adds back the edited split", () => {
    const existing = [
      { petrol_split_id: "ps-1", total_cents: 600 },
      { petrol_split_id: "ps-2", total_cents: 400 },
    ];
    expect(getAvailablePetrolSplitCapacity(3500, existing, null)).toBe(2500);
    expect(getAvailablePetrolSplitCapacity(3500, existing, "ps-1")).toBe(3100);
  });
});

describe("computeSplitSummary", () => {
  const twoRows = [
    { key: "1", person: { mode: "existing" as const, personId: "p-john" }, amount: "" },
    { key: "2", person: { mode: "existing" as const, personId: "p-ayush" }, amount: "" },
  ];

  it("distributes equal-split remainders deterministically", () => {
    const result = computeSplitSummary(1000, "equal", twoRows, "", "", "EUR");
    expect(result.isValid).toBe(true);
    expect(result.userShareCents).toBe(334);
    expect(result.resolvedRowCents).toEqual([333, 333]);
    expect(result.friendsTotalCents).toBe(666);
  });

  it("computes personal + common splits and flags sum mismatch", () => {
    const mismatch = computeSplitSummary(
      2000,
      "personal_common",
      twoRows,
      "5",
      "10",
      "EUR",
    );
    expect(mismatch.isValid).toBe(false);
    expect(mismatch.validationError).toContain("€15.00");

    const ok = computeSplitSummary(
      2000,
      "personal_common",
      twoRows,
      "5",
      "15",
      "EUR",
    );
    expect(ok.isValid).toBe(true);
    expect(ok.userShareCents).toBe(1000);
    expect(ok.resolvedRowCents).toEqual([500, 500]);
  });

  it("rejects custom friend shares exceeding total paid", () => {
    const overRows = [
      { key: "1", person: { mode: "existing" as const, personId: "p-john" }, amount: "12" },
      { key: "2", person: { mode: "existing" as const, personId: "p-ayush" }, amount: "10" },
    ];
    const result = computeSplitSummary(2000, "custom", overRows, "", "", "GBP");
    expect(result.isValid).toBe(false);
    expect(result.validationError).toContain("£22.00");
    expect(result.validationError).toContain("£20.00");
  });
});
