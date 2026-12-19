"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
} from "@/lib/money";
import { computeProjectedAccountBalance } from "@/lib/plan";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { standardExpenseSchema } from "@/lib/validators";
import type { FirstLogPlanPromptData } from "@/components/plan/FirstLogPlanPrompt";
import type {
  AccountId,
  Category,
  CurrencyCode,
  DerivedAccountBalance,
  Expense,
  UpsertExpenseResult,
} from "@/types/database";

interface ExpenseFormSheetProps {
  isOpen: boolean;
  editingExpense: Expense | null;
  categories: Category[];
  accounts: DerivedAccountBalance[];
  currencyCode: CurrencyCode;
  defaultDate: string;
  initialCategoryId?: string | null;
  onClose: () => void;
  onSaved: () => void;
  onFirstLogPrompt: (prompt: FirstLogPlanPromptData) => void;
}

export function ExpenseFormSheet({
  isOpen,
  editingExpense,
  categories,
  accounts,
  currencyCode,
  defaultDate,
  initialCategoryId = null,
  onClose,
  onSaved,
  onFirstLogPrompt,
}: ExpenseFormSheetProps) {
  const isEditing = editingExpense !== null;
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [accountId, setAccountId] = useState<AccountId>("aib");
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<{
    message: string;
    isLockWarning: boolean;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const amountInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (editingExpense) {
      setAmount(
        centsToInputString(editingExpense.total_amount_cents, {
          trimWholeZeros: false,
        }),
      );
      setCategoryId(editingExpense.category_id);
      setDate(editingExpense.date);
      setAccountId(editingExpense.account_id ?? "aib");
      setNote(editingExpense.note ?? "");
    } else {
      setAmount("");
      const fallbackCategoryId =
        initialCategoryId &&
        categories.some((c) => c.id === initialCategoryId)
          ? initialCategoryId
          : (categories[0]?.id ?? "");
      setCategoryId(fallbackCategoryId);
      setDate(defaultDate);
      setAccountId("aib");
      setNote("");
    }

    setFieldErrors({});
    setSubmitError(null);
    setIsSubmitting(false);
    setIsDeleting(false);
    setConfirmDelete(false);

    const frame = window.requestAnimationFrame(() => {
      amountInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, editingExpense, categories, defaultDate, initialCategoryId]);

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
  const parsedAmountCents = amount.trim()
    ? parseAmountToCents(amount.trim(), {
        allowNegative: false,
        allowZero: false,
      })
    : null;

  const accountTiles: Array<{
    id: AccountId;
    name: string;
    accentColor: string;
    isInitialized: boolean;
    currentBalanceCents: number;
    projectedBalanceCents: number | null;
  }> = (["aib", "revolut"] as const).map((id) => {
    const found = accounts.find((a) => a.account.id === id);
    const isInitialized = found?.account.is_initialized ?? false;
    const currentBalanceCents = found?.balance_cents ?? 0;

    return {
      id,
      name: id === "aib" ? "AIB" : "Revolut",
      accentColor: id === "aib" ? "var(--aib-brand)" : "var(--revolut-brand)",
      isInitialized,
      currentBalanceCents,
      projectedBalanceCents: computeProjectedAccountBalance({
        accountId: id,
        currentBalanceCents,
        isInitialized,
        newAmountCents: parsedAmountCents,
        selectedAccountId: accountId,
        existingExpense: editingExpense
          ? {
              account_id: editingExpense.account_id,
              total_amount_cents: editingExpense.total_amount_cents,
            }
          : null,
      }),
    };
  });

  const busy = isSubmitting || isDeleting;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const parsed = standardExpenseSchema.safeParse({
      amount,
      categoryId,
      date,
      accountId,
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
      setSubmitError(null);
      return;
    }

    const totalAmountCents = parseAmountToCents(parsed.data.amount, {
      allowNegative: false,
      allowZero: false,
    });
    if (totalAmountCents === null) {
      setFieldErrors({ amount: "Enter a valid amount greater than 0." });
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("rpc_upsert_expense", {
        p_entry_type: "standard",
        p_category_id: parsed.data.categoryId,
        p_date: parsed.data.date,
        p_total_amount_cents: totalAmountCents,
        p_user_share_cents: totalAmountCents,
        p_expense_id: editingExpense ? editingExpense.id : null,
        p_account_id: parsed.data.accountId,
        p_paid_by_person_id: null,
        p_split_mode: null,
        p_personal_amount_cents: null,
        p_common_amount_cents: null,
        p_note: parsed.data.note.trim() === "" ? null : parsed.data.note.trim(),
        p_splits: null,
      });

      if (error) {
        const mapped = mapSupabaseError(
          error,
          "Could not save this expense. Please try again.",
        );
        setSubmitError({
          message: mapped.message,
          isLockWarning:
            mapped.code === "REPAID_SHARE_LOCKED" ||
            mapped.code === "OFFSET_DEBT_LOCKED",
        });
        setIsSubmitting(false);
        return;
      }

      const result = data as UpsertExpenseResult | null;
      const chosenCategory = categories.find(
        (cat) => cat.id === parsed.data.categoryId,
      );

      onSaved();
      onClose();

      if (
        result?.trigger_first_log_plan_prompt &&
        result.new_plan_total_if_adopted_cents !== null &&
        chosenCategory
      ) {
        onFirstLogPrompt({
          categoryId: chosenCategory.id,
          categoryName: chosenCategory.name,
          amountCents: Number(result.user_share_cents),
          newPlanTotalIfAdoptedCents: Number(
            result.new_plan_total_if_adopted_cents,
          ),
        });
      }
    } catch {
      setSubmitError({
        message: "Network error while saving expense. Please try again.",
        isLockWarning: false,
      });
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingExpense) {
      return;
    }
    setIsDeleting(true);
    setSubmitError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("rpc_delete_expense", {
        p_expense_id: editingExpense.id,
      });

      if (error) {
        const mapped = mapSupabaseError(
          error,
          "Could not delete this expense. Please try again.",
        );
        setSubmitError({
          message: mapped.message,
          isLockWarning:
            mapped.code === "REPAID_SHARE_LOCKED" ||
            mapped.code === "OFFSET_DEBT_LOCKED",
        });
        setIsDeleting(false);
        setConfirmDelete(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setSubmitError({
        message: "Network error while deleting expense. Please try again.",
        isLockWarning: false,
      });
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-form-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <h2
            id="expense-form-title"
            className="text-[18px] font-bold text-[var(--text-primary)]"
          >
            {isEditing ? "Edit expense" : "Add expense"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close expense form"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {/* Hero Amount Input */}
            <div>
              <label
                htmlFor="expense-amount-input"
                className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
              >
                Amount
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[28px] font-bold text-[var(--text-secondary)]">
                  {symbol}
                </span>
                <input
                  ref={amountInputRef}
                  id="expense-amount-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, amount: "" }));
                  }}
                  className="tabular-nums h-[64px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-11 pr-4 text-[32px] font-bold leading-tight text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-primary)]"
                />
              </div>
              {fieldErrors.amount ? (
                <p
                  role="alert"
                  className="mt-1.5 text-[13px] font-medium text-[var(--semantic-danger)]"
                >
                  {fieldErrors.amount}
                </p>
              ) : null}
            </div>

            {/* Paid From Tiles */}
            <div>
              <p className="mb-1.5 text-[14px] font-medium text-[var(--text-secondary)]">
                Paid from
              </p>
              <div className="grid grid-cols-2 gap-3">
                {accountTiles.map((tile) => {
                  const isSelected = accountId === tile.id;
                  const isProjectedNegative =
                    tile.projectedBalanceCents !== null &&
                    tile.projectedBalanceCents < 0;

                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => {
                        setAccountId(tile.id);
                        setFieldErrors((prev) => ({ ...prev, accountId: "" }));
                      }}
                      aria-pressed={isSelected}
                      className={`flex min-h-[82px] flex-col items-start justify-between rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                        isSelected
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/8 ring-1 ring-[var(--accent-primary)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--text-muted)]"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: tile.accentColor }}
                            aria-hidden="true"
                          />
                          <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                            {tile.name}
                          </span>
                        </span>
                        <span
                          className={`h-4 w-4 rounded-full border-2 ${
                            isSelected
                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]"
                              : "border-[var(--border-subtle)]"
                          }`}
                          aria-hidden="true"
                        />
                      </div>

                      <div className="mt-2 w-full">
                        {tile.isInitialized ? (
                          <>
                            <p className="tabular-nums truncate text-[13px] font-medium text-[var(--text-secondary)]">
                              Now:{" "}
                              {formatCents(
                                tile.currentBalanceCents,
                                currencyCode,
                              )}
                            </p>
                            {tile.projectedBalanceCents !== null ? (
                              <p
                                className={`tabular-nums truncate text-[13px] font-semibold ${
                                  isProjectedNegative
                                    ? "text-[var(--semantic-danger)]"
                                    : isSelected
                                      ? "text-[var(--text-primary)]"
                                      : "text-[var(--text-secondary)]"
                                }`}
                              >
                                After:{" "}
                                {formatCents(
                                  tile.projectedBalanceCents,
                                  currencyCode,
                                )}
                              </p>
                            ) : null}
                          </>
                        ) : (
                          <p className="text-[13px] text-[var(--text-muted)]">
                            Not set
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              {fieldErrors.accountId ? (
                <p
                  role="alert"
                  className="mt-1.5 text-[13px] font-medium text-[var(--semantic-danger)]"
                >
                  {fieldErrors.accountId}
                </p>
              ) : null}
            </div>

            {/* Category & Date */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="expense-category-select"
                  className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
                >
                  Category
                </label>
                <select
                  id="expense-category-select"
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, categoryId: "" }));
                  }}
                  className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-primary)]"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.categoryId ? (
                  <p
                    role="alert"
                    className="mt-1.5 text-[13px] font-medium text-[var(--semantic-danger)]"
                  >
                    {fieldErrors.categoryId}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="expense-date-input"
                  className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
                >
                  Date
                </label>
                <input
                  id="expense-date-input"
                  type="date"
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, date: "" }));
                  }}
                  className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-primary)]"
                />
                {fieldErrors.date ? (
                  <p
                    role="alert"
                    className="mt-1.5 text-[13px] font-medium text-[var(--semantic-danger)]"
                  >
                    {fieldErrors.date}
                  </p>
                ) : null}
              </div>
            </div>

            {/* Optional Note */}
            <div>
              <label
                htmlFor="expense-note-input"
                className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
              >
                Note <span className="text-[var(--text-muted)]">(optional)</span>
              </label>
              <input
                id="expense-note-input"
                type="text"
                maxLength={240}
                placeholder="e.g. Tesco weekly shop"
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, note: "" }));
                }}
                className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-primary)]"
              />
              {fieldErrors.note ? (
                <p
                  role="alert"
                  className="mt-1.5 text-[13px] font-medium text-[var(--semantic-danger)]"
                >
                  {fieldErrors.note}
                </p>
              ) : null}
            </div>

            {submitError ? (
              <div
                role="alert"
                className={`flex items-start gap-2.5 rounded-xl p-3 text-[13px] font-medium ${
                  submitError.isLockWarning
                    ? "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]"
                    : "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
                }`}
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{submitError.message}</span>
              </div>
            ) : null}
          </div>

          {/* Sticky footer actions */}
          <div className="space-y-2.5 border-t border-[var(--border-subtle)] px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 sm:pb-4">
            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-semibold text-white transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.99] disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : isEditing ? (
                "Save changes"
              ) : (
                "Save expense"
              )}
            </button>

            {isEditing ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                    className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[14px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDelete}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--semantic-danger)] px-3 text-[14px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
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
                      <>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Confirm delete
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-transparent px-4 text-[14px] font-semibold text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete expense
                </button>
              )
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
