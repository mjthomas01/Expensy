export type CurrencyCode = "EUR" | "GBP" | "USD";

export type ThemePreference = "light" | "dark" | "system";

export type AccountId = "aib" | "revolut";

export type LedgerSourceType =
  | "expense"
  | "debt_repayment"
  | "salary"
  | "salary_revolut_move"
  | "transfer"
  | "savings";

export type ExpenseEntryType = "standard" | "split" | "paid_for_me";

export type SplitMode = "custom" | "equal" | "personal_common";

export type DebtDirection = "owed_to_you" | "you_owe";

export type DebtSourceType =
  | "expense_split"
  | "petrol_split"
  | "paid_for_me_overflow"
  | "manual";

export type SavingsEntryType = "opening" | "deposit" | "withdrawal";

export type ReminderType = "thursday_salary" | "monday_overdue_debts";

export interface UserSettings {
  user_id: string;
  currency_code: CurrencyCode;
  theme_preference: ThemePreference;
  timezone: string;
  created_at: string;
}

export interface Account {
  user_id: string;
  id: AccountId;
  name: string;
  is_initialized: boolean;
  manual_offset_cents: number;
  updated_at: string;
}

export interface AccountLedgerEntry {
  id: string;
  user_id: string;
  account_id: AccountId;
  delta_cents: number;
  source_type: LedgerSourceType;
  source_id: string;
  created_at: string;
}

export interface Category {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  planned_amount_cents: number;
  sort_order: number;
  is_system_default: boolean;
  first_log_plan_prompt_pending: boolean;
  created_at: string;
}

export interface Person {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface Expense {
  id: string;
  user_id: string;
  entry_type: ExpenseEntryType;
  category_id: string;
  date: string;
  total_amount_cents: number;
  user_share_cents: number;
  account_id: AccountId | null;
  paid_by_person_id: string | null;
  split_mode: SplitMode | null;
  personal_amount_cents: number | null;
  common_amount_cents: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PetrolSplit {
  id: string;
  user_id: string;
  petrol_expense_id: string;
  date: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface DebtItem {
  id: string;
  user_id: string;
  person_id: string;
  direction: DebtDirection;
  source_type: DebtSourceType;
  source_id: string | null;
  linked_expense_id: string | null;
  description: string;
  date: string;
  original_amount_cents: number;
  created_at: string;
  updated_at: string;
}

export interface DebtRepayment {
  id: string;
  user_id: string;
  debt_item_id: string;
  account_id: AccountId;
  amount_cents: number;
  repayment_batch_id: string | null;
  paid_at: string;
}

export interface DebtOffset {
  id: string;
  user_id: string;
  paid_for_me_expense_id: string;
  cleared_debt_item_id: string;
  amount_cents: number;
  created_at: string;
}

export interface SalaryEntry {
  id: string;
  user_id: string;
  date: string;
  amount_cents: number;
  revolut_transfer_cents: number;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface AccountTransfer {
  id: string;
  user_id: string;
  from_account_id: AccountId;
  to_account_id: AccountId;
  amount_cents: number;
  date: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface SavingsGoal {
  id: string;
  user_id: string;
  name: string;
  target_amount_cents: number;
  updated_at: string;
}

export interface SavingsEntry {
  id: string;
  user_id: string;
  entry_type: SavingsEntryType;
  amount_cents: number;
  linked_account_id: AccountId | null;
  date: string;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  created_at: string;
}

export interface ReminderLog {
  id: string;
  user_id: string;
  reminder_type: ReminderType;
  reminder_date: string;
  sent_at: string;
}

export interface DerivedAccountBalance {
  account: Account;
  balance_cents: number;
}

export type RpcErrorCode =
  | "AUTHENTICATION_REQUIRED"
  | "REPAID_SHARE_LOCKED"
  | "OFFSET_DEBT_LOCKED"
  | "PETROL_SPLITS_EXCEED_TOTAL"
  | "PETROL_EXPENSE_HAS_SPLITS"
  | "REPAYMENT_EXCEEDS_REMAINING"
  | "VALIDATION_ERROR"
  | "NOT_FOUND";

export interface SplitShareInput {
  person_id: string;
  amount_cents: number;
}

export interface SetAccountBalanceResult {
  account_id: AccountId;
  is_initialized: boolean;
  manual_offset_cents: number;
  ledger_sum_cents: number;
  balance_cents: number;
}

export interface UpsertExpenseResult {
  expense_id: string;
  entry_type: ExpenseEntryType;
  total_amount_cents: number;
  user_share_cents: number;
  cleared_cents: number;
  overflow_cents: number;
  trigger_first_log_plan_prompt: boolean;
  new_plan_total_if_adopted_cents: number | null;
}

export interface DeleteExpenseResult {
  deleted_expense_id: string;
  reversed_repayments_count: number;
  reversed_repayments_cents: number;
  restored_offsets_cents: number;
}

export interface UpsertPetrolSplitResult {
  petrol_split_id: string;
  petrol_expense_id: string;
  split_total_cents: number;
  petrol_expense_user_share_cents: number;
}

export interface DeletePetrolSplitResult {
  deleted_petrol_split_id: string;
  petrol_expense_id: string;
  reversed_repayments_cents: number;
  petrol_expense_user_share_cents: number;
}

export interface RecordDebtRepaymentResult {
  repayment_id: string;
  debt_item_id: string;
  account_id: AccountId;
  amount_cents: number;
  remaining_cents: number;
}

export interface MarkAllPaidResult {
  repayment_batch_id: string | null;
  items_settled: number;
  total_settled_cents: number;
}

export interface UndoDebtRepaymentResult {
  undone_repayment_id: string;
  debt_item_id: string;
  account_id: AccountId;
  amount_cents: number;
}

export interface UpsertManualDebtResult {
  debt_item_id: string;
  direction: DebtDirection;
  original_amount_cents: number;
}

export interface DeleteManualDebtResult {
  deleted_debt_item_id: string;
  reversed_repayments_cents: number;
}

export interface UpsertSalaryResult {
  salary_id: string;
  amount_cents: number;
  revolut_transfer_cents: number;
}

export interface DeleteSalaryResult {
  deleted_salary_id: string;
}

export interface UpsertTransferResult {
  transfer_id: string;
  from_account_id: AccountId;
  to_account_id: AccountId;
  amount_cents: number;
}

export interface DeleteTransferResult {
  deleted_transfer_id: string;
}

export interface UpsertSavingsEntryResult {
  entry_id: string;
  entry_type: SavingsEntryType;
  amount_cents: number;
  linked_account_id: AccountId | null;
}

export interface DeleteSavingsEntryResult {
  deleted_entry_id: string;
}
