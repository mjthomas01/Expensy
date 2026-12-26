import { BottomNav } from "@/components/layout/BottomNav";

export default function ChatLoading() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center justify-between px-4">
          <div className="skeleton-pulse h-6 w-28 rounded-lg" />
          <div className="skeleton-pulse h-10 w-10 rounded-xl" />
        </div>
      </header>

      <main
        aria-busy="true"
        aria-label="Loading Chat"
        className="mx-auto flex w-full max-w-[480px] flex-1 flex-col gap-4 px-4 pb-[calc(146px+env(safe-area-inset-bottom))] pt-4"
      >
        <div className="skeleton-pulse h-36 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-2.5">
          <div className="skeleton-pulse h-16 rounded-2xl" />
          <div className="skeleton-pulse h-16 rounded-2xl" />
        </div>
        <div className="space-y-2">
          <div className="skeleton-pulse h-12 w-full rounded-xl" />
          <div className="skeleton-pulse h-12 w-full rounded-xl" />
          <div className="skeleton-pulse h-12 w-full rounded-xl" />
        </div>
      </main>

      <BottomNav />
    </div>
  );
}
