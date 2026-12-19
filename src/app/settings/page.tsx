import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ChevronRight, LogOut, SlidersHorizontal } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { BottomNav } from "@/components/layout/BottomNav";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    redirect("/login");
  }

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center gap-2 px-3">
          <Link
            href="/"
            aria-label="Back to Home"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)]"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <h1 className="text-[20px] font-bold text-[var(--text-primary)]">
            Settings
          </h1>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4">
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <p className="text-[13px] font-medium text-[var(--text-secondary)]">
            Signed in as
          </p>
          <p className="mt-1 truncate text-[16px] font-semibold text-[var(--text-primary)]">
            {user.email}
          </p>
        </section>

        <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <Link
            href="/?editPlan=1"
            className="flex min-h-[56px] items-center justify-between px-4 py-3 transition hover:bg-[var(--bg-surface-subtle)]"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[var(--accent-primary)]">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Edit monthly plan
                </p>
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Update category targets or add a category
                </p>
              </div>
            </div>
            <ChevronRight
              className="h-5 w-5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
          </Link>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
            Upcoming preferences
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">
            Currency symbol (€ / £ / $), Light / Dark / System appearance
            toggle, and iOS Web Push reminder setup will be enabled in Phase 7.
          </p>
        </section>

        <form action={signOut}>
          <button
            type="submit"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-[15px] font-semibold text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)] active:scale-[0.99]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </form>
      </main>

      <BottomNav />
    </div>
  );
}
