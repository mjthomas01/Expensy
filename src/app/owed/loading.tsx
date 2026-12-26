import { BottomNav } from "@/components/layout/BottomNav";

export default function OwedLoading() {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center justify-between px-4">
          <div className="skeleton-pulse h-6 w-24 rounded-lg" />
          <div className="skeleton-pulse h-10 w-10 rounded-xl" />
        </div>
      </header>

      <main
        aria-busy="true"
        aria-label="Loading Owed"
        className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="skeleton-pulse h-12 w-full rounded-2xl" />
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="skeleton-pulse h-3.5 w-28 rounded-full" />
          <div className="skeleton-pulse mt-2 h-8 w-36 rounded-lg" />
        </div>
        <div className="space-y-3">
          <div className="skeleton-pulse h-28 w-full rounded-2xl" />
          <div className="skeleton-pulse h-28 w-full rounded-2xl" />
          <div className="skeleton-pulse h-24 w-full rounded-2xl" />
        </div>
      </main>

      <BottomNav />
    </div>
  );
}
