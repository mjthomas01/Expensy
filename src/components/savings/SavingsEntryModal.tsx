"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Trash2, X } from "lucide-react";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
} from "@/lib/money";
import { previewBalancesAfterSavingsEntry } from "@/lib/salary";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { savingsEntrySchema } from "@/lib/validators";
import type {
  AccountId,
  CurrencyCode,
  DerivedAccountBalance,
  SavingsEntry,
  SavingsEntryType,
} from "@/types/database";

interface SavingsEntryModalProps {
  isOpen: boolean;
  initialType: SavingsEntryType;
  editingEntry: SavingsEntry | null;
  defaultDate: string;
  accounts: DerivedAccountBalance[];
  currencyCode: CurrencyCode;
  onClose: () => void;
  onSaved: () => void;
}

const ENTRY_TYPE_OPTIONS: Array<{ value: SavingsEntryType; label: string }> = [
  { value: "opening", label: "Opening" },
  { value: "deposit", label: "Deposit" },
  { value: "withdrawal", label: "Withdrawal" },
];

export function SavingsEntryModal({
  isOpen,
  initialType,
  editingEntry,
  defaultDate,
  accounts,
  currencyCode,
  onClose,
  onSaved,
}: SavingsEntryModalProps) {
  const [entryType, setEntryType] = useState<SavingsEntryType>(initialType);
  const [rawAmount, setRawAmount] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [linkedAccountId, setLinkedAccountId] = useState<AccountId | null>(
    null,
  );
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (editingEntry) {
      setEntryType(editingEntry.entry_type);
      setRawAmount(
        centsToInputString(editingEntry.amount_cents, {
          trimWholeZeros: false,
        }),
      );
      setDate(editingEntry.date);
      setLinkedAccountId(
        editingEntry.entry_type === "opening"
          ? null
          : editingEntry.linked_account_id,
      );
      setNote(editingEntry.note ?? "");
    } else {
      setEntryType(initialType);
      setRawAmount("");
      setDate(defaultDate);
      setLinkedAccountId(null);
      setNote("");
    }
    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(false);
    setIsDeleting(false);
    setConfirmingDelete(false);

    const frame = window.requestAnimationFrame(() => {
      amountRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, initialType, editingEntry, defaultDate]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, isDeleting, onClose]);

  if (!isOpen) {
    return null;
  }

  const symbol = CURRENCY_SYMBOLS[currencyCode];
  const aibAccount = accounts.find((item) => item.account.id === "aib");
  const revolutAccount = accounts.find((item) => item.account.id === "revolut");

  const parsedAmount = rawAmount.trim()
    ? parseAmountToCents(rawAmount, { allowNegative: false, allowZero: false })
    : null;

  const isOpening = entryType === "opening";
  const effectiveAccountId = isOpening ? null : linkedAccountId;

  const preview =
    parsedAmount !== null && !isOpening && effectiveAccountId !== null
      ? previewBalancesAfterSavingsEntry({
          aibCurrentCents: aibAccount?.balance_cents ?? 0,
          revolutCurrentCents: revolutAccount?.balance_cents ?? 0,
          entryType,
          amountCents: parsedAmount,
          linkedAccountId: effectiveAccountId,
          editingEntry,
        })
      : null;

  const isBusy = isSubmitting || isDeleting;

  const handleSelectEntryType = (nextType: SavingsEntryType) => {
    setEntryType(nextType);
    if (nextType === "opening") {
      setLinkedAccountId(null);
    }
    setFieldErrors((prev) => ({ ...prev, linkedAccountId: "" }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = savingsEntrySchema.safeParse({
      entryType,
      amount: rawAmount,
      date,
      linkedAccountId: isOpening ? null : linkedAccountId,
      note,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    const amountCents = parseAmountToCents(parsed.data.amount, {
      allowNegative: false,
      allowZero: false,
    });
    if (amountCents === null) {
      setFormError("Enter a valid savings amount.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: rpcError } = await supabase.rpc(
        "rpc_upsert_savings_entry",
        {
          p_entry_type: parsed.data.entryType,
          p_amount_cents: amountCents,
          p_date: parsed.data.date,
          p_entry_id: editingEntry?.id ?? null,
          p_linked_account_id: parsed.data.linkedAccountId,
          p_note: parsed.data.note.trim() || null,
        },
      );

      if (rpcError) {
        setFormError(
          mapSupabaseError(rpcError, "Could not save this savings entry.")
            .message,
        );
        setIsSubmitting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setFormError("Network error while saving entry. Please try again.");
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingEntry) {
      return;
    }
    setIsDeleting(true);
    setFormError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: rpcError } = await supabase.rpc(
        "rpc_delete_savings_entry",
        {
          p_entry_id: editingEntry.id,
        },
      );

      if (rpcError) {
        setFormError(
          mapSupabaseError(rpcError, "Could not delete this savings entry.")
            .message,
        );
        setIsDeleting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setFormError("Network error while deleting entry. Please try again.");
      setIsDeleting(false);
    }
  };

  const renderAccountTile = (accountId: AccountId) => {
    const account = accountId === "aib" ? aibAccount : revolutAccount;
    const isSelected = effectiveAccountId === accountId;
    const label = accountId === "aib" ? "AIB" : "Revolut";
    const accentColor =
      accountId === "aib" ? "var(--aib-brand)" : "var(--revolut-brand)";

    // Always compute projected balance for each tile if user were to tap it
    const tilePreview =
      parsedAmount !== null && !isOpening
        ? previewBalancesAfterSavingsEntry({
            aibCurrentCents: aibAccount?.balance_cents ?? 0,
            revolutCurrentCents: revolutAccount?.balance_cents ?? 0,
            entryType,
            amountCents: parsedAmount,
            linkedAccountId: accountId,
            editingEntry,
          })
        : null;

    const afterCents =
      tilePreview === null
        ? null
        : accountId === "aib"
          ? tilePreview.aibAfterCents
          : tilePreview.revolutAfterCents;

    return (
      <button
        key={accountId}
        type="button"
        onClick={() => {
          setLinkedAccountId(accountId);
          setFieldErrors((prev) => ({ ...prev, linkedAccountId: "" }));
        }}
        aria-pressed={isSelected}
        className={`flex min-h-[78px] flex-col items-start justify-between rounded-xl border p-3 text-left transition active:scale-[0.98] ${
          isSelected
            ? "border-[var(--accent-secondary)] bg-[var(--accent-secondary-bg)]"
            : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/50 hover:border-[var(--accent-secondary)]/40"
        }`}
      >
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: accentColor }}
            aria-hidden="true"
          />
          {label}
        </span>

        <div className="mt-1.5 w-full">
          <p className="tabular-nums text-[14px] font-semibold text-[var(--text-primary)]">
            {account?.account.is_initialized
              ? formatCents(account.balance_cents, currencyCode)
              : "Not set"}
          </p>
          {afterCents !== null && account?.account.is_initialized ? (
            <p
              className={`tabular-nums mt-0.5 text-[12px] font-medium ${
                afterCents < 0
                  ? "text-[var(--semantic-danger)]"
                  : isSelected && preview !== null
                    ? "text-[var(--accent-secondary)]"
                    : "text-[var(--text-secondary)]"
              }`}
            >
              After: {formatCents(afterCents, currencyCode)}
            </p>
          ) : null}
        </div>
      </button>
    );
  };

  const title = editingEntry
    ? "Edit savings entry"
    : entryType === "opening"
      ? "Opening savings amount"
      : entryType === "deposit"
        ? "Add to savings"
        : "Withdraw from savings";

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="savings-entry-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="animate-sheet-up max-h-[92dvh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pb-[calc(20px+env(safe-area-inset-bottom))] pt-2.5 shadow-2xl sm:rounded-3xl sm:pb-5 sm:pt-4">
        <div className="mb-2 flex justify-center sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--text-muted)]/35" />
        </div>
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2
              id="savings-entry-modal-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              {title}
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Hidden savings stay out of totals, plan &amp; charts
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div
            role="tablist"
            aria-label="Savings entry type"
            className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-surface-subtle)] p-1"
          >
            {ENTRY_TYPE_OPTIONS.map((option) => {
              const active = entryType === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectEntryType(option.value)}
                  className={`min-h-[44px] rounded-lg px-2 text-[13px] font-semibold transition ${
                    active
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="savings-entry-amount-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Amount ({symbol})
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[22px] font-bold text-[var(--text-secondary)]">
                {symbol}
              </span>
              <input
                ref={amountRef}
                id="savings-entry-amount-input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={rawAmount}
                onChange={(event) => {
                  setRawAmount(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, amount: "" }));
                }}
                className="tabular-nums h-[56px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] pl-10 pr-4 text-[26px] font-bold text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)]"
              />
            </div>
            {fieldErrors.amount ? (
              <p className="mt-1 text-[13px] font-medium text-[var(--semantic-danger)]">
                {fieldErrors.amount}
              </p>
            ) : null}
          </div>

          {isOpening ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 text-[13px] text-[var(--text-secondary)]">
              Opening amounts record money you already have saved. This touches{" "}
              <span className="font-semibold text-[var(--text-primary)]">
                neither AIB nor Revolut
              </span>
              .
            </div>
          ) : (
            <div>
              <p className="mb-1.5 text-[14px] font-medium text-[var(--text-secondary)]">
                {entryType === "deposit" ? "Taken from" : "Paid into"}
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {renderAccountTile("aib")}
                {renderAccountTile("revolut")}
              </div>
              {fieldErrors.linkedAccountId ? (
                <p className="mt-1.5 text-[13px] font-medium text-[var(--semantic-danger)]">
                  {fieldErrors.linkedAccountId}
                </p>
              ) : null}
            </div>
          )}

          <div>
            <label
              htmlFor="savings-entry-date-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Date
            </label>
            <input
              id="savings-entry-date-input"
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setFieldErrors((prev) => ({ ...prev, date: "" }));
              }}
              className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)]"
            />
            {fieldErrors.date ? (
              <p className="mt-1 text-[13px] font-medium text-[var(--semantic-danger)]">
                {fieldErrors.date}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="savings-entry-note-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Note (optional)
            </label>
            <input
              id="savings-entry-note-input"
              type="text"
              maxLength={240}
              placeholder={
                isOpening
                  ? "e.g. Existing savings pot"
                  : entryType === "deposit"
                    ? "e.g. Monthly put-aside"
                    : "e.g. Car service"
              }
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                setFieldErrors((prev) => ({ ...prev, note: "" }));
              }}
              className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)]"
            />
            {fieldErrors.note ? (
              <p className="mt-1 text-[13px] font-medium text-[var(--semantic-danger)]">
                {fieldErrors.note}
              </p>
            ) : null}
          </div>

          {formError ? (
            <p
              role="alert"
              className="rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--semantic-danger)]"
            >
              {formError}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={isBusy}
            className="font-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : editingEntry ? (
              "Save changes"
            ) : entryType === "opening" ? (
              "Save opening amount"
            ) : entryType === "deposit" ? (
              "Save deposit"
            ) : (
              "Save withdrawal"
            )}
          </button>

          {editingEntry ? (
            confirmingDelete ? (
              <div className="rounded-xl border border-[var(--semantic-danger)]/30 bg-[var(--semantic-danger-bg)] p-3">
                <p className="text-[13px] font-medium text-[var(--semantic-danger)]">
                  Delete this savings entry?
                  {editingEntry.linked_account_id
                    ? ` The linked ${editingEntry.linked_account_id === "aib" ? "AIB" : "Revolut"} balance change will be reversed exactly.`
                    : ""}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={isDeleting}
                    className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[14px] font-semibold text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isDeleting}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--semantic-danger)] px-3 text-[14px] font-semibold text-white disabled:opacity-60"
                  >
                    {isDeleting ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        Deleting…
                      </>
                    ) : (
                      "Delete entry"
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                disabled={isBusy}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--semantic-danger)]/30 px-4 text-[14px] font-semibold text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete entry
              </button>
            )
          ) : null}
        </form>
      </div>
    </div>
  );
}
