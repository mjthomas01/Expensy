"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeftRight, ArrowRight, Loader2, Trash2, X } from "lucide-react";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
} from "@/lib/money";
import { previewBalancesAfterTransfer } from "@/lib/salary";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { accountTransferSchema } from "@/lib/validators";
import type {
  AccountId,
  AccountTransfer,
  CurrencyCode,
  DerivedAccountBalance,
} from "@/types/database";

interface TransferModalProps {
  isOpen: boolean;
  editingTransfer: AccountTransfer | null;
  defaultDate: string;
  accounts: DerivedAccountBalance[];
  currencyCode: CurrencyCode;
  onClose: () => void;
  onSaved: () => void;
}

function accountLabel(accountId: AccountId): string {
  return accountId === "aib" ? "AIB" : "Revolut";
}

function accountColor(accountId: AccountId): string {
  return accountId === "aib" ? "var(--aib-brand)" : "var(--revolut-brand)";
}

export function TransferModal({
  isOpen,
  editingTransfer,
  defaultDate,
  accounts,
  currencyCode,
  onClose,
  onSaved,
}: TransferModalProps) {
  const [fromAccountId, setFromAccountId] = useState<AccountId>("aib");
  const [toAccountId, setToAccountId] = useState<AccountId>("revolut");
  const [rawAmount, setRawAmount] = useState("");
  const [date, setDate] = useState(defaultDate);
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

    if (editingTransfer) {
      setFromAccountId(editingTransfer.from_account_id);
      setToAccountId(editingTransfer.to_account_id);
      setRawAmount(
        centsToInputString(editingTransfer.amount_cents, {
          trimWholeZeros: false,
        }),
      );
      setDate(editingTransfer.date);
      setNote(editingTransfer.note ?? "");
    } else {
      setFromAccountId("aib");
      setToAccountId("revolut");
      setRawAmount("");
      setDate(defaultDate);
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
  }, [isOpen, editingTransfer, defaultDate]);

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

  const preview =
    parsedAmount !== null
      ? previewBalancesAfterTransfer({
          aibCurrentCents: aibAccount?.balance_cents ?? 0,
          revolutCurrentCents: revolutAccount?.balance_cents ?? 0,
          fromAccountId,
          toAccountId,
          amountCents: parsedAmount,
          editingTransfer,
        })
      : null;

  const isBusy = isSubmitting || isDeleting;

  const handleSwapDirection = () => {
    setFromAccountId(toAccountId);
    setToAccountId(fromAccountId);
    setFieldErrors({});
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = accountTransferSchema.safeParse({
      fromAccountId,
      toAccountId,
      amount: rawAmount,
      date,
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
      setFormError("Enter a valid transfer amount.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: rpcError } = await supabase.rpc("rpc_upsert_transfer", {
        p_from_account_id: parsed.data.fromAccountId,
        p_to_account_id: parsed.data.toAccountId,
        p_amount_cents: amountCents,
        p_date: parsed.data.date,
        p_transfer_id: editingTransfer?.id ?? null,
        p_note: parsed.data.note.trim() || null,
      });

      if (rpcError) {
        setFormError(
          mapSupabaseError(rpcError, "Could not save this transfer.").message,
        );
        setIsSubmitting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setFormError("Network error while saving transfer. Please try again.");
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTransfer) {
      return;
    }
    setIsDeleting(true);
    setFormError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: rpcError } = await supabase.rpc("rpc_delete_transfer", {
        p_transfer_id: editingTransfer.id,
      });

      if (rpcError) {
        setFormError(
          mapSupabaseError(rpcError, "Could not delete this transfer.").message,
        );
        setIsDeleting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setFormError("Network error while deleting transfer. Please try again.");
      setIsDeleting(false);
    }
  };

  const renderAccountPreview = (accountId: AccountId, roleLabel: string) => {
    const account = accountId === "aib" ? aibAccount : revolutAccount;
    const afterCents =
      preview === null
        ? null
        : accountId === "aib"
          ? preview.aibAfterCents
          : preview.revolutAfterCents;

    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          {roleLabel}
        </p>
        <p className="mt-1 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text-primary)]">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: accountColor(accountId) }}
            aria-hidden="true"
          />
          {accountLabel(accountId)}
        </p>
        <p className="tabular-nums mt-1 text-[13px] font-medium text-[var(--text-secondary)]">
          {account?.account.is_initialized
            ? formatCents(account.balance_cents, currencyCode)
            : "Not set"}
        </p>
        {afterCents !== null && account?.account.is_initialized ? (
          <p
            className={`tabular-nums mt-0.5 text-[12px] font-semibold ${
              afterCents < 0
                ? "text-[var(--semantic-danger)]"
                : "text-[var(--text-primary)]"
            }`}
          >
            After: {formatCents(afterCents, currencyCode)}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-modal-title"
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
              id="transfer-modal-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              {editingTransfer ? "Edit transfer" : "Transfer money"}
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Manual move between AIB and Revolut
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
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
              <div className="inline-flex items-center gap-2 text-[15px] font-semibold text-[var(--text-primary)]">
                <span>{accountLabel(fromAccountId)}</span>
                <ArrowRight
                  className="h-4 w-4 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <span>{accountLabel(toAccountId)}</span>
              </div>
              <button
                type="button"
                onClick={handleSwapDirection}
                disabled={isBusy}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--accent-secondary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.95]"
              >
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                Reverse
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {renderAccountPreview(fromAccountId, "From")}
              {renderAccountPreview(toAccountId, "To")}
            </div>
          </div>

          <div>
            <label
              htmlFor="transfer-amount-input"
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
                id="transfer-amount-input"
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

          <div>
            <label
              htmlFor="transfer-date-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Date
            </label>
            <input
              id="transfer-date-input"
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
              htmlFor="transfer-note-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Note (optional)
            </label>
            <input
              id="transfer-note-input"
              type="text"
              maxLength={240}
              placeholder="e.g. Top up Revolut"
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
            ) : editingTransfer ? (
              "Save changes"
            ) : (
              `Transfer ${accountLabel(fromAccountId)} → ${accountLabel(toAccountId)}`
            )}
          </button>

          {editingTransfer ? (
            confirmingDelete ? (
              <div className="rounded-xl border border-[var(--semantic-danger)]/30 bg-[var(--semantic-danger-bg)] p-3">
                <p className="text-[13px] font-medium text-[var(--semantic-danger)]">
                  Delete this transfer? Both account balances will be restored
                  to their prior amounts.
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
                      "Delete transfer"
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
                Delete transfer
              </button>
            )
          ) : null}
        </form>
      </div>
    </div>
  );
}
