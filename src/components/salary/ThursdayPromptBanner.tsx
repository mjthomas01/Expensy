"use client";

import { CalendarClock, ChevronRight } from "lucide-react";
import { formatDisplayDate } from "@/lib/dates";

interface ThursdayPromptBannerProps {
  dueThursdayDate: string;
  onLogSalary: () => void;
}

export function ThursdayPromptBanner({
  dueThursdayDate,
  onLogSalary,
}: ThursdayPromptBannerProps) {
  const formattedDate = formatDisplayDate(dueThursdayDate);

  return (
    <button
      type="button"
      onClick={onLogSalary}
      className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--semantic-warning)]/35 bg-[var(--semantic-warning-bg)] px-4 py-3 text-left transition hover:brightness-[0.98] active:scale-[0.99]"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--semantic-warning)]/15 text-[var(--semantic-warning)]">
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-[var(--text-primary)]">
            Thursday salary not logged yet
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            Log your pay for Thursday {formattedDate} into AIB.
          </p>
        </div>
      </div>

      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--semantic-warning)] px-3 py-1.5 text-[12px] font-semibold text-white">
        Log
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </button>
  );
}
