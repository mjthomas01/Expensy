"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { PersonDropdown } from "@/components/debts/PersonDropdown";
import {
  SplitHelper,
  computeSplitSummary,
  type SplitRowDraft,
} from "@/components/expenses/SplitHelper";
import type { FirstLogPlanPromptData } from "@/components/plan/FirstLogPlanPrompt";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
} from "@/lib/money";
import { computeProjectedAccountBalance } from "@/lib/plan";
import type { ExpenseDetailMeta } from "@/lib/queries/home";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import {
  resolveOrCreatePerson,
  type PersonSelection,
} from "@/lib/supabase/people";
import { standardExpenseSchema, paidForMeExpenseSchema } from "@/lib/validators";
import type {
  AccountId,
  Category,
  CurrencyCode,
  DerivedAccountBalance,
  Expense,
  ExpenseEntryType,
  Person,
  SplitMode,
  UpsertExpenseResult,
} from "@/types/database";

export interface PaidForMeResultSummary {
  personName: string;
  totalAmountCents: number;
  clearedCents: number;
  overflowCents: number;
}

interface ExpenseFormSheetProps {
  isOpen: boolean;
  editingExpense: Expense | null;
  editingExpenseMeta?: ExpenseDetailMeta | null;
  categories: Category[];
  accounts: DerivedAccountBalance[];
  people: Person[];
  currencyCode: CurrencyCode;
  defaultDate: string;
  initialCategoryId?: string | null;
  initialEntryType?: ExpenseEntryType;
  initialPaidByPersonId?: string | null;
  onClose: () => void;
  onSaved: () => void;
  onFirstLogPrompt?: (prompt: FirstLogPlanPromptData) => void;
  onPaidForMeSaved?: (summary: PaidForMeResultSummary) => void;
}

function makeEmptySplitRow(): SplitRowDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    person: null,
    amount: "",
  };
}

const ENTRY_TYPE_TABS: Array<{ value: ExpenseEntryType; label: string }> = [
  { value: "standard", label: "Standard" },
  { value: "split", label: "Split" },
  { value: "paid_for_me", label: "Paid for me" },
];

export function ExpenseFormSheet({
  isOpen,
  editingExpense,
  editingExpenseMeta = null,
  categories,
  accounts,
  people,
  currencyCode,
  defaultDate,
  initialCategoryId = null,
  initialEntryType = "standard",
  initialPaidByPersonId = null,
  onClose,
  onSaved,
  onFirstLogPrompt,
  onPaidForMeSaved,
}: ExpenseFormSheetProps) {
  const isEditing = editingExpense !== null;
  const [entryType, setEntryType] = useState<ExpenseEntryType>("standard");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [accountId, setAccountId] = useState<AccountId>("aib");
  const [note, setNote] = useState("");

  // Split mode state
  const [splitMode, setSplitMode] = useState<SplitMode>("custom");
  const [splitRows, setSplitRows] = useState<SplitRowDraft[]>([makeEmptySplitRow()]);
  const [personalAmount, setPersonalAmount] = useState("");
  const [commonAmount, setCommonAmount] = useState("");
  const [splitError, setSplitError] = useState<string | null>(null);

  // Paid-for-me mode state
  const [paidByPerson, setPaidByPerson] = useState<PersonSelection | null>(null);
  const [paidByError, setPaidByError] = useState<string | null>(null);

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
      setEntryType(editingExpense.entry_type);
      setAmount(
        centsToInputString(editingExpense.total_amount_cents, {
          trimWholeZeros: false,
        }),
      );
      setCategoryId(editingExpense.category_id);
      setDate(editingExpense.date);
      setAccountId(editingExpense.account_id ?? "aib");
      setNote(editingExpense.note ?? "");

      if (editingExpense.entry_type === "split") {
        setSplitMode(editingExpense.split_mode ?? "custom");
        setPersonalAmount(
          editingExpense.personal_amount_cents !== null
            ? centsToInputString(editingExpense.personal_amount_cents, {
                trimWholeZeros: false,
              })
            : "",
        );
        setCommonAmount(
          editingExpense.common_amount_cents !== null
            ? centsToInputString(editingExpense.common_amount_cents, {
                trimWholeZeros: false,
              })
            : "",
        );
        const existingShares = editingExpenseMeta?.splitShares ?? [];
        setSplitRows(
          existingShares.length > 0
            ? existingShares.map((share) => ({
                key: share.debtItemId,
                person: { mode: "existing", personId: share.personId },
                amount: centsToInputString(share.amountCents, {
                  trimWholeZeros: false,
                }),
              }))
            : [makeEmptySplitRow()],
        );
      } else {
        setSplitMode("custom");
        setSplitRows([makeEmptySplitRow()]);
        setPersonalAmount("");
        setCommonAmount("");
      }

      setPaidByPerson(
        editingExpense.paid_by_person_id
          ? { mode: "existing", personId: editingExpense.paid_by_person_id }
          : null,
      );
    } else {
      setEntryType(initialEntryType);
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
      setSplitMode("custom");
      setSplitRows([makeEmptySplitRow()]);
      setPersonalAmount("");
      setCommonAmount("");
      setPaidByPerson(
        initialPaidByPersonId
          ? { mode: "existing", personId: initialPaidByPersonId }
          : null,
      );
    }

    setFieldErrors({});
    setSplitError(null);
    setPaidByError(null);
    setSubmitError(null);
    setIsSubmitting(false);
    setIsDeleting(false);
    setConfirmDelete(false);

    const frame = window.requestAnimationFrame(() => {
      amountInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    isOpen,
    editingExpense,
    editingExpenseMeta,
    categories,
    defaultDate,
    initialCategoryId,
    initialEntryType,
    initialPaidByPersonId,
  ]);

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

  const isRepaidLockedOnEdit =
    isEditing && Boolean(editingExpenseMeta?.isRepaidLocked);
  const isOffsetLockedOnEdit =
    isEditing && Boolean(editingExpenseMeta?.isOffsetLocked);
  const isLockedOnEdit = isRepaidLockedOnEdit || isOffsetLockedOnEdit;
  const lockedHref = editingExpenseMeta?.lockedPersonId
    ? `/owed?tab=${editingExpenseMeta.lockedTab}&person=${editingExpenseMeta.lockedPersonId}`
    : "/owed";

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
        existingExpense:
          editingExpense && editingExpense.entry_type !== "paid_for_me"
            ? {
                account_id: editingExpense.account_id,
                total_amount_cents: editingExpense.total_amount_cents,
              }
            : null,
      }),
    };
  });

  const busy = isSubmitting || isDeleting;
  const formHeading = isEditing
    ? "Edit expense"
    : entryType === "paid_for_me"
      ? "Someone paid for me"
      : entryType === "split"
        ? "Split expense"
        : "Add expense";

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isLockedOnEdit) {
      return;
    }

    setFieldErrors({});
    setSplitError(null);
    setPaidByError(null);
    setSubmitError(null);

    if (entryType === "paid_for_me") {
      const parsed = paidForMeExpenseSchema.safeParse({
        amount,
        categoryId,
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
      if (!paidByPerson) {
        setPaidByError("Select who paid for you.");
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

      setIsSubmitting(true);
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          setSubmitError({
            message: "Your session expired. Please sign in again.",
            isLockWarning: false,
          });
          setIsSubmitting(false);
          return;
        }

        const resolved = await resolveOrCreatePerson(
          supabase,
          user.id,
          paidByPerson,
          people,
        );
        if (!resolved.person) {
          setPaidByError(resolved.error ?? "Select a valid person.");
          setIsSubmitting(false);
          return;
        }

        const { data, error } = await supabase.rpc("rpc_upsert_expense", {
          p_entry_type: "paid_for_me",
          p_category_id: parsed.data.categoryId,
          p_date: parsed.data.date,
          p_total_amount_cents: totalAmountCents,
          p_user_share_cents: totalAmountCents,
          p_expense_id: editingExpense ? editingExpense.id : null,
          p_account_id: null,
          p_paid_by_person_id: resolved.person.id,
          p_split_mode: null,
          p_personal_amount_cents: null,
          p_common_amount_cents: null,
          p_note:
            parsed.data.note.trim() === "" ? null : parsed.data.note.trim(),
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

        if (result && onPaidForMeSaved) {
          onPaidForMeSaved({
            personName: resolved.person.name,
            totalAmountCents: Number(result.total_amount_cents),
            clearedCents: Number(result.cleared_cents),
            overflowCents: Number(result.overflow_cents),
          });
        }

        if (
          result?.trigger_first_log_plan_prompt &&
          result.new_plan_total_if_adopted_cents !== null &&
          chosenCategory &&
          onFirstLogPrompt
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
      return;
    }

    // Standard or Split expense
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

    if (entryType === "split") {
      const summary = computeSplitSummary(
        totalAmountCents,
        splitMode,
        splitRows,
        personalAmount,
        commonAmount,
        currencyCode,
      );
      if (!summary.isValid) {
        setSplitError(summary.validationError ?? "Check your split amounts.");
        return;
      }

      if (splitRows.some((row) => !row.person)) {
        setSplitError("Select a person for every split row.");
        return;
      }

      setIsSubmitting(true);
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          setSubmitError({
            message: "Your session expired. Please sign in again.",
            isLockWarning: false,
          });
          setIsSubmitting(false);
          return;
        }

        const localKnownPeople = [...people];
        const resolvedSplits: Array<{
          person_id: string;
          amount_cents: number;
        }> = [];
        const seenIds = new Set<string>();

        for (let i = 0; i < splitRows.length; i++) {
          const row = splitRows[i]!;
          const resolved = await resolveOrCreatePerson(
            supabase,
            user.id,
            row.person!,
            localKnownPeople,
          );
          if (!resolved.person) {
            setSplitError(resolved.error ?? "Check each person's name.");
            setIsSubmitting(false);
            return;
          }
          if (!localKnownPeople.some((p) => p.id === resolved.person!.id)) {
            localKnownPeople.push(resolved.person);
          }
          if (seenIds.has(resolved.person.id)) {
            setSplitError(
              `${resolved.person.name} is listed more than once in this split.`,
            );
            setIsSubmitting(false);
            return;
          }
          seenIds.add(resolved.person.id);
          resolvedSplits.push({
            person_id: resolved.person.id,
            amount_cents: summary.resolvedRowCents[i]!,
          });
        }

        const { data, error } = await supabase.rpc("rpc_upsert_expense", {
          p_entry_type: "split",
          p_category_id: parsed.data.categoryId,
          p_date: parsed.data.date,
          p_total_amount_cents: totalAmountCents,
          p_user_share_cents: summary.userShareCents,
          p_expense_id: editingExpense ? editingExpense.id : null,
          p_account_id: parsed.data.accountId,
          p_paid_by_person_id: null,
          p_split_mode: splitMode,
          p_personal_amount_cents:
            splitMode === "personal_common" ? summary.personalCents : null,
          p_common_amount_cents:
            splitMode === "personal_common" ? summary.commonCents : null,
          p_note:
            parsed.data.note.trim() === "" ? null : parsed.data.note.trim(),
          p_splits: resolvedSplits,
        });

        if (error) {
          const mapped = mapSupabaseError(
            error,
            "Could not save this split expense. Please try again.",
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
          chosenCategory &&
          onFirstLogPrompt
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
          message: "Network error while saving split expense. Please try again.",
          isLockWarning: false,
        });
        setIsSubmitting(false);
      }
      return;
    }

    // Standard expense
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
        chosenCategory &&
        onFirstLogPrompt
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
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-form-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div className="animate-sheet-up flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl sm:rounded-3xl">
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--text-muted)]/35" />
        </div>
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <h2
            id="expense-form-title"
            className="text-[18px] font-bold text-[var(--text-primary)]"
          >
            {formHeading}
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
            {/* Mode Switcher (Standard / Split / Paid for me) */}
            {!isEditing ? (
              <div
                className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-surface-subtle)] p-1"
                role="tablist"
                aria-label="Expense entry mode"
              >
                {ENTRY_TYPE_TABS.map((tab) => {
                  const isActive = entryType === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setEntryType(tab.value);
                        setSplitError(null);
                        setPaidByError(null);
                        setSubmitError(null);
                      }}
                      className={`min-h-[40px] rounded-lg px-2 text-[13px] font-semibold transition ${
                        isActive
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {/* Repaid / Offset lock warning banner */}
            {isLockedOnEdit ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--semantic-warning)]/30 bg-[var(--semantic-warning-bg)] p-3 text-[13px] text-[var(--semantic-warning)]"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      {isRepaidLockedOnEdit
                        ? "One or more shares have already been repaid."
                        : "A linked debt was cleared by a 'Someone paid for me' entry."}
                    </p>
                    <p className="mt-1 opacity-90">
                      {isRepaidLockedOnEdit
                        ? "Mark repaid shares unpaid before editing this expense. Deleting it will reverse the repayment."
                        : "Edit or delete the linked 'Someone paid for me' entry first."}
                    </p>
                    {isRepaidLockedOnEdit ? (
                      <Link
                        href={lockedHref}
                        onClick={onClose}
                        className="mt-2 inline-flex min-h-[36px] items-center rounded-lg bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] shadow-sm"
                      >
                        Go to Owed to mark unpaid
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Hero Amount Input */}
            <div>
              <label
                htmlFor="expense-amount-input"
                className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
              >
                {entryType === "split" ? "Full amount paid" : "Amount"}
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
                  disabled={isLockedOnEdit}
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, amount: "" }));
                    setSplitError(null);
                  }}
                  className="tabular-nums h-[64px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] pl-11 pr-4 text-[32px] font-bold leading-tight text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)] disabled:opacity-60"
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

            {/* Who Paid (for Paid for me) OR Paid from tiles (for Standard/Split) */}
            {entryType === "paid_for_me" ? (
              <div className="space-y-3">
                <PersonDropdown
                  id="paid-for-me-person"
                  label="Who paid for you?"
                  people={people}
                  value={paidByPerson}
                  onChange={(next) => {
                    setPaidByPerson(next);
                    setPaidByError(null);
                  }}
                  disabled={isLockedOnEdit}
                  error={paidByError}
                  placeholder="Select who paid"
                />

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  Counts in full as your spending with{" "}
                  <span className="font-semibold text-[var(--text-primary)]">
                    no change to AIB or Revolut
                  </span>
                  . Clears what they owe you oldest-first (FIFO); any extra is
                  added to <span className="font-semibold">You owe</span>.
                </div>
              </div>
            ) : (
              <div>
                <p className="mb-1.5 text-[14px] font-medium text-[var(--text-secondary)]">
                  Paid from{entryType === "split" ? " (full amount leaves account)" : ""}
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
                        disabled={isLockedOnEdit}
                        onClick={() => {
                          setAccountId(tile.id);
                          setFieldErrors((prev) => ({
                            ...prev,
                            accountId: "",
                          }));
                        }}
                        aria-pressed={isSelected}
                        className={`flex min-h-[82px] flex-col items-start justify-between rounded-xl border p-3 text-left transition active:scale-[0.98] disabled:opacity-60 ${
                          isSelected
                            ? "border-[var(--accent-secondary)] bg-[var(--accent-secondary-bg)] ring-1 ring-[var(--accent-secondary)]"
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
                                ? "border-[var(--accent-secondary)] bg-[var(--accent-secondary)]"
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
            )}

            {/* Split helper */}
            {entryType === "split" ? (
              <SplitHelper
                totalAmountCents={parsedAmountCents}
                currencyCode={currencyCode}
                people={people}
                splitMode={splitMode}
                onSplitModeChange={(nextMode) => {
                  setSplitMode(nextMode);
                  setSplitError(null);
                }}
                rows={splitRows}
                onRowsChange={(nextRows) => {
                  setSplitRows(nextRows);
                  setSplitError(null);
                }}
                personalAmount={personalAmount}
                commonAmount={commonAmount}
                onPersonalAmountChange={(next) => {
                  setPersonalAmount(next);
                  setSplitError(null);
                }}
                onCommonAmountChange={(next) => {
                  setCommonAmount(next);
                  setSplitError(null);
                }}
                disabled={isLockedOnEdit}
                error={splitError}
              />
            ) : null}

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
                  disabled={isLockedOnEdit}
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, categoryId: "" }));
                  }}
                  className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)] disabled:opacity-60"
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
                  disabled={isLockedOnEdit}
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setFieldErrors((prev) => ({ ...prev, date: "" }));
                  }}
                  className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)] disabled:opacity-60"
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
                disabled={isLockedOnEdit}
                placeholder="e.g. Tesco weekly shop"
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, note: "" }));
                }}
                className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)] disabled:opacity-60"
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
                className={`rounded-xl p-3 text-[13px] font-medium ${
                  submitError.isLockWarning
                    ? "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]"
                    : "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <p>{submitError.message}</p>
                    {submitError.isLockWarning ? (
                      <Link
                        href={lockedHref}
                        onClick={onClose}
                        className="mt-2 inline-flex min-h-[36px] items-center rounded-lg bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] shadow-sm"
                      >
                        Go to Owed to mark unpaid
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* Sticky footer actions */}
          <div className="space-y-2.5 border-t border-[var(--border-subtle)] px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 sm:pb-4">
            <button
              type="submit"
              disabled={busy || isLockedOnEdit}
              className="font-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : isEditing ? (
                "Save changes"
              ) : entryType === "paid_for_me" ? (
                "Save paid-for-me expense"
              ) : entryType === "split" ? (
                "Save split expense"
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
                    className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[14px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 active:scale-[0.98]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDelete}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--semantic-danger)] px-3 text-[14px] font-semibold text-white transition hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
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
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--semantic-danger)]/30 bg-[var(--semantic-danger-bg)]/50 px-4 text-[14px] font-semibold text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)] active:scale-[0.98]"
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
