import { z } from "zod";

export const RESET_CONFIRMATION_TOKEN = "RESET";

export const resetAccountSchema = z.object({
  confirm: z.literal(RESET_CONFIRMATION_TOKEN, {
    errorMap: () => ({
      message: 'Type RESET exactly to confirm erasing all your data.',
    }),
  }),
});

export type ResetAccountRequest = z.infer<typeof resetAccountSchema>;

/**
 * Every user-activity table in `supabase/migrations/0001_schema_and_rls.sql`,
 * ordered strictly from dependent child tables to parent tables so deletes
 * satisfy all foreign-key constraints (including `debt_offsets` ON DELETE RESTRICT).
 *
 * Intentionally preserved:
 * - Supabase Auth user login
 * - `user_settings` (currency & theme preferences)
 * - `push_subscriptions` (iOS Web Push setup)
 */
export const RESET_DELETE_ORDER = [
  "debt_offsets",
  "debt_repayments",
  "debt_items",
  "petrol_splits",
  "expenses",
  "salary_entries",
  "account_transfers",
  "savings_entries",
  "savings_goals",
  "account_ledger_entries",
  "people",
  "reminder_logs",
  "categories",
  "accounts",
] as const;

export type ResetDeleteTable = (typeof RESET_DELETE_ORDER)[number];
