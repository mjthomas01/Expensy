import { BottomNav } from "@/components/layout/BottomNav";

export default function SettingsLoading() {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center gap-2 px-3">
          <div className="skeleton-pulse h-10 w-10 rounded-xl" />
          <div className="skeleton-pulse h-6 w-28 rounded-lg" />
        </div>
      </header>

      <main
        aria-busy="true"
        aria-label="Loading Settings"
        className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="skeleton-pulse h-24 w-full rounded-2xl" />
        <div className="skeleton-pulse h-28 w-full rounded-2xl" />
        <div className="skeleton-pulse h-28 w-full rounded-2xl" />
        <div className="skeleton-pulse h-36 w-full rounded-2xl" />
      </main>

      <BottomNav />
    </div>
  );
}
