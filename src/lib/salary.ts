import { sumCents } from "@/lib/money";
import type {
  AccountId,
  AccountTransfer,
  SalaryEntry,
  SavingsEntry,
  SavingsEntryType,
} from "@/types/database";

export interface MonthlySalarySummary {
  totalSalaryCents: number;
  totalMovedToRevolutCents: number;
  entryCount: number;
}

export interface MonthlyTransferSummary {
  totalTransferredCents: number;
  aibToRevolutCents: number;
  revolutToAibCents: number;
  transferCount: number;
}

export interface AccountBalancePreview {
  aibAfterCents: number;
  revolutAfterCents: number;
}

export function calculateMonthlySalarySummary(
  entries: readonly SalaryEntry[],
): MonthlySalarySummary {
  return {
    totalSalaryCents: sumCents(entries.map((entry) => entry.amount_cents)),
    totalMovedToRevolutCents: sumCents(
      entries.map((entry) => entry.revolut_transfer_cents),
    ),
    entryCount: entries.length,
  };
}

export function calculateMonthlyTransferSummary(
  transfers: readonly AccountTransfer[],
): MonthlyTransferSummary {
  const aibToRevolut = transfers.filter(
    (transfer) => transfer.from_account_id === "aib",
  );
  const revolutToAib = transfers.filter(
    (transfer) => transfer.from_account_id === "revolut",
  );

  return {
    totalTransferredCents: sumCents(
      transfers.map((transfer) => transfer.amount_cents),
    ),
    aibToRevolutCents: sumCents(
      aibToRevolut.map((transfer) => transfer.amount_cents),
    ),
    revolutToAibCents: sumCents(
      revolutToAib.map((transfer) => transfer.amount_cents),
    ),
    transferCount: transfers.length,
  };
}

/**
 * Projects AIB and Revolut balances after saving a salary entry (create or edit).
 * Reverses the editing entry's previous ledger impact before applying the new values.
 */
export function previewBalancesAfterSalary(params: {
  aibCurrentCents: number;
  revolutCurrentCents: number;
  newAmountCents: number;
  newRevolutMoveCents: number;
  editingEntry?: Pick<
    SalaryEntry,
    "amount_cents" | "revolut_transfer_cents"
  > | null;
}): AccountBalancePreview {
  const {
    aibCurrentCents,
    revolutCurrentCents,
    newAmountCents,
    newRevolutMoveCents,
    editingEntry,
  } = params;

  const prevAibDelta = editingEntry
    ? editingEntry.amount_cents - editingEntry.revolut_transfer_cents
    : 0;
  const prevRevolutDelta = editingEntry
    ? editingEntry.revolut_transfer_cents
    : 0;

  const nextAibDelta = newAmountCents - newRevolutMoveCents;
  const nextRevolutDelta = newRevolutMoveCents;

  return {
    aibAfterCents: aibCurrentCents - prevAibDelta + nextAibDelta,
    revolutAfterCents:
      revolutCurrentCents - prevRevolutDelta + nextRevolutDelta,
  };
}

/**
 * Projects AIB and Revolut balances after saving a standalone transfer (create or edit).
 * Reverses the editing transfer's previous movement before applying the new direction/amount.
 */
export function previewBalancesAfterTransfer(params: {
  aibCurrentCents: number;
  revolutCurrentCents: number;
  fromAccountId: AccountId;
  toAccountId: AccountId;
  amountCents: number;
  editingTransfer?: Pick<
    AccountTransfer,
    "from_account_id" | "to_account_id" | "amount_cents"
  > | null;
}): AccountBalancePreview {
  const {
    aibCurrentCents,
    revolutCurrentCents,
    fromAccountId,
    toAccountId,
    amountCents,
    editingTransfer,
  } = params;

  let aibBase = aibCurrentCents;
  let revolutBase = revolutCurrentCents;

  if (editingTransfer) {
    if (editingTransfer.from_account_id === "aib") {
      aibBase += editingTransfer.amount_cents;
    } else {
      revolutBase += editingTransfer.amount_cents;
    }
    if (editingTransfer.to_account_id === "aib") {
      aibBase -= editingTransfer.amount_cents;
    } else {
      revolutBase -= editingTransfer.amount_cents;
    }
  }

  let aibAfterCents = aibBase;
  let revolutAfterCents = revolutBase;

  if (fromAccountId === "aib") {
    aibAfterCents -= amountCents;
  } else {
    revolutAfterCents -= amountCents;
  }
  if (toAccountId === "aib") {
    aibAfterCents += amountCents;
  } else {
    revolutAfterCents += amountCents;
  }

  return { aibAfterCents, revolutAfterCents };
}

/**
 * Projects AIB and Revolut balances after saving a savings entry (create or edit).
 * Opening entries never touch an account. Deposits deduct from the linked account;
 * withdrawals add to the linked account.
 */
export function previewBalancesAfterSavingsEntry(params: {
  aibCurrentCents: number;
  revolutCurrentCents: number;
  entryType: SavingsEntryType;
  amountCents: number;
  linkedAccountId: AccountId | null;
  editingEntry?: Pick<
    SavingsEntry,
    "entry_type" | "amount_cents" | "linked_account_id"
  > | null;
}): AccountBalancePreview {
  const {
    aibCurrentCents,
    revolutCurrentCents,
    entryType,
    amountCents,
    linkedAccountId,
    editingEntry,
  } = params;

  let aibBase = aibCurrentCents;
  let revolutBase = revolutCurrentCents;

  if (editingEntry && editingEntry.linked_account_id) {
    const prevDelta =
      editingEntry.entry_type === "deposit"
        ? -editingEntry.amount_cents
        : editingEntry.entry_type === "withdrawal"
          ? editingEntry.amount_cents
          : 0;
    if (editingEntry.linked_account_id === "aib") {
      aibBase -= prevDelta;
    } else {
      revolutBase -= prevDelta;
    }
  }

  let aibAfterCents = aibBase;
  let revolutAfterCents = revolutBase;

  if (linkedAccountId && entryType !== "opening") {
    const nextDelta = entryType === "deposit" ? -amountCents : amountCents;
    if (linkedAccountId === "aib") {
      aibAfterCents += nextDelta;
    } else {
      revolutAfterCents += nextDelta;
    }
  }

  return { aibAfterCents, revolutAfterCents };
}
