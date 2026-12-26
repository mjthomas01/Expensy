"use client";

import { useState } from "react";
import { Fuel, Loader2, Pencil, Trash2, X } from "lucide-react";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { formatDisplayDate, formatMonthLabel } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type {
  ExpenseDetailMeta,
  PetrolSplitView,
} from "@/lib/queries/home";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import type { Category, CurrencyCode, Expense } from "@/types/database";

interface ExpenseListProps {
  expenses: Expense[];
  expenseDetails: Record<string, ExpenseDetailMeta>;
  categories: Category[];
  currencyCode: CurrencyCode;
  selectedMonthKey: string;
  selectedCategoryFilterId: string | null;
  hasAnyPetrolExpenses: boolean;
  onSelectCategoryFilter: (categoryId: string | null) => void;
  onEditExpense: (expense: Expense) => void;
  onOpenPetrolSplit: (petrolExpenseId?: string | null) => void;
  onEditPetrolSplit: (petrolSplit: PetrolSplitView) => void;
  onDeleted: () => void;
}

export function ExpenseList({
  expenses,
  expenseDetails,
  categories,
  currencyCode,
  selectedMonthKey,
  selectedCategoryFilterId,
  hasAnyPetrolExpenses,
  onSelectCategoryFilter,
  onEditExpense,
  onOpenPetrolSplit,
  onEditPetrolSplit,
  onDeleted,
}: ExpenseListProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteSplitId, setConfirmDeleteSplitId] = useState<
    string | null
  >(null);
  const [deletingSplitId, setDeletingSplitId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const selectedCategory = selectedCategoryFilterId
    ? categoryById.get(selectedCategoryFilterId) ?? null
    : null;

  const filteredExpenses = selectedCategoryFilterId
    ? expenses.filter((exp) => exp.category_id === selectedCategoryFilterId)
    : expenses;

  const handleDeleteExpense = async (expenseId: string) => {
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

  const handleDeletePetrolSplit = async (petrolSplitId: string) => {
    setDeletingSplitId(petrolSplitId);
    setActionError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("rpc_delete_petrol_split", {
        p_petrol_split_id: petrolSplitId,
      });

      if (error) {
        setActionError(
          mapSupabaseError(error, "Could not delete this petrol split.").message,
        );
        setDeletingSplitId(null);
        setConfirmDeleteSplitId(null);
        return;
      }

      setDeletingSplitId(null);
      setConfirmDeleteSplitId(null);
      onDeleted();
    } catch {
      setActionError(
        "Network error while deleting petrol split. Please try again.",
      );
      setDeletingSplitId(null);
      setConfirmDeleteSplitId(null);
    }
  };

  return (
    <section
      id="expenses"
      aria-label="Expenses"
      className="scroll-mt-[68px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
            Expenses
          </h2>
          <p className="text-[13px] text-[var(--text-secondary)]">
            {filteredExpenses.length}{" "}
            {filteredExpenses.length === 1 ? "entry" : "entries"} in{" "}
            {formatMonthLabel(selectedMonthKey)}
            {selectedCategory ? ` · ${selectedCategory.name}` : ""}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {hasAnyPetrolExpenses ? (
            <button
              type="button"
              onClick={() => onOpenPetrolSplit(null)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.98]"
            >
              <Fuel className="h-3.5 w-3.5" aria-hidden="true" />
              Petrol split
            </button>
          ) : null}

          {selectedCategoryFilterId ? (
            <button
              type="button"
              onClick={() => onSelectCategoryFilter(null)}
              className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 active:scale-[0.98]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          ) : null}
        </div>
      </div>

      {/* Scrollable category filter pills with small icons */}
      <div
        className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1"
        role="tablist"
        aria-label="Filter expenses by category"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategoryFilterId === null}
          onClick={() => onSelectCategoryFilter(null)}
          className={`min-h-[40px] shrink-0 rounded-full px-4 text-[13px] font-semibold transition active:scale-[0.97] ${
            selectedCategoryFilterId === null
              ? "bg-[var(--accent-primary)] text-[var(--accent-ink)]"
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
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition active:scale-[0.97] ${
                isActive
                  ? "bg-[var(--accent-primary)] text-[var(--accent-ink)]"
                  : "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <CategoryIcon
                slug={cat.slug}
                name={cat.name}
                variant="inline"
                size="sm"
              />
              <span>{cat.name}</span>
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
        <div className="rounded-2xl bg-[var(--bg-surface-subtle)]/60 px-4 py-8 text-center">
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
            const meta = expenseDetails[expense.id];
            const isPetrolStandard =
              category?.slug === "petrol" && expense.entry_type === "standard";
            const attachedPetrolSplits = meta?.petrolSplits ?? [];
            const isConfirmingDelete = confirmDeleteId === expense.id;
            const isDeletingThis = deletingId === expense.id;
            const hasDifferentShare =
              expense.user_share_cents !== expense.total_amount_cents;

            const accountBadgeLabel =
              expense.entry_type === "paid_for_me"
                ? meta?.paidByPersonName
                  ? `Paid by ${meta.paidByPersonName}`
                  : "Paid for me"
                : expense.account_id === "aib"
                  ? "AIB"
                  : "Revolut";
            const accountDotColor =
              expense.entry_type === "paid_for_me"
                ? "var(--semantic-warning)"
                : expense.account_id === "aib"
                  ? "var(--aib-brand)"
                  : "var(--revolut-brand)";

            return (
              <li key={expense.id} className="py-3 first:pt-1 last:pb-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <CategoryIcon
                      slug={category?.slug}
                      name={category?.name}
                      size="md"
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                          {category?.name ?? "Unknown category"}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: accountDotColor }}
                            aria-hidden="true"
                          />
                          {accountBadgeLabel}
                        </span>
                        {expense.entry_type === "split" ? (
                          <span className="rounded-full bg-[var(--semantic-positive-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--semantic-positive)]">
                            Split
                          </span>
                        ) : null}
                        {meta?.isRepaidLocked ? (
                          <span className="rounded-full bg-[var(--semantic-warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--semantic-warning)]">
                            Repaid
                          </span>
                        ) : null}
                      </div>

                      {expense.note ? (
                        <p className="mt-0.5 truncate text-[13px] text-[var(--text-secondary)]">
                          {expense.note}
                        </p>
                      ) : null}

                      {hasDifferentShare ? (
                        <p className="tabular-nums mt-0.5 text-[12px] font-medium text-[var(--text-secondary)]">
                          Paid {formatCents(expense.total_amount_cents, currencyCode)}{" "}
                          • Your share{" "}
                          {formatCents(expense.user_share_cents, currencyCode)}
                        </p>
                      ) : null}

                      {expense.entry_type === "split" &&
                      meta &&
                      meta.splitShares.length > 0 ? (
                        <p className="tabular-nums mt-0.5 text-[12px] text-[var(--text-muted)]">
                          Split:{" "}
                          {meta.splitShares
                            .map(
                              (s) =>
                                `${s.personName} ${formatCents(s.amountCents, currencyCode)}`,
                            )
                            .join(", ")}
                        </p>
                      ) : null}

                      {expense.entry_type === "paid_for_me" &&
                      meta &&
                      (meta.clearedByPaidForMeCents > 0 ||
                        meta.overflowYouOweCents > 0) ? (
                        <p className="tabular-nums mt-0.5 text-[12px] text-[var(--text-muted)]">
                          {meta.clearedByPaidForMeCents > 0
                            ? `Cleared ${formatCents(meta.clearedByPaidForMeCents, currencyCode)}`
                            : ""}
                          {meta.clearedByPaidForMeCents > 0 &&
                          meta.overflowYouOweCents > 0
                            ? " · "
                            : ""}
                          {meta.overflowYouOweCents > 0
                            ? `You owe ${formatCents(meta.overflowYouOweCents, currencyCode)}`
                            : ""}
                        </p>
                      ) : null}

                      <p className="tabular-nums mt-0.5 text-[12px] text-[var(--text-muted)]">
                        {formatDisplayDate(expense.date)}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-display tabular-nums text-[16px] font-bold text-[var(--text-primary)]">
                      {formatCents(expense.user_share_cents, currencyCode)}
                    </p>
                    {hasDifferentShare ? (
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">
                        Your share
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Attached petrol splits listed right below their parent Petrol fill-up */}
                {attachedPetrolSplits.length > 0 ? (
                  <div className="mt-2.5 space-y-2 rounded-xl bg-[var(--bg-surface-subtle)] p-2.5">
                    {attachedPetrolSplits.map((ps) => {
                      const isConfirmingPsDelete =
                        confirmDeleteSplitId === ps.id;
                      const isDeletingPs = deletingSplitId === ps.id;

                      return (
                        <div
                          key={ps.id}
                          className="flex flex-col gap-1.5 border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="tabular-nums text-[12px] font-semibold text-[var(--text-primary)]">
                                <span className="text-[var(--accent-text)]">
                                  Petrol split
                                </span>{" "}
                                · −{formatCents(ps.totalCents, currencyCode)}
                              </p>
                              <p className="tabular-nums text-[12px] text-[var(--text-secondary)]">
                                {ps.shares
                                  .map(
                                    (s) =>
                                      `${s.personName} ${formatCents(s.amountCents, currencyCode)}`,
                                  )
                                  .join(", ")}
                              </p>
                              <p className="tabular-nums text-[11px] text-[var(--text-muted)]">
                                Logged {formatDisplayDate(ps.date)}
                                {ps.note ? ` · ${ps.note}` : ""}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {isConfirmingPsDelete ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isDeletingPs}
                                    onClick={() =>
                                      setConfirmDeleteSplitId(null)
                                    }
                                    className="flex min-h-[36px] items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[12px] font-semibold text-[var(--text-primary)] active:scale-[0.98]"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isDeletingPs}
                                    onClick={() =>
                                      handleDeletePetrolSplit(ps.id)
                                    }
                                    className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--semantic-danger)] px-2 text-[12px] font-semibold text-white active:scale-[0.98] disabled:opacity-60"
                                  >
                                    {isDeletingPs ? (
                                      <Loader2
                                        className="h-3 w-3 animate-spin"
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                    Delete
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActionError(null);
                                      onEditPetrolSplit(ps);
                                    }}
                                    aria-label="Edit petrol split"
                                    className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[var(--bg-surface)] px-2.5 text-[12px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 active:scale-[0.98]"
                                  >
                                    <Pencil
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActionError(null);
                                      setConfirmDeleteSplitId(ps.id);
                                    }}
                                    aria-label="Delete petrol split"
                                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)] active:scale-[0.98]"
                                  >
                                    <Trash2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                  {isPetrolStandard && !isConfirmingDelete ? (
                    <button
                      type="button"
                      onClick={() => onOpenPetrolSplit(expense.id)}
                      className="mr-auto flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[12px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.98]"
                    >
                      <Fuel className="h-3.5 w-3.5" aria-hidden="true" />
                      Log petrol split
                    </button>
                  ) : null}

                  {isConfirmingDelete ? (
                    <>
                      <button
                        type="button"
                        disabled={isDeletingThis}
                        onClick={() => setConfirmDeleteId(null)}
                        className="flex min-h-[38px] items-center rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--text-primary)] active:scale-[0.98]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingThis}
                        onClick={() => handleDeleteExpense(expense.id)}
                        className="flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--semantic-danger)] px-3 text-[13px] font-semibold text-white active:scale-[0.98] disabled:opacity-60"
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
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          onEditExpense(expense);
                        }}
                        aria-label={`Edit ${category?.name ?? "expense"}`}
                        className="flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 active:scale-[0.98]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setConfirmDeleteId(expense.id);
                        }}
                        aria-label={`Delete ${category?.name ?? "expense"}`}
                        className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] px-2.5 text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)] active:scale-[0.98]"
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
