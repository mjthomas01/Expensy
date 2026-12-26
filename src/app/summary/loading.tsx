import { BottomNav } from "@/components/layout/BottomNav";

export default function SummaryLoading() {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center justify-between gap-2 px-3">
          <div className="skeleton-pulse h-9 w-9 rounded-xl" />
          <div className="skeleton-pulse h-6 w-36 rounded-lg" />
          <div className="flex items-center gap-2">
            <div className="skeleton-pulse h-9 w-9 rounded-xl" />
            <div className="skeleton-pulse h-10 w-10 rounded-xl" />
          </div>
        </div>
      </header>

      <main
        aria-busy="true"
        aria-label="Loading Summary"
        className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="skeleton-pulse h-12 w-full rounded-2xl" />
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="skeleton-pulse h-4 w-36 rounded-full" />
          <div className="skeleton-pulse mt-2 h-8 w-32 rounded-lg" />
          <div className="skeleton-pulse mt-3 h-2.5 w-full rounded-full" />
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="skeleton-pulse h-4 w-40 rounded-full" />
          <div className="skeleton-pulse mx-auto mt-6 h-[180px] w-[180px] rounded-full" />
        </div>
        <div className="skeleton-pulse h-[220px] w-full rounded-2xl" />
      </main>

      <BottomNav />
    </div>
  );
}
