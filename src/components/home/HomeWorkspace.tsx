"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BalanceEditModal } from "@/components/accounts/BalanceEditModal";
import { YourAccountsCard } from "@/components/accounts/YourAccountsCard";
import { ExpenseFormSheet } from "@/components/expenses/ExpenseFormSheet";
import { ExpenseList } from "@/components/expenses/ExpenseList";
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
import {
  calculateCategoryPlanRows,
  calculateOverallPlanSummary,
} from "@/lib/plan";
import type { HomePageData } from "@/lib/queries/home";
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

  useEffect(() => {
    if (openEditPlanInitially) {
      setIsEditPlanOpen(true);
    }
  }, [openEditPlanInitially]);

  // Clear category filter if the category disappears after a refresh.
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
          categories={data.categories}
          currencyCode={data.currencyCode}
          selectedMonthKey={data.selectedMonthKey}
          selectedCategoryFilterId={selectedCategoryFilterId}
          onSelectCategoryFilter={setSelectedCategoryFilterId}
          onEditExpense={(expense) => {
            setEditingExpense(expense);
            setIsExpenseFormOpen(true);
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
        categories={data.categories}
        accounts={data.accounts}
        currencyCode={data.currencyCode}
        defaultDate={defaultExpenseDate}
        initialCategoryId={selectedCategoryFilterId}
        onClose={() => {
          setIsExpenseFormOpen(false);
          setEditingExpense(null);
        }}
        onSaved={refreshData}
        onFirstLogPrompt={(prompt) => setFirstLogPrompt(prompt)}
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
