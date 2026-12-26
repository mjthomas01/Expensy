"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { SheetHandle } from "@/components/ui/SheetHandle";
import { RESET_CONFIRMATION_TOKEN } from "@/lib/account-reset";

interface ResetDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResetComplete: () => void;
}

export function ResetDataModal({
  isOpen,
  onClose,
  onResetComplete,
}: ResetDataModalProps) {
  const [confirmText, setConfirmText] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setConfirmText("");
    setIsResetting(false);
    setError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isResetting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isResetting, onClose]);

  if (!isOpen) {
    return null;
  }

  const isConfirmed = confirmText === RESET_CONFIRMATION_TOKEN;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isConfirmed || isResetting) {
      return;
    }

    setIsResetting(true);
    setError(null);

    try {
      const response = await fetch("/api/account/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: confirmText }),
      });

      const body = (await response.json()) as {
        ok?: boolean;
        error?: string;
      };

      if (!response.ok || !body.ok) {
        throw new Error(
          body.error ?? "Could not reset your data. Please try again.",
        );
      }

      onResetComplete();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while resetting data. Please try again.",
      );
      setIsResetting(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-data-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isResetting) {
          onClose();
        }
      }}
    >
      <div className="animate-sheet-up max-h-[92dvh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pb-[calc(20px+env(safe-area-inset-bottom))] pt-2.5 shadow-2xl sm:rounded-3xl sm:pb-5 sm:pt-4">
        <SheetHandle />

        <div className="flex items-start justify-between gap-3 pt-1">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="reset-data-title"
                className="font-display text-[19px] font-bold text-[var(--text-primary)]"
              >
                Reset all data?
              </h2>
              <p className="text-[12px] font-medium text-[var(--semantic-danger)]">
                This action cannot be undone
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isResetting}
            aria-label="Close"
            className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-[var(--semantic-danger)]/25 bg-[var(--semantic-danger-bg)] p-3.5 text-[13px] leading-relaxed text-[var(--text-primary)]">
          <p className="font-semibold text-[var(--semantic-danger)]">
            Permanently erases:
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[var(--text-secondary)]">
            <li>All expenses, splits, and petrol splits</li>
            <li>All Owed to you &amp; You owe debts, repayments, and people</li>
            <li>All salary entries, transfers, and reminder history</li>
            <li>All hidden savings entries and savings goals</li>
            <li>AIB &amp; Revolut balances and ledger history</li>
            <li>All custom categories (14 defaults &amp; €830 plan are restored)</li>
          </ul>
          <p className="mt-2.5 text-[12px] text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">
              Preserved:
            </span>{" "}
            Your login, currency &amp; theme settings, and iOS push setup.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="reset-confirm-input"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]"
            >
              Type{" "}
              <span className="font-mono font-bold text-[var(--text-primary)]">
                {RESET_CONFIRMATION_TOKEN}
              </span>{" "}
              to confirm
            </label>
            <input
              id="reset-confirm-input"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              disabled={isResetting}
              value={confirmText}
              onChange={(event) => {
                setConfirmText(event.target.value);
                setError(null);
              }}
              placeholder="RESET"
              className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 text-[16px] font-semibold tracking-wider text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:border-[var(--semantic-danger)] disabled:opacity-60"
            />
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--semantic-danger)]"
            >
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={!isConfirmed || isResetting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--semantic-danger)] px-4 text-[15px] font-bold text-white transition hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isResetting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Erasing data…
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Yes, erase all my data
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={isResetting}
              className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] px-4 text-[14px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
