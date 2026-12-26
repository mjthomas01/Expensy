import { describe, expect, it } from "vitest";
import {
  RESET_CONFIRMATION_TOKEN,
  RESET_DELETE_ORDER,
  resetAccountSchema,
} from "@/lib/account-reset";

describe("account reset confirmation guard", () => {
  it("accepts only exact { confirm: 'RESET' }", () => {
    expect(RESET_CONFIRMATION_TOKEN).toBe("RESET");
    const result = resetAccountSchema.safeParse({ confirm: "RESET" });
    expect(result.success).toBe(true);
  });

  it("rejects missing, empty, lowercase, whitespace-padded, wrong, and non-string payloads", () => {
    const invalidInputs = [
      {},
      { confirm: "" },
      { confirm: "reset" },
      { confirm: "Reset" },
      { confirm: " RESET " },
      { confirm: "RESET " },
      { confirm: "DELETE" },
      { confirm: true },
      { confirm: null },
      { confirm: 123 },
      null,
      "RESET",
    ];

    for (const input of invalidInputs) {
      const result = resetAccountSchema.safeParse(input);
      expect(result.success).toBe(false);
    }
  });

  it("deletes all 14 user-activity tables in FK-safe order and preserves settings/push", () => {
    const order = [...RESET_DELETE_ORDER];
    expect(order).toHaveLength(14);
    expect(new Set(order).size).toBe(14);

    // Preserved tables must NEVER appear in RESET_DELETE_ORDER.
    expect(order).not.toContain("user_settings");
    expect(order).not.toContain("push_subscriptions");

    // Dependent child tables must be deleted strictly before referenced parent tables.
    const indexOf = (table: (typeof RESET_DELETE_ORDER)[number]) =>
      order.indexOf(table);

    expect(indexOf("debt_offsets")).toBeLessThan(indexOf("debt_items"));
    expect(indexOf("debt_offsets")).toBeLessThan(indexOf("expenses"));
    expect(indexOf("debt_repayments")).toBeLessThan(indexOf("debt_items"));
    expect(indexOf("debt_items")).toBeLessThan(indexOf("people"));
    expect(indexOf("debt_items")).toBeLessThan(indexOf("expenses"));
    expect(indexOf("petrol_splits")).toBeLessThan(indexOf("expenses"));
    expect(indexOf("expenses")).toBeLessThan(indexOf("categories"));
    expect(indexOf("expenses")).toBeLessThan(indexOf("people"));
    expect(indexOf("account_ledger_entries")).toBeLessThan(indexOf("accounts"));
  });
});
