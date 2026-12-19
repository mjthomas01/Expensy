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

