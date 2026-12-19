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
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30">
      <div className="mx-auto flex w-full max-w-[480px] justify-end px-4">
        <button
          type="button"
          onClick={onClick}
          className="pointer-events-auto flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 text-[15px] font-semibold text-white shadow-lg shadow-blue-950/25 transition hover:bg-[var(--accent-primary-hover)] active:scale-95"
        >
          <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
          <span>Add expense</span>
        </button>
      </div>
    </div>
  );
}
