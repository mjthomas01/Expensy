"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Loader2, Trash2, X } from "lucide-react";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
} from "@/lib/money";
import { previewBalancesAfterSalary } from "@/lib/salary";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { salaryEntrySchema } from "@/lib/validators";
import type {
  CurrencyCode,
  DerivedAccountBalance,
  SalaryEntry,
} from "@/types/database";

interface SalaryModalProps {
  isOpen: boolean;
  editingEntry: SalaryEntry | null;
  defaultDate: string;
  accounts: DerivedAccountBalance[];
  currencyCode: CurrencyCode;
  onClose: () => void;
  onSaved: () => void;
}

export function SalaryModal({
  isOpen,
  editingEntry,
  defaultDate,
  accounts,
  currencyCode,
  onClose,
  onSaved,
}: SalaryModalProps) {
  const [rawAmount, setRawAmount] = useState("");
  const [rawRevolutMove, setRawRevolutMove] = useState("");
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

    if (editingEntry) {
      setRawAmount(
        centsToInputString(editingEntry.amount_cents, {
          trimWholeZeros: false,
        }),
      );
      setRawRevolutMove(
        editingEntry.revolut_transfer_cents > 0
          ? centsToInputString(editingEntry.revolut_transfer_cents, {
              trimWholeZeros: false,
            })
          : "",
      );
      setDate(editingEntry.date);
      setNote(editingEntry.note ?? "");
    } else {
      setRawAmount("");
      setRawRevolutMove("");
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
  }, [isOpen, editingEntry, defaultDate]);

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
  const parsedMove =
    rawRevolutMove.trim() === ""
      ? 0
      : parseAmountToCents(rawRevolutMove, {
          allowNegative: false,
          allowZero: true,
        });

  const canPreview =
    parsedAmount !== null && parsedMove !== null && parsedMove <= parsedAmount;
  const preview = canPreview
    ? previewBalancesAfterSalary({
        aibCurrentCents: aibAccount?.balance_cents ?? 0,
        revolutCurrentCents: revolutAccount?.balance_cents ?? 0,
        newAmountCents: parsedAmount,
        newRevolutMoveCents: parsedMove,
        editingEntry,
      })
    : null;

  const isBusy = isSubmitting || isDeleting;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = salaryEntrySchema.safeParse({
      amount: rawAmount,
      revolutTransfer: rawRevolutMove,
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
    const moveCents =
      parsed.data.revolutTransfer === ""
        ? 0
        : parseAmountToCents(parsed.data.revolutTransfer, {
            allowNegative: false,
            allowZero: true,
          });

    if (amountCents === null || moveCents === null) {
      setFormError("Enter valid amounts with up to 2 decimal places.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: rpcError } = await supabase.rpc("rpc_upsert_salary", {
        p_date: parsed.data.date,
        p_amount_cents: amountCents,
        p_revolut_transfer_cents: moveCents,
        p_salary_id: editingEntry?.id ?? null,
        p_note: parsed.data.note.trim() || null,
      });

      if (rpcError) {
        setFormError(
          mapSupabaseError(rpcError, "Could not save this salary entry.")
            .message,
        );
        setIsSubmitting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setFormError("Network error while saving salary. Please try again.");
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
      const { error: rpcError } = await supabase.rpc("rpc_delete_salary", {
        p_salary_id: editingEntry.id,
      });

      if (rpcError) {
        setFormError(
          mapSupabaseError(rpcError, "Could not delete this salary entry.")
            .message,
        );
        setIsDeleting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setFormError("Network error while deleting salary. Please try again.");
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="salary-modal-title"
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
              id="salary-modal-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              {editingEntry ? "Edit salary" : "Log Thursday salary"}
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Paid into AIB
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
          <div>
            <label
              htmlFor="salary-amount-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Salary amount ({symbol})
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[22px] font-bold text-[var(--text-secondary)]">
                {symbol}
              </span>
              <input
                ref={amountRef}
                id="salary-amount-input"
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
              htmlFor="salary-date-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Pay date
            </label>
            <input
              id="salary-date-input"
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
              htmlFor="salary-revolut-move-input"
              className="mb-1.5 flex items-center justify-between text-[14px] font-medium text-[var(--text-secondary)]"
            >
              <span className="inline-flex items-center gap-1.5">
                Move straight to Revolut
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="text-[12px] font-normal text-[var(--text-muted)]">
                Optional
              </span>
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[16px] font-semibold text-[var(--text-secondary)]">
                {symbol}
              </span>
              <input
                id="salary-revolut-move-input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00 (leave blank to skip)"
                value={rawRevolutMove}
                onChange={(event) => {
                  setRawRevolutMove(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, revolutTransfer: "" }));
                }}
                className="tabular-nums h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] pl-9 pr-4 text-[16px] font-medium text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)]"
              />
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              Not required — leave blank to keep the full salary in AIB.
            </p>
            {fieldErrors.revolutTransfer ? (
              <p className="mt-1 text-[13px] font-medium text-[var(--semantic-danger)]">
                {fieldErrors.revolutTransfer}
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--aib-brand)" }}
                  aria-hidden="true"
                />
                AIB
              </p>
              <p className="tabular-nums mt-1 text-[14px] font-semibold text-[var(--text-primary)]">
                {aibAccount?.account.is_initialized
                  ? formatCents(aibAccount.balance_cents, currencyCode)
                  : "Not set"}
              </p>
              {preview && aibAccount?.account.is_initialized ? (
                <p
                  className={`tabular-nums mt-0.5 text-[12px] font-medium ${
                    preview.aibAfterCents < 0
                      ? "text-[var(--semantic-danger)]"
                      : "text-[var(--semantic-positive)]"
                  }`}
                >
                  After: {formatCents(preview.aibAfterCents, currencyCode)}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-secondary)]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--revolut-brand)" }}
                  aria-hidden="true"
                />
                Revolut
              </p>
              <p className="tabular-nums mt-1 text-[14px] font-semibold text-[var(--text-primary)]">
                {revolutAccount?.account.is_initialized
                  ? formatCents(revolutAccount.balance_cents, currencyCode)
                  : "Not set"}
              </p>
              {preview && revolutAccount?.account.is_initialized ? (
                <p
                  className={`tabular-nums mt-0.5 text-[12px] font-medium ${
                    preview.revolutAfterCents < 0
                      ? "text-[var(--semantic-danger)]"
                      : parsedMove && parsedMove > 0
                        ? "text-[var(--semantic-positive)]"
                        : "text-[var(--text-secondary)]"
                  }`}
                >
                  After: {formatCents(preview.revolutAfterCents, currencyCode)}
                </p>
              ) : null}
            </div>
          </div>

          <div>
            <label
              htmlFor="salary-note-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Note (optional)
            </label>
            <input
              id="salary-note-input"
              type="text"
              maxLength={240}
              placeholder="e.g. Weekly pay"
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
            ) : (
              "Save salary"
            )}
          </button>

          {editingEntry ? (
            confirmingDelete ? (
              <div className="rounded-xl border border-[var(--semantic-danger)]/30 bg-[var(--semantic-danger-bg)] p-3">
                <p className="text-[13px] font-medium text-[var(--semantic-danger)]">
                  Delete this salary entry? AIB and any linked Revolut move will
                  be reversed exactly.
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
                      "Delete salary"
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
                Delete salary entry
              </button>
            )
          ) : null}
        </form>
      </div>
    </div>
  );
}
