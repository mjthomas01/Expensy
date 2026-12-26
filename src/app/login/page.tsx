import { Wallet } from "lucide-react";
import { LoginForm } from "./LoginForm";

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "This private tracker is restricted to the account owner.",
  missing_code: "Sign-in link was missing a verification code.",
  auth_failed: "Could not complete sign-in. Please try again.",
  bootstrap_failed: "Account initialization failed. Please try signing in again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const initialError = params.error ? (ERROR_MESSAGES[params.error] ?? null) : null;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 pb-[calc(24px+env(safe-area-inset-bottom))] pt-[calc(24px+env(safe-area-inset-top))]">
      <div className="w-full max-w-[400px] rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-ink)] shadow-sm">
            <Wallet className="h-6 w-6" strokeWidth={2.2} />
          </div>
          <h1 className="font-display text-[24px] font-extrabold text-[var(--text-primary)]">
            Expensy
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Private personal expense tracker
          </p>
        </div>

        <LoginForm initialError={initialError} />
      </div>
    </main>
  );
}
