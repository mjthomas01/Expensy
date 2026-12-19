import { describe, expect, it } from "vitest";
import {
  isMonthlySummaryRequest,
  validatePaidForMeInput,
  validatePetrolSplitInput,
  validateSalaryOrTransferInput,
  validateStandardOrSplitExpenseInput,
  type ChatPetrolContextItem,
} from "@/lib/chat/tools";
import type { Category } from "@/types/database";

const SAMPLE_CATEGORIES: Category[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    user_id: "user-1",
    slug: "groceries",
    name: "Groceries",
    planned_amount_cents: 10000,
    sort_order: 3,
    is_system_default: true,
    first_log_plan_prompt_pending: false,
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    user_id: "user-1",
    slug: "petrol",
    name: "Petrol",
    planned_amount_cents: 5000,
    sort_order: 6,
    is_system_default: true,
    first_log_plan_prompt_pending: false,
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    user_id: "user-1",
    slug: "eating_out",
    name: "Eating out",
    planned_amount_cents: 7000,
    sort_order: 4,
    is_system_default: true,
    first_log_plan_prompt_pending: false,
    created_at: "2026-01-01T00:00:00Z",
  },
];

const SAMPLE_PETROL: ChatPetrolContextItem[] = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    date: "2026-11-30",
    totalAmountCents: 3500,
    userShareCents: 3500,
    availableToSplitCents: 3500,
    accountId: "aib",
    note: "Circle K",
  },
];

describe("isMonthlySummaryRequest guard", () => {
  it("blocks monthly summary requests in chat", () => {
    expect(isMonthlySummaryRequest("Give me my monthly summary")).toBe(true);
    expect(isMonthlySummaryRequest("Send me a summary of December")).toBe(true);
    expect(isMonthlySummaryRequest("monthly recap please")).toBe(true);
    expect(isMonthlySummaryRequest("summary")).toBe(true);
    expect(isMonthlySummaryRequest("show my report for this month")).toBe(true);
  });

  it("allows normal logging messages", () => {
    expect(isMonthlySummaryRequest("€60 petrol from AIB")).toBe(false);
    expect(isMonthlySummaryRequest("€45 groceries on Revolut split with John")).toBe(false);
    expect(isMonthlySummaryRequest("Ayush paid €15 for my lunch")).toBe(false);
    expect(isMonthlySummaryRequest("Log €500 salary today")).toBe(false);
  });
});

describe("validateStandardOrSplitExpenseInput", () => {
  it("validates standard expense with exact integer cents", () => {
    const result = validateStandardOrSplitExpenseInput(
      {
        entry_type: "standard",
        category_name: "Petrol",
        amount: "60.50",
        date: "2026-12-19",
        account_id: "aib",
        note: "Shell",
      },
      SAMPLE_CATEGORIES,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.totalAmountCents).toBe(6050);
      expect(result.data.userShareCents).toBe(6050);
      expect(result.data.accountId).toBe("aib");
    }
  });

  it("rejects missing account or invalid amounts", () => {
    const missingAccount = validateStandardOrSplitExpenseInput(
      {
        entry_type: "standard",
        category_name: "Petrol",
        amount: "60.00",
        date: "2026-12-19",
      },
      SAMPLE_CATEGORIES,
    );
    expect(missingAccount.ok).toBe(false);

    const zeroAmount = validateStandardOrSplitExpenseInput(
      {
        entry_type: "standard",
        category_name: "Petrol",
        amount: "0",
        date: "2026-12-19",
        account_id: "aib",
      },
      SAMPLE_CATEGORIES,
    );
    expect(zeroAmount.ok).toBe(false);
  });

  it("computes deterministic equal split remainder cents", () => {
    const result = validateStandardOrSplitExpenseInput(
      {
        entry_type: "split",
        category_name: "Groceries",
        amount: "10.00",
        date: "2026-12-19",
        account_id: "revolut",
        split_mode: "equal",
        participants: [{ person_name: "John" }, { person_name: "Ayush" }],
      },
      SAMPLE_CATEGORIES,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.userShareCents).toBe(334);
      expect(result.data.splits).toEqual([
        { personName: "John", amountCents: 333 },
        { personName: "Ayush", amountCents: 333 },
      ]);
    }
  });

  it("validates custom split and rejects duplicate people or mismatched totals", () => {
    const duplicate = validateStandardOrSplitExpenseInput(
      {
        entry_type: "split",
        category_name: "Eating out",
        amount: "30.00",
        date: "2026-12-19",
        account_id: "aib",
        split_mode: "custom",
        participants: [
          { person_name: "John", amount: "10.00" },
          { person_name: "john", amount: "5.00" },
        ],
      },
      SAMPLE_CATEGORIES,
    );
    expect(duplicate.ok).toBe(false);

    const mismatch = validateStandardOrSplitExpenseInput(
      {
        entry_type: "split",
        category_name: "Eating out",
        amount: "30.00",
        date: "2026-12-19",
        account_id: "aib",
        split_mode: "custom",
        user_share: "10.00",
        participants: [{ person_name: "John", amount: "15.00" }],
      },
      SAMPLE_CATEGORIES,
    );
    expect(mismatch.ok).toBe(false);
  });

  it("supports personal + common split mode exactly to the cent", () => {
    const result = validateStandardOrSplitExpenseInput(
      {
        entry_type: "split",
        category_name: "Groceries",
        amount: "40.00",
        date: "2026-12-19",
        account_id: "revolut",
        split_mode: "personal_common",
        personal_amount: "10.00",
        common_amount: "30.00",
        participants: [{ person_name: "Ayush" }],
      },
      SAMPLE_CATEGORIES,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.userShareCents).toBe(2500);
      expect(result.data.splits).toEqual([
        { personName: "Ayush", amountCents: 1500 },
      ]);
    }
  });
});

describe("validatePetrolSplitInput", () => {
  it("defaults to most recent Petrol expense and validates capacity", () => {
    const ok = validatePetrolSplitInput(
      {
        date: "2026-12-02",
        shares: [
          { person_name: "John", amount: "2.00" },
          { person_name: "Ayush", amount: "4.00" },
        ],
      },
      SAMPLE_PETROL,
      "EUR",
    );

    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.petrolExpenseId).toBe(SAMPLE_PETROL[0]!.id);
      expect(ok.data.splitTotalCents).toBe(600);
    }

    const tooMuch = validatePetrolSplitInput(
      {
        date: "2026-12-02",
        shares: [{ person_name: "John", amount: "40.00" }],
      },
      SAMPLE_PETROL,
      "EUR",
    );
    expect(tooMuch.ok).toBe(false);
  });

  it("rejects when no Petrol expense exists yet", () => {
    const res = validatePetrolSplitInput(
      {
        date: "2026-12-02",
        shares: [{ person_name: "John", amount: "5.00" }],
      },
      [],
      "EUR",
    );
    expect(res.ok).toBe(false);
  });
});

describe("validatePaidForMeInput", () => {
  it("accepts valid paid_for_me entry and rejects account_id", () => {
    const ok = validatePaidForMeInput(
      {
        person_name: "Ayush",
        category_name: "Groceries",
        amount: "15.00",
        date: "2026-12-19",
      },
      SAMPLE_CATEGORIES,
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.amountCents).toBe(1500);
      expect(ok.data.personName).toBe("Ayush");
    }

    const withAccount = validatePaidForMeInput(
      {
        person_name: "Ayush",
        category_name: "Groceries",
        amount: "15.00",
        date: "2026-12-19",
        account_id: "aib",
      },
      SAMPLE_CATEGORIES,
    );
    expect(withAccount.ok).toBe(false);
  });
});

describe("validateSalaryOrTransferInput", () => {
  it("validates salary with optional Revolut move <= salary amount", () => {
    const ok = validateSalaryOrTransferInput({
      action: "salary",
      amount: "500.00",
      date: "2026-12-17",
      revolut_transfer_amount: "100.00",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok && ok.data.action === "salary") {
      expect(ok.data.amountCents).toBe(50000);
      expect(ok.data.revolutTransferCents).toBe(10000);
    }

    const excessiveMove = validateSalaryOrTransferInput({
      action: "salary",
      amount: "500.00",
      date: "2026-12-17",
      revolut_transfer_amount: "600.00",
    });
    expect(excessiveMove.ok).toBe(false);
  });

  it("validates transfers and rejects identical source/destination accounts", () => {
    const ok = validateSalaryOrTransferInput({
      action: "transfer",
      from_account_id: "aib",
      to_account_id: "revolut",
      amount: "120.00",
      date: "2026-12-19",
    });
    expect(ok.ok).toBe(true);

    const sameAccount = validateSalaryOrTransferInput({
      action: "transfer",
      from_account_id: "aib",
      to_account_id: "aib",
      amount: "50.00",
      date: "2026-12-19",
    });
    expect(sameAccount.ok).toBe(false);
  });
});
