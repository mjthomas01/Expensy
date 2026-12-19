import { z } from "zod";
import { isValidISODate } from "@/lib/dates";
import { parseAmountToCents } from "@/lib/money";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const accountIdSchema = z.enum(["aib", "revolut"]);

export const balanceAmountStringSchema = z
  .string()
  .trim()
  .min(1, "Enter a balance amount.")
  .refine(
    (value) =>
      parseAmountToCents(value, { allowNegative: true, allowZero: true }) !==
      null,
    "Enter a valid amount (up to 2 decimal places).",
  );

export const positiveAmountStringSchema = z
  .string()
  .trim()
  .min(1, "Enter an amount.")
  .refine(
    (value) =>
      parseAmountToCents(value, { allowNegative: false, allowZero: false }) !==
      null,
    "Enter an amount greater than 0 (up to 2 decimal places).",
  );

export const nonNegativeAmountStringSchema = z
  .string()
  .trim()
  .min(1, "Enter an amount (0 is allowed).")
  .refine(
    (value) =>
      parseAmountToCents(value, { allowNegative: false, allowZero: true }) !==
      null,
    "Enter 0 or a positive amount (up to 2 decimal places).",
  );

export const standardExpenseSchema = z.object({
  amount: positiveAmountStringSchema,
  categoryId: z.string().uuid("Select a category."),
  date: z
    .string()
    .trim()
    .refine((value) => isValidISODate(value), "Choose a valid date."),
  accountId: accountIdSchema,
  note: z.string().trim().max(240, "Note must be 240 characters or fewer."),
});

export type StandardExpenseInput = z.infer<typeof standardExpenseSchema>;

export const addCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a category name.")
    .max(50, "Category name must be 50 characters or fewer."),
  plannedAmount: nonNegativeAmountStringSchema,
});

export type AddCategoryInput = z.infer<typeof addCategorySchema>;

export const debtDirectionSchema = z.enum(["owed_to_you", "you_owe"]);

export const manualDebtSchema = z.object({
  direction: debtDirectionSchema,
  description: z
    .string()
    .trim()
    .min(1, "Enter what this amount is for.")
    .max(180, "Description must be 180 characters or fewer."),
  date: z
    .string()
    .trim()
    .refine((value) => isValidISODate(value), "Choose a valid date."),
  amount: positiveAmountStringSchema,
});

export type ManualDebtInput = z.infer<typeof manualDebtSchema>;

export const paidForMeExpenseSchema = z.object({
  amount: positiveAmountStringSchema,
  categoryId: z.string().uuid("Select a category."),
  date: z
    .string()
    .trim()
    .refine((value) => isValidISODate(value), "Choose a valid date."),
  note: z.string().trim().max(240, "Note must be 240 characters or fewer."),
});

export type PaidForMeExpenseInput = z.infer<typeof paidForMeExpenseSchema>;

const isoDateField = z
  .string()
  .trim()
  .refine((value) => isValidISODate(value), "Choose a valid date.");

export const salaryEntrySchema = z
  .object({
    amount: positiveAmountStringSchema,
    revolutTransfer: z
      .string()
      .trim()
      .refine(
        (value) =>
          value === "" ||
          parseAmountToCents(value, { allowNegative: false, allowZero: true }) !==
            null,
        "Enter 0 or a positive amount (up to 2 decimal places).",
      ),
    date: isoDateField,
    note: z.string().trim().max(240, "Note must be 240 characters or fewer."),
  })
  .superRefine((data, ctx) => {
    const amountCents = parseAmountToCents(data.amount, {
      allowNegative: false,
      allowZero: false,
    });
    const moveCents =
      data.revolutTransfer === ""
        ? 0
        : parseAmountToCents(data.revolutTransfer, {
            allowNegative: false,
            allowZero: true,
          });
    if (amountCents !== null && moveCents !== null && moveCents > amountCents) {
      ctx.addIssue({
        code: "custom",
        path: ["revolutTransfer"],
        message: "Move to Revolut cannot exceed the salary amount.",
      });
    }
  });

export type SalaryEntryInput = z.infer<typeof salaryEntrySchema>;

export const accountTransferSchema = z
  .object({
    fromAccountId: accountIdSchema,
    toAccountId: accountIdSchema,
    amount: positiveAmountStringSchema,
    date: isoDateField,
    note: z.string().trim().max(240, "Note must be 240 characters or fewer."),
  })
  .superRefine((data, ctx) => {
    if (data.fromAccountId === data.toAccountId) {
      ctx.addIssue({
        code: "custom",
        path: ["toAccountId"],
        message: "Choose two different accounts.",
      });
    }
  });

export type AccountTransferInput = z.infer<typeof accountTransferSchema>;

export const savingsEntryTypeSchema = z.enum([
  "opening",
  "deposit",
  "withdrawal",
]);

export const savingsEntrySchema = z
  .object({
    entryType: savingsEntryTypeSchema,
    amount: positiveAmountStringSchema,
    date: isoDateField,
    linkedAccountId: accountIdSchema.nullable(),
    note: z.string().trim().max(240, "Note must be 240 characters or fewer."),
  })
  .superRefine((data, ctx) => {
    if (data.entryType === "opening" && data.linkedAccountId !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["linkedAccountId"],
        message: "Opening amounts must not link to an account.",
      });
    }
    if (data.entryType !== "opening" && data.linkedAccountId === null) {
      ctx.addIssue({
        code: "custom",
        path: ["linkedAccountId"],
        message:
          data.entryType === "deposit"
            ? "Select which account (AIB or Revolut) this deposit comes from."
            : "Select which account (AIB or Revolut) this withdrawal goes into.",
      });
    }
  });

export type SavingsEntryInput = z.infer<typeof savingsEntrySchema>;

export const savingsGoalSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a savings goal name.")
    .max(60, "Goal name must be 60 characters or fewer."),
  targetAmount: positiveAmountStringSchema,
});

export type SavingsGoalInput = z.infer<typeof savingsGoalSchema>;

