"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, Settings } from "lucide-react";
import {
  formatMonthLabel,
  getNextMonthKey,
  getPreviousMonthKey,
} from "@/lib/dates";

interface MonthNavigatorProps {
  selectedMonthKey: string;
  currentMonthKey: string;
  onSelectMonth: (monthKey: string) => void;
  isNavigating?: boolean;
  /** "header" keeps the sticky top bar (used on /summary); "pill" renders a compact inline bar (used on /). */
  variant?: "header" | "pill";
}

export function MonthNavigator({
  selectedMonthKey,
  currentMonthKey,
  onSelectMonth,
  isNavigating = false,
  variant = "header",
}: MonthNavigatorProps) {
  const prevMonthKey = getPreviousMonthKey(selectedMonthKey);
  const nextMonthKey = getNextMonthKey(selectedMonthKey);
  const isAtCurrentMonth = selectedMonthKey >= currentMonthKey;

  if (variant === "pill") {
    return (
      <div
        role="navigation"
        aria-label="Month navigation"
        className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1"
      >
        <button
          type="button"
          onClick={() => onSelectMonth(prevMonthKey)}
          disabled={isNavigating}
          aria-label={`View ${formatMonthLabel(prevMonthKey)}`}
          className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.95] disabled:opacity-50"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <p className="font-display truncate text-[15px] font-bold leading-tight text-[var(--text-primary)]">
            {formatMonthLabel(selectedMonthKey)}
          </p>
          {!isAtCurrentMonth ? (
            <button
              type="button"
              onClick={() => onSelectMonth(currentMonthKey)}
              disabled={isNavigating}
              className="text-[11px] font-semibold text-[var(--accent-secondary)] hover:underline"
            >
              Back to current month
            </button>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => onSelectMonth(nextMonthKey)}
          disabled={isAtCurrentMonth || isNavigating}
          aria-label={
            isAtCurrentMonth
              ? "Current month selected"
              : `View ${formatMonthLabel(nextMonthKey)}`
          }
          className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center justify-between gap-2 px-3">
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <button
            type="button"
            onClick={() => onSelectMonth(prevMonthKey)}
            disabled={isNavigating}
            aria-label={`View ${formatMonthLabel(prevMonthKey)}`}
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.95] disabled:opacity-50"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <h1 className="font-display truncate text-[18px] font-bold leading-tight text-[var(--text-primary)]">
              {formatMonthLabel(selectedMonthKey)}
            </h1>
            {!isAtCurrentMonth ? (
              <button
                type="button"
                onClick={() => onSelectMonth(currentMonthKey)}
                disabled={isNavigating}
                className="text-[11px] font-semibold text-[var(--accent-secondary)] hover:underline"
              >
                Back to current month
              </button>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => onSelectMonth(nextMonthKey)}
            disabled={isAtCurrentMonth || isNavigating}
            aria-label={
              isAtCurrentMonth
                ? "Current month selected"
                : `View ${formatMonthLabel(nextMonthKey)}`
            }
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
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
  );
}
