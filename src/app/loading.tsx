import { BottomNav } from "@/components/layout/BottomNav";

export default function HomeLoading() {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[64px] w-full max-w-[480px] items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <div className="skeleton-pulse h-[44px] w-[44px] rounded-2xl" />
            <div className="space-y-1.5">
              <div className="skeleton-pulse h-3 w-12 rounded-full" />
              <div className="skeleton-pulse h-5 w-24 rounded-lg" />
            </div>
          </div>
          <div className="skeleton-pulse h-[44px] w-[44px] rounded-xl" />
        </div>
      </header>

      <main
        aria-busy="true"
        aria-label="Loading Home"
        className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(140px+env(safe-area-inset-bottom))] pt-4"
      >
        {/* Hero accounts skeleton */}
        <div className="rounded-3xl bg-[#201F1F] p-5">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <div className="h-3.5 w-24 rounded-full bg-white/10" />
              <div className="h-8 w-36 rounded-lg bg-white/15" />
            </div>
            <div className="h-6 w-16 rounded-full bg-[#CEF62E]/20" />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="h-[80px] rounded-2xl bg-[#2A2929]" />
            <div className="h-[80px] rounded-2xl bg-[#2A2929]" />
          </div>
        </div>

        {/* Compact month navigator pill skeleton */}
        <div className="skeleton-pulse h-[50px] w-full rounded-2xl" />

        {/* Against your plan skeleton */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between">
            <div className="skeleton-pulse h-5 w-36 rounded-lg" />
            <div className="skeleton-pulse h-9 w-24 rounded-xl" />
          </div>
          <div className="mt-4 rounded-xl bg-[var(--bg-surface-subtle)] p-3.5">
            <div className="flex justify-between">
              <div className="skeleton-pulse h-7 w-24 rounded-lg" />
              <div className="skeleton-pulse h-7 w-24 rounded-lg" />
            </div>
            <div className="skeleton-pulse mt-3 h-2 w-full rounded-full" />
          </div>
          <div className="mt-4 space-y-3">
            <div className="skeleton-pulse h-12 w-full rounded-xl" />
            <div className="skeleton-pulse h-12 w-full rounded-xl" />
            <div className="skeleton-pulse h-12 w-full rounded-xl" />
          </div>
        </div>

        {/* Expenses list skeleton */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <div className="skeleton-pulse h-5 w-28 rounded-lg" />
          <div className="mt-3 flex gap-2">
            <div className="skeleton-pulse h-9 w-16 rounded-full" />
            <div className="skeleton-pulse h-9 w-24 rounded-full" />
            <div className="skeleton-pulse h-9 w-20 rounded-full" />
          </div>
          <div className="mt-4 space-y-3">
            <div className="skeleton-pulse h-14 w-full rounded-xl" />
            <div className="skeleton-pulse h-14 w-full rounded-xl" />
          </div>
        </div>
      </main>

      <BottomNav />
    </div>
  );
}
