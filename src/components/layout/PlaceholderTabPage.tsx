import Link from "next/link";
import { Settings } from "lucide-react";
import type { ReactNode } from "react";
import { BottomNav } from "@/components/layout/BottomNav";

interface PlaceholderTabPageProps {
  title: string;
  phaseLabel: string;
  description: string;
  icon: ReactNode;
}

export function PlaceholderTabPage({
  title,
  phaseLabel,
  description,
  icon,
}: PlaceholderTabPageProps) {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center justify-between px-4">
          <h1 className="text-[20px] font-bold text-[var(--text-primary)]">
            {title}
          </h1>
          <Link
            href="/settings"
            aria-label="Settings"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[480px] px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-6">
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-subtle)] text-[var(--accent-primary)]">
            {icon}
          </div>
          <span className="inline-flex rounded-full bg-[var(--bg-surface-subtle)] px-3 py-1 text-[12px] font-semibold text-[var(--text-secondary)]">
            {phaseLabel}
          </span>
          <h2 className="mt-3 text-[17px] font-semibold text-[var(--text-primary)]">
            Coming in {phaseLabel}
          </h2>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--accent-primary)] px-5 text-[15px] font-semibold text-white transition hover:bg-[var(--accent-primary-hover)]"
          >
            Back to Home
          </Link>
        </section>
      </main>

      <BottomNav />
    </div>
  );
}
