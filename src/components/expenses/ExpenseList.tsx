"use client";

import { ChevronRight, Fuel, X } from "lucide-react";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { formatDisplayDate, formatMonthLabel } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type {
  ExpenseDetailMeta,
  PetrolSplitView,
} from "@/lib/queries/home";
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
}

const LIGHT_TINT_CLASSES = [
  "bg-[#E2F9EC]", // soft mint
  "bg-[#E4F0FE]", // soft sky blue
  "bg-[#F4FBD6]", // soft lime-cream
  "bg-[#EAF7DC]", // soft sage
  "bg-[#F0F1EC]", // soft neutral
] as const;

const DARK_TINT_CLASSES = [
  "dark:bg-[#201F1F] dark:bg-[linear-gradient(135deg,rgba(48,228,141,0.11),rgba(32,31,31,0.96)_65%)]",
  "dark:bg-[#201F1F] dark:bg-[linear-gradient(135deg,rgba(97,164,244,0.12),rgba(32,31,31,0.96)_65%)]",
  "dark:bg-[#201F1F] dark:bg-[linear-gradient(135deg,rgba(206,246,46,0.10),rgba(32,31,31,0.96)_65%)]",
  "dark:bg-[#201F1F] dark:bg-[linear-gradient(135deg,rgba(167,139,250,0.10),rgba(32,31,31,0.96)_65%)]",
  "dark:bg-[#201F1F] dark:bg-[linear-gradient(135deg,rgba(255,255,255,0.06),rgba(32,31,31,0.98)_65%)]",
] as const;

const SLUG_TINT_INDEX: Record<string, number> = {
  groceries: 0,
  health: 0,
  send_to_india: 0,
  housing: 1,
  transport: 1,
  car_insurance: 1,
  petrol: 2,
  eating_out: 2,
  entertainment: 3,
  subscriptions: 3,
  aib_loan: 3,
  shopping: 3,
  bills_and_utilities: 4,
  other: 4,
};

function getCardTintClasses(slug: string | undefined, categoryIndex: number): string {
  const mappedIndex =
    slug && SLUG_TINT_INDEX[slug] !== undefined
      ? SLUG_TINT_INDEX[slug]
      : Math.abs(categoryIndex) % LIGHT_TINT_CLASSES.length;
  const light = LIGHT_TINT_CLASSES[mappedIndex] ?? LIGHT_TINT_CLASSES[4];
  const dark = DARK_TINT_CLASSES[mappedIndex] ?? DARK_TINT_CLASSES[4];
  return `${light} border border-black/[0.04] ${dark} dark:border-white/[0.08]`;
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
}: ExpenseListProps) {
  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const categoryIndexById = new Map(
    categories.map((cat, index) => [cat.id, index]),
  );

  const selectedCategory = selectedCategoryFilterId
    ? categoryById.get(selectedCategoryFilterId) ?? null
    : null;

  const filteredExpenses = selectedCategoryFilterId
    ? expenses.filter((exp) => exp.category_id === selectedCategoryFilterId)
    : expenses;

  // Put categories with entries in the viewed month first after "All".
  const categoryIdsWithEntries = new Set(
    expenses.map((exp) => exp.category_id),
  );
  const orderedCategories = [
    ...categories.filter((cat) => categoryIdsWithEntries.has(cat.id)),
    ...categories.filter((cat) => !categoryIdsWithEntries.has(cat.id)),
  ];

  return (
    <section
      id="expenses"
      aria-label="Expenses"
      className="scroll-mt-[76px]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <h2 className="font-display text-[18px] font-bold text-[var(--text-primary)]">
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
              className="flex min-h-[38px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.97]"
            >
              <Fuel className="h-3.5 w-3.5" aria-hidden="true" />
              Petrol split
            </button>
          ) : null}

          {selectedCategoryFilterId ? (
            <button
              type="button"
              onClick={() => onSelectCategoryFilter(null)}
              className="flex min-h-[38px] items-center gap-1 rounded-full bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 active:scale-[0.97]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          ) : null}
        </div>
      </div>

      {/* Scrollable category filter pills (active month categories first) */}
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
              : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          All
        </button>

        {orderedCategories.map((cat) => {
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
                  : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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

      {filteredExpenses.length === 0 ? (
        <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-8 text-center">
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
        <ul className="flex flex-col gap-2.5">
          {filteredExpenses.map((expense) => {
            const category = categoryById.get(expense.category_id);
            const categoryIndex = categoryIndexById.get(expense.category_id) ?? 0;
            const meta = expenseDetails[expense.id];
            const isPetrolStandard =
              category?.slug === "petrol" && expense.entry_type === "standard";
            const attachedPetrolSplits = meta?.petrolSplits ?? [];
            const hasDifferentShare =
              expense.user_share_cents !== expense.total_amount_cents;

            const accountLabel =
              expense.entry_type === "paid_for_me"
                ? meta?.paidByPersonName
                  ? `Paid by ${meta.paidByPersonName}`
                  : "Paid for you"
                : expense.account_id === "aib"
                  ? "AIB"
                  : "Revolut";

            const splitNames =
              expense.entry_type === "split" && meta
                ? meta.splitShares.map((s) => s.personName).join(", ")
                : "";

            const metadataParts = [formatDisplayDate(expense.date), accountLabel];
            if (hasDifferentShare && expense.entry_type === "split") {
              metadataParts.push(
                `Paid ${formatCents(expense.total_amount_cents, currencyCode)}${
                  splitNames ? ` (${splitNames})` : ""
                }`,
              );
            } else if (hasDifferentShare && isPetrolStandard) {
              metadataParts.push(
                `Paid ${formatCents(expense.total_amount_cents, currencyCode)}`,
              );
            } else if (expense.note) {
              metadataParts.push(expense.note);
            }

            const amountPrefix = expense.user_share_cents > 0 ? "−" : "";
            const tintClasses = getCardTintClasses(category?.slug, categoryIndex);

            return (
              <li key={expense.id} className="flex flex-col gap-1.5">
                <div className={`rounded-[20px] ${tintClasses}`}>
                  <button
                    type="button"
                    onClick={() => onEditExpense(expense)}
                    aria-label={`Edit ${category?.name ?? "expense"}, ${formatCents(
                      expense.user_share_cents,
                      currencyCode,
                    )}, ${formatDisplayDate(expense.date)}`}
                    className="flex min-h-[72px] w-full items-center justify-between gap-3 rounded-[20px] p-4 text-left transition active:scale-[0.98]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <CategoryIcon
                        slug={category?.slug}
                        name={category?.name}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-[15px] font-bold leading-snug text-[#201F1F] dark:text-white">
                            {category?.name ?? "Unknown category"}
                          </span>
                          {expense.entry_type === "split" ? (
                            <span className="rounded-full bg-[#201F1F]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#201F1F] dark:bg-[#30E48D]/15 dark:text-[#30E48D]">
                              Split
                            </span>
                          ) : null}
                          {expense.entry_type === "paid_for_me" ? (
                            <span className="rounded-full bg-[#201F1F]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#201F1F] dark:bg-[#61A4F4]/15 dark:text-[#61A4F4]">
                              Paid for you
                            </span>
                          ) : null}
                          {meta?.isRepaidLocked ? (
                            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#92400E] dark:bg-[#FBBF24]/15 dark:text-[#FBBF24]">
                              Repaid
                            </span>
                          ) : null}
                        </div>

                        <p className="tabular-nums mt-0.5 truncate text-[12px] font-medium text-[#5C5B5B] dark:text-[#A1A1AA]">
                          {metadataParts.join(" • ")}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-display tabular-nums text-[17px] font-extrabold leading-tight text-[#201F1F] dark:text-white">
                        {amountPrefix}
                        {formatCents(expense.user_share_cents, currencyCode)}
                      </p>
                      {hasDifferentShare ? (
                        <p className="mt-0.5 text-[11px] font-semibold text-[#5C5B5B] dark:text-[#A1A1AA]">
                          Your share
                        </p>
                      ) : null}
                    </div>
                  </button>

                  {/* Compact Petrol split sub-actions kept accessible without crowding standard cards */}
                  {attachedPetrolSplits.length > 0 || isPetrolStandard ? (
                    <div className="border-t border-black/[0.06] px-4 pb-3 pt-2 dark:border-white/[0.08]">
                      <div className="flex flex-col gap-1.5">
                        {attachedPetrolSplits.map((ps) => (
                          <button
                            key={ps.id}
                            type="button"
                            onClick={() => onEditPetrolSplit(ps)}
                            aria-label={`Edit petrol split from ${formatDisplayDate(ps.date)}`}
                            className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-xl bg-black/[0.04] px-3 py-1.5 text-left transition hover:bg-black/[0.07] active:scale-[0.98] dark:bg-white/[0.05] dark:hover:bg-white/[0.08]"
                          >
                            <span className="tabular-nums min-w-0 truncate text-[12px] font-medium text-[#201F1F] dark:text-[#E4E4E7]">
                              <span className="font-bold">Petrol split</span> · −
                              {formatCents(ps.totalCents, currencyCode)} ·{" "}
                              {ps.shares.map((s) => s.personName).join(", ")}
                            </span>
                            <ChevronRight
                              className="h-3.5 w-3.5 shrink-0 text-[#5C5B5B] dark:text-[#A1A1AA]"
                              aria-hidden="true"
                            />
                          </button>
                        ))}

                        {isPetrolStandard ? (
                          <button
                            type="button"
                            onClick={() => onOpenPetrolSplit(expense.id)}
                            className="inline-flex min-h-[34px] w-fit items-center gap-1.5 rounded-full bg-[#201F1F]/8 px-3 text-[12px] font-semibold text-[#201F1F] transition hover:bg-[#201F1F]/14 active:scale-[0.97] dark:bg-[#CEF62E]/12 dark:text-[#CEF62E]"
                          >
                            <Fuel className="h-3 w-3" aria-hidden="true" />
                            Log petrol split
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
