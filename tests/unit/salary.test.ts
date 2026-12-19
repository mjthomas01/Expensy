import { describe, expect, it } from "vitest";
import {
  calculateMonthlySalarySummary,
  calculateMonthlyTransferSummary,
  previewBalancesAfterSalary,
  previewBalancesAfterSavingsEntry,
  previewBalancesAfterTransfer,
} from "@/lib/salary";
import {
  accountTransferSchema,
  salaryEntrySchema,
  savingsEntrySchema,
  savingsGoalSchema,
} from "@/lib/validators";
import type { AccountTransfer, SalaryEntry } from "@/types/database";

const BASE_SALARY: SalaryEntry = {
  id: "sal-1",
  user_id: "user-1",
  date: "2026-12-17",
  amount_cents: 80000,
  revolut_transfer_cents: 25000,
  note: null,
  created_at: "",
  updated_at: "",
};

const BASE_TRANSFER: AccountTransfer = {
  id: "tr-1",
  user_id: "user-1",
  from_account_id: "aib",
  to_account_id: "revolut",
  amount_cents: 10000,
  date: "2026-12-18",
  note: null,
  created_at: "",
  updated_at: "",
};

describe("Salary & transfer helpers", () => {
  it("summarizes monthly salary entries and transfers using exact cents", () => {
    const salSummary = calculateMonthlySalarySummary([
      BASE_SALARY,
      { ...BASE_SALARY, id: "sal-2", amount_cents: 85050, revolut_transfer_cents: 0 },
    ]);
    expect(salSummary).toEqual({
      totalSalaryCents: 165050,
      totalMovedToRevolutCents: 25000,
      entryCount: 2,
    });

    const trSummary = calculateMonthlyTransferSummary([
      BASE_TRANSFER,
      {
        ...BASE_TRANSFER,
        id: "tr-2",
        from_account_id: "revolut",
        to_account_id: "aib",
        amount_cents: 3500,
      },
    ]);
    expect(trSummary).toEqual({
      totalTransferredCents: 13500,
      aibToRevolutCents: 10000,
      revolutToAibCents: 3500,
      transferCount: 2,
    });
  });

  it("projects AIB and Revolut balances for salary create and edit", () => {
    expect(
      previewBalancesAfterSalary({
        aibCurrentCents: 20000,
        revolutCurrentCents: 5000,
        newAmountCents: 80000,
        newRevolutMoveCents: 25000,
      }),
    ).toEqual({ aibAfterCents: 75000, revolutAfterCents: 30000 });

    // Edit BASE_SALARY (which already applied +55000 AIB / +25000 Revolut)
    // to 85000 with 0 Revolut move
    expect(
      previewBalancesAfterSalary({
        aibCurrentCents: 75000,
        revolutCurrentCents: 30000,
        newAmountCents: 85000,
        newRevolutMoveCents: 0,
        editingEntry: BASE_SALARY,
      }),
    ).toEqual({ aibAfterCents: 105000, revolutAfterCents: 5000 });
  });

  it("projects balances for standalone transfer create, edit, and direction swap", () => {
    expect(
      previewBalancesAfterTransfer({
        aibCurrentCents: 50000,
        revolutCurrentCents: 10000,
        fromAccountId: "aib",
        toAccountId: "revolut",
        amountCents: 15000,
      }),
    ).toEqual({ aibAfterCents: 35000, revolutAfterCents: 25000 });

    // Swap BASE_TRANSFER (AIB -> Revolut €100) to Revolut -> AIB €40
    expect(
      previewBalancesAfterTransfer({
        aibCurrentCents: 40000,
        revolutCurrentCents: 20000,
        fromAccountId: "revolut",
        toAccountId: "aib",
        amountCents: 4000,
        editingTransfer: BASE_TRANSFER,
      }),
    ).toEqual({ aibAfterCents: 54000, revolutAfterCents: 6000 });
  });

  it("projects balances for linked savings entries across edits and type/account changes", () => {
    // Deposit €200 from AIB
    expect(
      previewBalancesAfterSavingsEntry({
        aibCurrentCents: 100000,
        revolutCurrentCents: 25000,
        entryType: "deposit",
        amountCents: 20000,
        linkedAccountId: "aib",
      }),
    ).toEqual({ aibAfterCents: 80000, revolutAfterCents: 25000 });

    // Opening touches no account
    expect(
      previewBalancesAfterSavingsEntry({
        aibCurrentCents: 100000,
        revolutCurrentCents: 25000,
        entryType: "opening",
        amountCents: 300000,
        linkedAccountId: null,
      }),
    ).toEqual({ aibAfterCents: 100000, revolutAfterCents: 25000 });

    // Edit €200 deposit from AIB -> €50 withdrawal to Revolut
    expect(
      previewBalancesAfterSavingsEntry({
        aibCurrentCents: 80000,
        revolutCurrentCents: 25000,
        entryType: "withdrawal",
        amountCents: 5000,
        linkedAccountId: "revolut",
        editingEntry: {
          entry_type: "deposit",
          amount_cents: 20000,
          linked_account_id: "aib",
        },
      }),
    ).toEqual({ aibAfterCents: 100000, revolutAfterCents: 30000 });
  });
});

describe("Phase 5 Zod validators", () => {
  it("validates salary entries with optional Revolut move <= salary", () => {
    expect(
      salaryEntrySchema.safeParse({
        amount: "800.00",
        revolutTransfer: "",
        date: "2026-12-17",
        note: "",
      }).success,
    ).toBe(true);

    expect(
      salaryEntrySchema.safeParse({
        amount: "800.00",
        revolutTransfer: "800.01",
        date: "2026-12-17",
        note: "",
      }).success,
    ).toBe(false);
  });

  it("rejects self-transfers", () => {
    expect(
      accountTransferSchema.safeParse({
        fromAccountId: "aib",
        toAccountId: "aib",
        amount: "50",
        date: "2026-12-18",
        note: "",
      }).success,
    ).toBe(false);
  });

  it("enforces unlinked opening and required AIB/Revolut for savings deposits and withdrawals", () => {
    expect(
      savingsEntrySchema.safeParse({
        entryType: "opening",
        amount: "1000",
        date: "2026-12-01",
        linkedAccountId: null,
        note: "",
      }).success,
    ).toBe(true);

    expect(
      savingsEntrySchema.safeParse({
        entryType: "opening",
        amount: "1000",
        date: "2026-12-01",
        linkedAccountId: "aib",
        note: "",
      }).success,
    ).toBe(false);

    expect(
      savingsEntrySchema.safeParse({
        entryType: "deposit",
        amount: "200",
        date: "2026-12-05",
        linkedAccountId: null,
        note: "",
      }).success,
    ).toBe(false);

    expect(
      savingsEntrySchema.safeParse({
        entryType: "deposit",
        amount: "200",
        date: "2026-12-05",
        linkedAccountId: "aib",
        note: "",
      }).success,
    ).toBe(true);

    expect(
      savingsEntrySchema.safeParse({
        entryType: "withdrawal",
        amount: "50",
        date: "2026-12-06",
        linkedAccountId: null,
        note: "",
      }).success,
    ).toBe(false);

    expect(
      savingsEntrySchema.safeParse({
        entryType: "withdrawal",
        amount: "50",
        date: "2026-12-06",
        linkedAccountId: "revolut",
        note: "",
      }).success,
    ).toBe(true);
  });

  it("validates savings goals", () => {
    expect(
      savingsGoalSchema.safeParse({
        name: "Emergency fund",
        targetAmount: "5000",
      }).success,
    ).toBe(true);

    expect(
      savingsGoalSchema.safeParse({
        name: "   ",
        targetAmount: "5000",
      }).success,
    ).toBe(false);

    expect(
      savingsGoalSchema.safeParse({
        name: "Emergency fund",
        targetAmount: "0",
      }).success,
    ).toBe(false);
  });
});
