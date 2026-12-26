"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import { ManualDebtModal } from "@/components/debts/ManualDebtModal";
import { NetPositionBadge } from "@/components/debts/NetPositionBadge";
import {
  RepayModal,
  type RepayModalTarget,
} from "@/components/debts/RepayModal";
import {
  ExpenseFormSheet,
  type PaidForMeResultSummary,
} from "@/components/expenses/ExpenseFormSheet";
import { BottomNav } from "@/components/layout/BottomNav";
import {
  FirstLogPlanPrompt,
  type FirstLogPlanPromptData,
} from "@/components/plan/FirstLogPlanPrompt";
import { formatDisplayDate } from "@/lib/dates";
import { formatDebtSourceLabel, type DebtItemView } from "@/lib/debts";
import { formatCents } from "@/lib/money";
import type { OwedPageData } from "@/lib/queries/owed";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import type { DebtDirection } from "@/types/database";

interface OwedWorkspaceProps {
  data: OwedPageData;
}

export function OwedWorkspace({ data }: OwedWorkspaceProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<DebtDirection>(data.initialTab);
  const [repayTarget, setRepayTarget] = useState<RepayModalTarget | null>(null);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [editingManualDebt, setEditingManualDebt] =
    useState<DebtItemView | null>(null);
  const [paidForMePersonId, setPaidForMePersonId] = useState<string | null>(
    null,
  );
  const [isPaidForMeOpen, setIsPaidForMeOpen] = useState(false);
  const [firstLogPrompt, setFirstLogPrompt] =
    useState<FirstLogPlanPromptData | null>(null);
  const [paidForMeNotice, setPaidForMeNotice] =
    useState<PaidForMeResultSummary | null>(null);
  const [undoingRepaymentId, setUndoingRepaymentId] = useState<string | null>(
    null,
  );
  const [deletingManualId, setDeletingManualId] = useState<string | null>(null);
  const [confirmDeleteManualId, setConfirmDeleteManualId] = useState<
    string | null
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(data.initialTab);
  }, [data.initialTab]);

  // Smoothly scroll to highlighted person when deep-linked via ?person=<id>.
  useEffect(() => {
    if (!data.highlightedPersonId) {
      return;
    }
    const el = document.getElementById(`person-${data.highlightedPersonId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [data.highlightedPersonId, activeTab]);

  const refreshData = useCallback(() => {
    startTransition(() => {
      router.refresh();
    });
  }, [router]);

  const handleUndoRepayment = async (repaymentId: string) => {
    setUndoingRepaymentId(repaymentId);
    setActionError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("rpc_undo_debt_repayment", {
        p_repayment_id: repaymentId,
      });

      if (error) {
        setActionError(
          mapSupabaseError(error, "Could not undo this repayment.").message,
        );
        setUndoingRepaymentId(null);
        return;
      }

      setUndoingRepaymentId(null);
      refreshData();
    } catch {
      setActionError("Network error while undoing repayment. Please try again.");
      setUndoingRepaymentId(null);
    }
  };

  const handleDeleteManual = async (debtItemId: string) => {
    setDeletingManualId(debtItemId);
    setActionError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.rpc("rpc_delete_manual_debt", {
        p_debt_item_id: debtItemId,
      });

      if (error) {
        setActionError(
          mapSupabaseError(error, "Could not delete this entry.").message,
        );
        setDeletingManualId(null);
        setConfirmDeleteManualId(null);
        return;
      }

      setDeletingManualId(null);
      setConfirmDeleteManualId(null);
      refreshData();
    } catch {
      setActionError("Network error while deleting entry. Please try again.");
      setDeletingManualId(null);
      setConfirmDeleteManualId(null);
    }
  };

  const { overview, currencyCode } = data;
  const activeTotalCents =
    activeTab === "owed_to_you"
      ? overview.totalOwedToYouCents
      : overview.totalYouOweCents;

  const visiblePersonCards = overview.personSummaries.filter((summary) =>
    activeTab === "owed_to_you"
      ? summary.owedToYouItems.length > 0
      : summary.youOweItems.length > 0,
  );

  // Put people with unpaid balances before settled-only people.
  const sortedPersonCards = visiblePersonCards.slice().sort((a, b) => {
    const aAmt = activeTab === "owed_to_you" ? a.owedToYouCents : a.youOweCents;
    const bAmt = activeTab === "owed_to_you" ? b.owedToYouCents : b.youOweCents;
    if ((aAmt > 0) !== (bAmt > 0)) {
      return aAmt > 0 ? -1 : 1;
    }
    return bAmt - aAmt;
  });

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center justify-between px-4">
          <h1 className="font-display text-[20px] font-bold text-[var(--text-primary)]">
            Owed
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingManualDebt(null);
                setIsManualModalOpen(true);
              }}
              className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.97]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Manual
            </button>
            <Link
              href="/settings"
              prefetch={true}
              aria-label="Settings"
              className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] active:scale-[0.95]"
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4">
        {/* Segmented toggle */}
        <div
          className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1"
          role="tablist"
          aria-label="Debt direction"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "owed_to_you"}
            onClick={() => setActiveTab("owed_to_you")}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl px-2 py-1 transition ${
              activeTab === "owed_to_you"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <span className="text-[13px] font-semibold leading-tight">
              Owed to you
            </span>
            <span className="tabular-nums text-[12px] font-bold text-[var(--semantic-positive)]">
              {formatCents(overview.totalOwedToYouCents, currencyCode)}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "you_owe"}
            onClick={() => setActiveTab("you_owe")}
            className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl px-2 py-1 transition ${
              activeTab === "you_owe"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <span className="text-[13px] font-semibold leading-tight">
              You owe
            </span>
            <span className="tabular-nums text-[12px] font-bold text-[var(--semantic-danger)]">
              {formatCents(overview.totalYouOweCents, currencyCode)}
            </span>
          </button>
        </div>

        {/* Summary card */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[13px] font-medium text-[var(--text-secondary)]">
            {activeTab === "owed_to_you"
              ? "Total owed to you"
              : "Total you owe"}
          </p>
          <p
            className={`tabular-nums mt-1 text-[32px] font-bold leading-tight ${
              activeTab === "owed_to_you"
                ? "text-[var(--semantic-positive)]"
                : "text-[var(--semantic-danger)]"
            }`}
          >
            {formatCents(activeTotalCents, currencyCode)}
          </p>

          {overview.hasAnyTwoWay ? (
            <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium text-[var(--text-secondary)]">
                  Overall net position
                </span>
                <span
                  className={`tabular-nums font-bold ${
                    overview.netOverallCents > 0
                      ? "text-[var(--semantic-positive)]"
                      : overview.netOverallCents < 0
                        ? "text-[var(--semantic-danger)]"
                        : "text-[var(--text-primary)]"
                  }`}
                >
                  {overview.netOverallCents > 0
                    ? `+${formatCents(overview.netOverallCents, currencyCode)} to you`
                    : overview.netOverallCents < 0
                      ? `${formatCents(-overview.netOverallCents, currencyCode)} owed`
                      : formatCents(0, currencyCode)}
                </span>
              </div>
            </div>
          ) : null}
        </section>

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
                  {formatCents(paidForMeNotice.totalAmountCents, currencyCode)}
                </span>{" "}
                paid by{" "}
                <span className="font-semibold">
                  {paidForMeNotice.personName}
                </span>
                .
                {paidForMeNotice.clearedCents > 0
                  ? ` Cleared ${formatCents(paidForMeNotice.clearedCents, currencyCode)} owed to you.`
                  : ""}
                {paidForMeNotice.overflowCents > 0
                  ? ` Added ${formatCents(paidForMeNotice.overflowCents, currencyCode)} to You owe.`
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

        {data.loadError || actionError ? (
          <section
            role="alert"
            className="rounded-2xl border border-[var(--semantic-danger)]/30 bg-[var(--semantic-danger-bg)] p-3.5 text-[13px] font-medium text-[var(--semantic-danger)]"
          >
            {actionError ?? data.loadError}
          </section>
        ) : null}

        {sortedPersonCards.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-10 text-center">
            <p className="text-[16px] font-semibold text-[var(--text-primary)]">
              {activeTab === "owed_to_you"
                ? "Nobody owes you anything right now"
                : "You don't owe anyone right now"}
            </p>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              Splits, petrol splits, and manual entries will appear here.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingManualDebt(null);
                setIsManualModalOpen(true);
              }}
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 font-display text-[14px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add manual entry
            </button>
          </section>
        ) : (
          <div className="space-y-4">
            {sortedPersonCards.map((summary) => {
              const items =
                activeTab === "owed_to_you"
                  ? summary.owedToYouItems
                  : summary.youOweItems;
              const personRemainingCents =
                activeTab === "owed_to_you"
                  ? summary.owedToYouCents
                  : summary.youOweCents;
              const unpaidCount =
                activeTab === "owed_to_you"
                  ? summary.owedToYouUnpaidCount
                  : summary.youOweUnpaidCount;
              const isHighlighted =
                data.highlightedPersonId === summary.person.id;

              return (
                <section
                  key={summary.person.id}
                  id={`person-${summary.person.id}`}
                  className={`rounded-2xl border bg-[var(--bg-surface)] p-4 ${
                    isHighlighted
                      ? "border-[var(--accent-secondary)] ring-2 ring-[var(--accent-secondary)]/20"
                      : "border-[var(--border-subtle)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate text-[17px] font-bold text-[var(--text-primary)]">
                        {summary.person.name}
                      </h2>
                      <p className="text-[12px] text-[var(--text-secondary)]">
                        {unpaidCount}{" "}
                        {unpaidCount === 1 ? "unpaid item" : "unpaid items"}
                      </p>
                    </div>
                    <p
                      className={`tabular-nums shrink-0 text-[20px] font-bold ${
                        personRemainingCents === 0
                          ? "text-[var(--text-muted)]"
                          : activeTab === "owed_to_you"
                            ? "text-[var(--semantic-positive)]"
                            : "text-[var(--semantic-danger)]"
                      }`}
                    >
                      {formatCents(personRemainingCents, currencyCode)}
                    </p>
                  </div>

                  {summary.hasTwoWay ? (
                    <div className="mt-2.5">
                      <NetPositionBadge
                        personName={summary.person.name}
                        netCents={summary.netCents}
                        currencyCode={currencyCode}
                        variant="banner"
                      />
                    </div>
                  ) : null}

                  {/* Per-person shortcuts */}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {activeTab === "owed_to_you" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPaidForMePersonId(summary.person.id);
                          setIsPaidForMeOpen(true);
                        }}
                        className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 active:scale-[0.98]"
                      >
                        {summary.person.name} paid for me
                      </button>
                    ) : null}

                    {personRemainingCents > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setRepayTarget({
                            mode: "mark_all",
                            personId: summary.person.id,
                            personName: summary.person.name,
                            direction: activeTab,
                            totalRemainingCents: personRemainingCents,
                            unpaidCount,
                          })
                        }
                        className="font-display flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[var(--accent-primary)] px-3 text-[13px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98]"
                      >
                        Mark all paid
                      </button>
                    ) : null}
                  </div>

                  {/* Individual items */}
                  <ul className="mt-3 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                    {items.map((view) => {
                      const isManual = view.item.source_type === "manual";
                      const isOverdue =
                        activeTab === "owed_to_you" &&
                        !view.isSettled &&
                        view.daysOutstanding > 14;
                      const isConfirmingDel =
                        confirmDeleteManualId === view.item.id;
                      const isDeletingThis = deletingManualId === view.item.id;

                      return (
                        <li key={view.item.id} className="py-3 last:pb-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                                  {view.item.description}
                                </span>
                                <span className="rounded-full bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                                  {formatDebtSourceLabel(view.item.source_type)}
                                </span>
                                {view.isSettled ? (
                                  <span className="rounded-full bg-[var(--semantic-positive-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--semantic-positive)]">
                                    Settled
                                  </span>
                                ) : isOverdue ? (
                                  <span className="tabular-nums rounded-full bg-[var(--semantic-warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--semantic-warning)]">
                                    {view.daysOutstanding}d overdue
                                  </span>
                                ) : null}
                              </div>

                              <p className="tabular-nums mt-0.5 text-[12px] text-[var(--text-muted)]">
                                {formatDisplayDate(view.item.date, {
                                  includeYear: true,
                                })}
                                {!view.isSettled
                                  ? ` · ${view.daysOutstanding === 0 ? "Today" : `${view.daysOutstanding}d ago`}`
                                  : ""}
                              </p>

                              {view.repaidCents > 0 || view.offsetCents > 0 ? (
                                <p className="tabular-nums mt-0.5 text-[12px] text-[var(--text-secondary)]">
                                  Original{" "}
                                  {formatCents(
                                    view.item.original_amount_cents,
                                    currencyCode,
                                  )}
                                  {view.repaidCents > 0
                                    ? ` · Paid ${formatCents(view.repaidCents, currencyCode)}`
                                    : ""}
                                  {view.offsetCents > 0
                                    ? ` · Cleared ${formatCents(view.offsetCents, currencyCode)} (paid for me)`
                                    : ""}
                                </p>
                              ) : null}
                            </div>

                            <p
                              className={`tabular-nums shrink-0 text-[15px] font-bold ${
                                view.isSettled
                                  ? "text-[var(--text-muted)] line-through"
                                  : "text-[var(--text-primary)]"
                              }`}
                            >
                              {formatCents(
                                view.isSettled
                                  ? view.item.original_amount_cents
                                  : view.remainingCents,
                                currencyCode,
                              )}
                            </p>
                          </div>

                          {/* Item actions */}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {!view.isSettled ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setRepayTarget({
                                    mode: "single",
                                    debtItemId: view.item.id,
                                    personName: summary.person.name,
                                    description: view.item.description,
                                    direction: view.item.direction,
                                    remainingCents: view.remainingCents,
                                  })
                                }
                                className="flex min-h-[40px] items-center rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[12px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.98]"
                              >
                                Mark paid
                              </button>
                            ) : null}

                            {isManual ? (
                              isConfirmingDel ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isDeletingThis}
                                    onClick={() =>
                                      setConfirmDeleteManualId(null)
                                    }
                                    className="flex min-h-[40px] items-center rounded-xl border border-[var(--border-subtle)] px-3 text-[12px] font-semibold text-[var(--text-primary)]"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isDeletingThis}
                                    onClick={() =>
                                      handleDeleteManual(view.item.id)
                                    }
                                    className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--semantic-danger)] px-3 text-[12px] font-semibold text-white disabled:opacity-60"
                                  >
                                    {isDeletingThis ? (
                                      <Loader2
                                        className="h-3 w-3 animate-spin"
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                    Confirm
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingManualDebt(view);
                                      setIsManualModalOpen(true);
                                    }}
                                    className="flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--bg-surface-subtle)] px-3 text-[12px] font-semibold text-[var(--text-primary)]"
                                  >
                                    <Pencil
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    Edit
                                  </button>
                                  {!view.isOffsetLocked ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeleteManualId(view.item.id)
                                      }
                                      aria-label={`Delete ${view.item.description}`}
                                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] px-2 text-[var(--semantic-danger)]"
                                    >
                                      <Trash2
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                    </button>
                                  ) : null}
                                </>
                              )
                            ) : null}
                          </div>

                          {/* Recorded repayments with Undo */}
                          {view.repayments.length > 0 ? (
                            <div className="mt-2 space-y-1.5 rounded-xl bg-[var(--bg-canvas)] p-2.5">
                              {view.repayments.map((rep) => {
                                const isUndoing =
                                  undoingRepaymentId === rep.id;
                                const accLabel =
                                  rep.account_id === "aib" ? "AIB" : "Revolut";
                                return (
                                  <div
                                    key={rep.id}
                                    className="flex items-center justify-between gap-2 text-[12px]"
                                  >
                                    <span className="tabular-nums text-[var(--text-secondary)]">
                                      {activeTab === "owed_to_you"
                                        ? `Received ${formatCents(rep.amount_cents, currencyCode)} into ${accLabel}`
                                        : `Paid ${formatCents(rep.amount_cents, currencyCode)} from ${accLabel}`}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isUndoing}
                                      onClick={() =>
                                        handleUndoRepayment(rep.id)
                                      }
                                      className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-[var(--bg-surface)] px-2.5 text-[12px] font-semibold text-[var(--semantic-warning)] shadow-sm transition hover:opacity-90 disabled:opacity-50"
                                    >
                                      {isUndoing ? (
                                        <Loader2
                                          className="h-3 w-3 animate-spin"
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <RotateCcw
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                      )}
                                      Undo
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </main>

      <BottomNav />

      <RepayModal
        target={repayTarget}
        accounts={data.accounts}
        currencyCode={currencyCode}
        onClose={() => setRepayTarget(null)}
        onSaved={refreshData}
      />

      <ManualDebtModal
        isOpen={isManualModalOpen}
        defaultDirection={activeTab}
        defaultDate={data.todayDublin}
        people={data.people}
        currencyCode={currencyCode}
        editingDebt={editingManualDebt}
        onClose={() => {
          setIsManualModalOpen(false);
          setEditingManualDebt(null);
        }}
        onSaved={refreshData}
      />

      <ExpenseFormSheet
        isOpen={isPaidForMeOpen}
        editingExpense={null}
        categories={data.categories}
        accounts={data.accounts}
        people={data.people}
        currencyCode={currencyCode}
        defaultDate={data.todayDublin}
        initialEntryType="paid_for_me"
        initialPaidByPersonId={paidForMePersonId}
        onClose={() => {
          setIsPaidForMeOpen(false);
          setPaidForMePersonId(null);
        }}
        onSaved={refreshData}
        onFirstLogPrompt={(prompt) => setFirstLogPrompt(prompt)}
        onPaidForMeSaved={(summary) => setPaidForMeNotice(summary)}
      />

      <FirstLogPlanPrompt
        prompt={firstLogPrompt}
        currencyCode={currencyCode}
        onResolved={() => {
          setFirstLogPrompt(null);
          refreshData();
        }}
      />
    </div>
  );
}
