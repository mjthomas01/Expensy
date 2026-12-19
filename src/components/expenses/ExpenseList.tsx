"use client";

import { useState } from "react";
import { Loader2, Pencil, Trash2, X } from "lucide-react";
import { formatDisplayDate, formatMonthLabel } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import type { Category, CurrencyCode, Expense } from "@/types/database";

interface ExpenseListProps {
  expenses: Expense[];
  categories: Category[];
  currencyCode: CurrencyCode;
  selectedMonthKey: string;
  selectedCategoryFilterId: string | null;
  onSelectCategoryFilter: (categoryId: string | null) => void;
  onEditExpense: (expense: Expense) => void;
  onDeleted: () => void;
}

export function ExpenseList({
  expenses,
  categories,
  currencyCode,
  selectedMonthKey,
  selectedCategoryFilterId,
  onSelectCategoryFilter,
  onEditExpense,
  onDeleted,
}: ExpenseListProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const selectedCategory = selectedCategoryFilterId
    ? categoryById.get(selectedCategoryFilterId) ?? null
    : null;

  const filteredExpenses = selectedCategoryFilterId
    ? expenses.filter((exp) => exp.category_id === selectedCategoryFilterId)
    : expenses;

  const handleDelete = async (expenseId: string) => {
    setDeletingId(expenseId);
    setActionError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("rpc_delete_expense", {
        p_expense_id: expenseId,
      });

      if (error) {
        setActionError(
          mapSupabaseError(error, "Could not delete this expense.").message,
        );
        setDeletingId(null);
        setConfirmDeleteId(null);
        return;
      }

      setDeletingId(null);
      setConfirmDeleteId(null);
      onDeleted();
    } catch {
      setActionError("Network error while deleting expense. Please try again.");
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  return (
    <section
      aria-label="Expenses"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
            Expenses
          </h2>
          <p className="text-[13px] text-[var(--text-secondary)]">
            {filteredExpenses.length}{" "}
            {filteredExpenses.length === 1 ? "entry" : "entries"} in{" "}
            {formatMonthLabel(selectedMonthKey)}
            {selectedCategory ? ` · ${selectedCategory.name}` : ""}
          </p>
        </div>

        {selectedCategoryFilterId ? (
          <button
            type="button"
            onClick={() => onSelectCategoryFilter(null)}
            className="flex min-h-[44px] items-center gap-1 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        ) : null}
      </div>

      {/* Scrollable category filter pills */}
      <div
        className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1"
        role="tablist"
        aria-label="Filter expenses by category"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategoryFilterId === null}
          onClick={() => onSelectCategoryFilter(null)}
          className={`min-h-[40px] shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition ${
            selectedCategoryFilterId === null
              ? "bg-[var(--accent-primary)] text-white"
              : "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          All
        </button>

        {categories.map((cat) => {
          const isActive = selectedCategoryFilterId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectCategoryFilter(isActive ? null : cat.id)}
              className={`min-h-[40px] shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition ${
                isActive
                  ? "bg-[var(--accent-primary)] text-white"
                  : "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {cat.name}
            </button>
          );
        })}
      </div>

      {actionError ? (
        <p
          role="alert"
          className="mb-3 rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--semantic-danger)]"
        >
          {actionError}
        </p>
      ) : null}

      {filteredExpenses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-8 text-center">
          <p className="text-[15px] font-semibold text-[var(--text-primary)]">
            {selectedCategory
              ? `No ${selectedCategory.name} expenses`
              : `No expenses logged in ${formatMonthLabel(selectedMonthKey)} yet`}
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            {selectedCategory
              ? "Try clearing the filter or tap + Add expense."
              : "Tap + Add expense below to log your first entry."}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {filteredExpenses.map((expense) => {
            const category = categoryById.get(expense.category_id);
            const isStandard = expense.entry_type === "standard";
            const isConfirmingDelete = confirmDeleteId === expense.id;
            const isDeletingThis = deletingId === expense.id;
            const accountBadgeLabel =
              expense.entry_type === "paid_for_me"
                ? "Paid for me"
                : expense.account_id === "aib"
                  ? "AIB"
                  : "Revolut";
            const accountDotColor =
              expense.entry_type === "paid_for_me"
                ? "var(--semantic-warning)"
                : expense.account_id === "aib"
                  ? "var(--aib-brand)"
                  : "var(--revolut-brand)";
            const hasDifferentShare =
              expense.user_share_cents !== expense.total_amount_cents;

            return (
              <li key={expense.id} className="py-3 first:pt-1 last:pb-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                        {category?.name ?? "Unknown category"}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: accountDotColor }}
                          aria-hidden="true"
                        />
                        {accountBadgeLabel}
                      </span>
                    </div>

                    {expense.note ? (
                      <p className="mt-0.5 truncate text-[13px] text-[var(--text-secondary)]">
                        {expense.note}
                      </p>
                    ) : null}

                    <p className="tabular-nums mt-0.5 text-[12px] text-[var(--text-muted)]">
                      {formatDisplayDate(expense.date)}
                      {hasDifferentShare
                        ? ` · Paid ${formatCents(expense.total_amount_cents, currencyCode)} total`
                        : ""}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="tabular-nums text-[16px] font-bold text-[var(--text-primary)]">
                      {formatCents(expense.user_share_cents, currencyCode)}
                    </p>
                    {hasDifferentShare ? (
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">
                        Your share
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-end gap-2">
                  {isConfirmingDelete ? (
                    <>
                      <button
                        type="button"
                        disabled={isDeletingThis}
                        onClick={() => setConfirmDeleteId(null)}
                        className="flex min-h-[40px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13px] font-semibold text-[var(--text-primary)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingThis}
                        onClick={() => handleDelete(expense.id)}
                        className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--semantic-danger)] px-3 text-[13px] font-semibold text-white disabled:opacity-60"
                      >
                        {isDeletingThis ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Confirm
                      </button>
                    </>
                  ) : (
                    <>
                      {isStandard ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            onEditExpense(expense);
                          }}
                          aria-label={`Edit ${category?.name ?? "expense"}`}
                          className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </button>
                      ) : (
                        <span className="text-[12px] font-medium text-[var(--text-muted)]">
                          Split edit in Phase 4
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setConfirmDeleteId(expense.id);
                        }}
                        aria-label={`Delete ${category?.name ?? "expense"}`}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] px-2.5 text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
