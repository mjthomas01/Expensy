"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Settings, X } from "lucide-react";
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
import { SalaryAndTransfersSection } from "@/components/salary/SalaryAndTransfersSection";
import { SalaryModal } from "@/components/salary/SalaryModal";
import { ThursdayPromptBanner } from "@/components/salary/ThursdayPromptBanner";
import { TransferModal } from "@/components/salary/TransferModal";
import { HiddenSavingsSection } from "@/components/savings/HiddenSavingsSection";
import { SavingsEntryModal } from "@/components/savings/SavingsEntryModal";
import { SavingsGoalModal } from "@/components/savings/SavingsGoalModal";
import {
  getMonthDateRange,
  getMostRecentThursdayOnOrBefore,
} from "@/lib/dates";
import { formatCents } from "@/lib/money";
import {
  calculateCategoryPlanRows,
  calculateOverallPlanSummary,
} from "@/lib/plan";
import type { HomePageData, PetrolSplitView } from "@/lib/queries/home";
import type {
  AccountId,
  AccountTransfer,
  Expense,
  SalaryEntry,
  SavingsEntry,
  SavingsEntryType,
} from "@/types/database";

interface HomeWorkspaceProps {
  data: HomePageData;
  userDisplayName?: string;
  openEditPlanInitially?: boolean;
  openSalaryPromptInitially?: boolean;
  initialCategoryFilterId?: string | null;
  initialEditExpenseId?: string | null;
  initialEditPetrolSplitId?: string | null;
  initialEditSalaryId?: string | null;
  initialEditTransferId?: string | null;
}

export function HomeWorkspace({
  data,
  userDisplayName = "Melvin",
  openEditPlanInitially = false,
  openSalaryPromptInitially = false,
  initialCategoryFilterId = null,
  initialEditExpenseId = null,
  initialEditPetrolSplitId = null,
  initialEditSalaryId = null,
  initialEditTransferId = null,
}: HomeWorkspaceProps) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();

  const resolvedInitialCategoryId = useMemo(() => {
    if (!initialCategoryFilterId) {
      return null;
    }
    return data.categories.some((cat) => cat.id === initialCategoryFilterId)
      ? initialCategoryFilterId
      : null;
  }, [initialCategoryFilterId, data.categories]);

  const [selectedCategoryFilterId, setSelectedCategoryFilterId] = useState<
    string | null
  >(resolvedInitialCategoryId);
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

  // Salary & transfer modal state
  const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false);
  const [editingSalary, setEditingSalary] = useState<SalaryEntry | null>(null);
  const [salaryDefaultDateOverride, setSalaryDefaultDateOverride] = useState<
    string | null
  >(null);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [editingTransfer, setEditingTransfer] =
    useState<AccountTransfer | null>(null);

  // Hidden savings modal state
  const [isSavingsGoalModalOpen, setIsSavingsGoalModalOpen] = useState(false);
  const [isSavingsEntryModalOpen, setIsSavingsEntryModalOpen] = useState(false);
  const [savingsInitialType, setSavingsInitialType] =
    useState<SavingsEntryType>("deposit");
  const [editingSavingsEntry, setEditingSavingsEntry] =
    useState<SavingsEntry | null>(null);

  // One-shot guard so saving/refreshing after a deep-link never re-opens the modal.
  const handledDeepLinkKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const key = [
      openEditPlanInitially ? "plan" : "",
      openSalaryPromptInitially ? "salaryPrompt" : "",
      initialEditExpenseId ? `exp:${initialEditExpenseId}` : "",
      initialEditPetrolSplitId ? `ps:${initialEditPetrolSplitId}` : "",
      initialEditSalaryId ? `sal:${initialEditSalaryId}` : "",
      initialEditTransferId ? `tr:${initialEditTransferId}` : "",
    ]
      .filter(Boolean)
      .join("|");

    if (!key || handledDeepLinkKeyRef.current === key) {
      return;
    }

    if (openEditPlanInitially) {
      handledDeepLinkKeyRef.current = key;
      setIsEditPlanOpen(true);
      return;
    }

    if (openSalaryPromptInitially && !data.hasLoggedDueThursdaySalary) {
      handledDeepLinkKeyRef.current = key;
      setEditingSalary(null);
      setSalaryDefaultDateOverride(data.dueThursdayDate);
      setIsSalaryModalOpen(true);
      return;
    }

    if (initialEditExpenseId) {
      const target = data.expenses.find((exp) => exp.id === initialEditExpenseId);
      if (target) {
        handledDeepLinkKeyRef.current = key;
        setEditingExpense(target);
        setIsExpenseFormOpen(true);
      }
      return;
    }

    if (initialEditPetrolSplitId) {
      for (const detail of Object.values(data.expenseDetails)) {
        const split = detail.petrolSplits.find(
          (ps) => ps.id === initialEditPetrolSplitId,
        );
        if (split) {
          handledDeepLinkKeyRef.current = key;
          setEditingPetrolSplit(split);
          setPetrolInitialExpenseId(split.petrolExpenseId);
          setIsPetrolSplitOpen(true);
          return;
        }
      }
      return;
    }

    if (initialEditSalaryId) {
      const target = data.salaryEntries.find(
        (sal) => sal.id === initialEditSalaryId,
      );
      if (target) {
        handledDeepLinkKeyRef.current = key;
        setEditingSalary(target);
        setSalaryDefaultDateOverride(null);
        setIsSalaryModalOpen(true);
      }
      return;
    }

    if (initialEditTransferId) {
      const target = data.transfers.find(
        (tr) => tr.id === initialEditTransferId,
      );
      if (target) {
        handledDeepLinkKeyRef.current = key;
        setEditingTransfer(target);
        setIsTransferModalOpen(true);
      }
    }
  }, [
    openEditPlanInitially,
    openSalaryPromptInitially,
    data.hasLoggedDueThursdaySalary,
    data.dueThursdayDate,
    initialEditExpenseId,
    initialEditPetrolSplitId,
    initialEditSalaryId,
    initialEditTransferId,
    data.expenses,
    data.expenseDetails,
    data.salaryEntries,
    data.transfers,
  ]);

  useEffect(() => {
    setSelectedCategoryFilterId(resolvedInitialCategoryId);
  }, [resolvedInitialCategoryId]);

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

  const defaultSalaryDate =
    salaryDefaultDateOverride ??
    (data.isCurrentMonth
      ? data.dueThursdayDate
      : getMostRecentThursdayOnOrBefore(
          getMonthDateRange(data.selectedMonthKey).end,
        ));

  const categoryIdsWithEntries = useMemo(
    () => new Set(data.expenses.map((expense) => expense.category_id)),
    [data.expenses],
  );

  const showThursdayPrompt =
    data.isCurrentMonth &&
    !data.schemaNotPushed &&
    !data.hasLoggedDueThursdaySalary;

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
    firstLogPrompt !== null ||
    isSalaryModalOpen ||
    isTransferModalOpen ||
    isSavingsGoalModalOpen ||
    isSavingsEntryModalOpen;

  const displayInitial =
    userDisplayName.trim().charAt(0).toUpperCase() || "M";

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[64px] w-full max-w-[480px] items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <div
              aria-hidden="true"
              className="font-display flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-2xl bg-[#201F1F] text-[19px] font-extrabold text-[#CEF62E] shadow-sm dark:border dark:border-white/10 dark:bg-[#2A2929]"
            >
              {displayInitial}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-medium leading-tight text-[var(--text-secondary)]">
                Hello,
              </p>
              <h1 className="font-display truncate text-[20px] font-extrabold leading-tight tracking-tight text-[var(--text-primary)]">
                {userDisplayName}
              </h1>
            </div>
          </div>

          <Link
            href="/settings"
            prefetch={true}
            aria-label="Settings"
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] active:scale-[0.95]"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </header>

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

        <MonthNavigator
          variant="pill"
          selectedMonthKey={data.selectedMonthKey}
          currentMonthKey={data.currentMonthKey}
          onSelectMonth={handleSelectMonth}
          isNavigating={isNavigating}
        />

        {showThursdayPrompt ? (
          <ThursdayPromptBanner
            dueThursdayDate={data.dueThursdayDate}
            onLogSalary={() => {
              setEditingSalary(null);
              setSalaryDefaultDateOverride(data.dueThursdayDate);
              setIsSalaryModalOpen(true);
            }}
          />
        ) : null}

        <AgainstYourPlan
          rows={planRows}
          categoryIdsWithEntries={categoryIdsWithEntries}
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
        />

        <SalaryAndTransfersSection
          selectedMonthKey={data.selectedMonthKey}
          salaryEntries={data.salaryEntries}
          transfers={data.transfers}
          currencyCode={data.currencyCode}
          onAddSalary={() => {
            setEditingSalary(null);
            setSalaryDefaultDateOverride(null);
            setIsSalaryModalOpen(true);
          }}
          onEditSalary={(entry) => {
            setSalaryDefaultDateOverride(null);
            setEditingSalary(entry);
            setIsSalaryModalOpen(true);
          }}
          onAddTransfer={() => {
            setEditingTransfer(null);
            setIsTransferModalOpen(true);
          }}
          onEditTransfer={(transfer) => {
            setEditingTransfer(transfer);
            setIsTransferModalOpen(true);
          }}
        />

        <HiddenSavingsSection
          goal={data.savings.goal}
          entries={data.savings.entries}
          currencyCode={data.currencyCode}
          onEditGoal={() => setIsSavingsGoalModalOpen(true)}
          onAddEntry={(entryType) => {
            setEditingSavingsEntry(null);
            setSavingsInitialType(entryType);
            setIsSavingsEntryModalOpen(true);
          }}
          onEditEntry={(entry) => {
            setEditingSavingsEntry(entry);
            setSavingsInitialType(entry.entry_type);
            setIsSavingsEntryModalOpen(true);
          }}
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

      <SalaryModal
        isOpen={isSalaryModalOpen}
        editingEntry={editingSalary}
        defaultDate={defaultSalaryDate}
        accounts={data.accounts}
        currencyCode={data.currencyCode}
        onClose={() => {
          setIsSalaryModalOpen(false);
          setEditingSalary(null);
          setSalaryDefaultDateOverride(null);
        }}
        onSaved={refreshData}
      />

      <TransferModal
        isOpen={isTransferModalOpen}
        editingTransfer={editingTransfer}
        defaultDate={defaultExpenseDate}
        accounts={data.accounts}
        currencyCode={data.currencyCode}
        onClose={() => {
          setIsTransferModalOpen(false);
          setEditingTransfer(null);
        }}
        onSaved={refreshData}
      />

      <SavingsGoalModal
        isOpen={isSavingsGoalModalOpen}
        goal={data.savings.goal}
        currencyCode={data.currencyCode}
        onClose={() => setIsSavingsGoalModalOpen(false)}
        onSaved={refreshData}
      />

      <SavingsEntryModal
        isOpen={isSavingsEntryModalOpen}
        initialType={savingsInitialType}
        editingEntry={editingSavingsEntry}
        defaultDate={data.todayDublin}
        accounts={data.accounts}
        currencyCode={data.currencyCode}
        onClose={() => {
          setIsSavingsEntryModalOpen(false);
          setEditingSavingsEntry(null);
        }}
        onSaved={refreshData}
      />
    </div>
  );
}
