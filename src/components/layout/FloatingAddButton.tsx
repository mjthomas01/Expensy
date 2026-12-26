"use client";

import { Plus } from "lucide-react";

interface FloatingAddButtonProps {
  visible: boolean;
  onClick: () => void;
}

export function FloatingAddButton({
  visible,
  onClick,
}: FloatingAddButtonProps) {
  if (!visible) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] z-30">
      <div className="mx-auto flex w-full max-w-[480px] justify-end px-4">
        <button
          type="button"
          onClick={onClick}
          className="pointer-events-auto flex min-h-[50px] items-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 font-display text-[15px] font-bold tracking-[-0.01em] text-[var(--accent-ink)] shadow-[0_10px_28px_-6px_rgba(32,31,31,0.35)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.97] dark:shadow-[0_10px_28px_-6px_rgba(206,246,46,0.28)]"
        >
          <Plus className="h-5 w-5" strokeWidth={2.75} aria-hidden="true" />
          <span>Add expense</span>
        </button>
      </div>
    </div>
  );
}
