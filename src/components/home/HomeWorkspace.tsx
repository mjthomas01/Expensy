"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, X } from "lucide-react";
import { BalanceEditModal } from "@/components/accounts/BalanceEditModal";
import { YourAccountsCard } from "@/components/accounts/YourAccountsCard";
import {
  ExpenseFormSheet,
  type PaidForMeResultSummary,
} from "@/components/expenses/ExpenseFormSheet";
import { ExpenseList } from "@/components/expenses/ExpenseList";
import { PetrolSplitSheet } from "@/components/expenses/PetrolSplitSheet";
import { BottomNav } from "@/components/layout/BottomNav";
import { FloatingAddButton } from "@/components/layout/FloatingAddButton";
import { MonthNavigator } from "@/components/layout/MonthNavigator";
import { AddCategoryModal } from "@/components/plan/AddCategoryModal";
import { AgainstYourPlan } from "@/components/plan/AgainstYourPlan";
import { EditPlanSheet } from "@/components/plan/EditPlanSheet";
import {
  FirstLogPlanPrompt,
  type FirstLogPlanPromptData,
} from "@/components/plan/FirstLogPlanPrompt";
import { getMonthDateRange } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import {
  calculateCategoryPlanRows,
  calculateOverallPlanSummary,
} from "@/lib/plan";
import type { HomePageData, PetrolSplitView } from "@/lib/queries/home";
import type { AccountId, Expense } from "@/types/database";

interface HomeWorkspaceProps {
  data: HomePageData;
  openEditPlanInitially?: boolean;
}

export function HomeWorkspace({
  data,
  openEditPlanInitially = false,
}: HomeWorkspaceProps) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();

  const [selectedCategoryFilterId, setSelectedCategoryFilterId] = useState<
    string | null
  >(null);
  const [balanceAccountId, setBalanceAccountId] = useState<AccountId | null>(
    null,
  );
  const [isEditPlanOpen, setIsEditPlanOpen] = useState(openEditPlanInitially);
  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [isExpenseFormOpen, setIsExpenseFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [firstLogPrompt, setFirstLogPrompt] =
    useState<FirstLogPlanPromptData | null>(null);

  // Petrol split sheet state
  const [isPetrolSplitOpen, setIsPetrolSplitOpen] = useState(false);
  const [petrolInitialExpenseId, setPetrolInitialExpenseId] = useState<
    string | null
  >(null);
  const [editingPetrolSplit, setEditingPetrolSplit] =
    useState<PetrolSplitView | null>(null);

  // Paid-for-me feedback banner
  const [paidForMeNotice, setPaidForMeNotice] =
    useState<PaidForMeResultSummary | null>(null);

  useEffect(() => {
    if (openEditPlanInitially) {
      setIsEditPlanOpen(true);
    }
  }, [openEditPlanInitially]);

  useEffect(() => {
    if (
      selectedCategoryFilterId &&
      !data.categories.some((cat) => cat.id === selectedCategoryFilterId)
    ) {
      setSelectedCategoryFilterId(null);
    }
  }, [selectedCategoryFilterId, data.categories]);

  const refreshData = useCallback(() => {
    startTransition(() => {
      router.refresh();
    });
  }, [router]);

  const handleSelectMonth = useCallback(
    (nextMonthKey: string) => {
      setSelectedCategoryFilterId(null);
      startTransition(() => {
        if (nextMonthKey === data.currentMonthKey) {
          router.push("/");
        } else {
          router.push(`/?month=${nextMonthKey}`);
        }
      });
    },
    [router, data.currentMonthKey],
  );

  const planRows = useMemo(
    () => calculateCategoryPlanRows(data.categories, data.expenses),
    [data.categories, data.expenses],
  );

  const planSummary = useMemo(
    () =>
      calculateOverallPlanSummary(
        planRows,
        data.elapsedDays,
        data.daysInMonth,
        data.isCurrentMonth,
      ),
    [planRows, data.elapsedDays, data.daysInMonth, data.isCurrentMonth],
  );

  const defaultExpenseDate = data.isCurrentMonth
    ? data.todayDublin
    : getMonthDateRange(data.selectedMonthKey).end;

  const activeBalanceAccount = balanceAccountId
    ? data.accounts.find((item) => item.account.id === balanceAccountId) ?? {
        account: {
          user_id: "",
          id: balanceAccountId,
          name: balanceAccountId === "aib" ? "AIB" : "Revolut",
          is_initialized: false,
          manual_offset_cents: 0,
          updated_at: "",
        },
        balance_cents: 0,
      }
    : null;

  const anyModalBlockingFab =
    isExpenseFormOpen ||
    isPetrolSplitOpen ||
    balanceAccountId !== null ||
    isEditPlanOpen ||
    isAddCategoryOpen ||
    firstLogPrompt !== null;

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <MonthNavigator
        selectedMonthKey={data.selectedMonthKey}
        currentMonthKey={data.currentMonthKey}
        onSelectMonth={handleSelectMonth}
        isNavigating={isNavigating}
      />

      <main className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(140px+env(safe-area-inset-bottom))] pt-4">
        {data.schemaNotPushed ? (
          <section className="rounded-2xl border border-[var(--semantic-warning)]/30 bg-[var(--semantic-warning-bg)] p-4 text-[13px] text-[var(--semantic-warning)]">
            <p className="font-semibold">Database setup pending</p>
            <p className="mt-1 opacity-90">
              Push{" "}
              <code className="font-mono text-[12px]">
                0001_schema_and_rls.sql
              </code>{" "}
              and{" "}
              <code className="font-mono text-[12px]">
                0002_financial_rpcs.sql
              </code>{" "}
              to Supabase to enable accounts, plans, and expense logging.
            </p>
          </section>
        ) : null}

        {data.loadError ? (
          <section className="rounded-2xl border border-[var(--semantic-danger)]/30 bg-[var(--semantic-danger-bg)] p-4 text-[13px] font-medium text-[var(--semantic-danger)]">
            {data.loadError}
          </section>
        ) : null}

        {paidForMeNotice ? (
          <section
            role="status"
            className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--semantic-positive)]/30 bg-[var(--semantic-positive-bg)] p-3.5 text-[13px] text-[var(--semantic-positive)]"
          >
            <div className="flex items-start gap-2">
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <p className="tabular-nums leading-snug">
                Saved{" "}
                <span className="font-semibold">
                  {formatCents(
                    paidForMeNotice.totalAmountCents,
                    data.currencyCode,
                  )}
                </span>{" "}
                paid by{" "}
                <span className="font-semibold">
                  {paidForMeNotice.personName}
                </span>
                .
                {paidForMeNotice.clearedCents > 0
                  ? ` Cleared ${formatCents(paidForMeNotice.clearedCents, data.currencyCode)} owed to you.`
                  : ""}
                {paidForMeNotice.overflowCents > 0
                  ? ` Added ${formatCents(paidForMeNotice.overflowCents, data.currencyCode)} to You owe.`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPaidForMeNotice(null)}
              aria-label="Dismiss"
              className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </section>
        ) : null}

        <YourAccountsCard
          accounts={data.accounts}
          bothAccountsInitialized={data.bothAccountsInitialized}
          combinedBalanceCents={data.combinedBalanceCents}
          currencyCode={data.currencyCode}
          onEditAccount={(accountId) => setBalanceAccountId(accountId)}
        />

        <AgainstYourPlan
          rows={planRows}
          summary={planSummary}
          currencyCode={data.currencyCode}
          selectedCategoryFilterId={selectedCategoryFilterId}
          onFilterByCategory={(catId) => setSelectedCategoryFilterId(catId)}
          onOpenEditPlan={() => setIsEditPlanOpen(true)}
          onOpenAddCategory={() => setIsAddCategoryOpen(true)}
        />

        <ExpenseList
          expenses={data.expenses}
          expenseDetails={data.expenseDetails}
          categories={data.categories}
          currencyCode={data.currencyCode}
          selectedMonthKey={data.selectedMonthKey}
          selectedCategoryFilterId={selectedCategoryFilterId}
          hasAnyPetrolExpenses={data.petrolExpenseOptions.length > 0}
          onSelectCategoryFilter={setSelectedCategoryFilterId}
          onEditExpense={(expense) => {
            setEditingExpense(expense);
            setIsExpenseFormOpen(true);
          }}
          onOpenPetrolSplit={(petrolExpenseId) => {
            setEditingPetrolSplit(null);
            setPetrolInitialExpenseId(petrolExpenseId ?? null);
            setIsPetrolSplitOpen(true);
          }}
          onEditPetrolSplit={(petrolSplit) => {
            setPetrolInitialExpenseId(petrolSplit.petrolExpenseId);
            setEditingPetrolSplit(petrolSplit);
            setIsPetrolSplitOpen(true);
          }}
          onDeleted={refreshData}
        />
      </main>

      <FloatingAddButton
        visible={!anyModalBlockingFab && !data.schemaNotPushed}
        onClick={() => {
          setEditingExpense(null);
          setIsExpenseFormOpen(true);
        }}
      />

      <BottomNav />

      <BalanceEditModal
        account={activeBalanceAccount}
        currencyCode={data.currencyCode}
        onClose={() => setBalanceAccountId(null)}
        onSaved={refreshData}
      />

      <EditPlanSheet
        isOpen={isEditPlanOpen}
        categories={data.categories}
        currencyCode={data.currencyCode}
        onClose={() => setIsEditPlanOpen(false)}
        onSaved={refreshData}
        onOpenAddCategory={() => setIsAddCategoryOpen(true)}
      />

      <AddCategoryModal
        isOpen={isAddCategoryOpen}
        existingCategories={data.categories}
        currencyCode={data.currencyCode}
        onClose={() => setIsAddCategoryOpen(false)}
        onSaved={refreshData}
      />

      <ExpenseFormSheet
        isOpen={isExpenseFormOpen}
        editingExpense={editingExpense}
        editingExpenseMeta={
          editingExpense ? (data.expenseDetails[editingExpense.id] ?? null) : null
        }
        categories={data.categories}
        accounts={data.accounts}
        people={data.people}
        currencyCode={data.currencyCode}
        defaultDate={defaultExpenseDate}
        initialCategoryId={selectedCategoryFilterId}
        onClose={() => {
          setIsExpenseFormOpen(false);
          setEditingExpense(null);
        }}
        onSaved={refreshData}
        onFirstLogPrompt={(prompt) => setFirstLogPrompt(prompt)}
        onPaidForMeSaved={(summary) => setPaidForMeNotice(summary)}
      />

      <PetrolSplitSheet
        isOpen={isPetrolSplitOpen}
        petrolExpenseOptions={data.petrolExpenseOptions}
        people={data.people}
        currencyCode={data.currencyCode}
        defaultDate={data.todayDublin}
        initialPetrolExpenseId={petrolInitialExpenseId}
        editingPetrolSplit={editingPetrolSplit}
        onClose={() => {
          setIsPetrolSplitOpen(false);
          setEditingPetrolSplit(null);
          setPetrolInitialExpenseId(null);
        }}
        onSaved={refreshData}
      />

      <FirstLogPlanPrompt
        prompt={firstLogPrompt}
        currencyCode={data.currencyCode}
        onResolved={() => {
          setFirstLogPrompt(null);
          refreshData();
        }}
      />
    </div>
  );
}
