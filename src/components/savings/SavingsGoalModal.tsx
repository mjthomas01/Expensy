"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  parseAmountToCents,
} from "@/lib/money";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { savingsGoalSchema } from "@/lib/validators";
import type { CurrencyCode, SavingsGoal } from "@/types/database";

interface SavingsGoalModalProps {
  isOpen: boolean;
  goal: SavingsGoal | null;
  currencyCode: CurrencyCode;
  onClose: () => void;
  onSaved: () => void;
}

export function SavingsGoalModal({
  isOpen,
  goal,
  currencyCode,
  onClose,
  onSaved,
}: SavingsGoalModalProps) {
  const [name, setName] = useState("");
  const [rawTarget, setRawTarget] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (goal) {
      setName(goal.name);
      setRawTarget(
        goal.target_amount_cents > 0
          ? centsToInputString(goal.target_amount_cents, {
              trimWholeZeros: false,
            })
          : "",
      );
    } else {
      setName("");
      setRawTarget("");
    }
    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(false);

    const frame = window.requestAnimationFrame(() => {
      nameRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, goal]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const symbol = CURRENCY_SYMBOLS[currencyCode];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = savingsGoalSchema.safeParse({
      name,
      targetAmount: rawTarget,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    const targetCents = parseAmountToCents(parsed.data.targetAmount, {
      allowNegative: false,
      allowZero: false,
    });
    if (targetCents === null) {
      setFormError("Enter a valid target amount.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setFormError("Your session expired. Please sign in again.");
        setIsSubmitting(false);
        return;
      }

      if (goal) {
        const { error: updateError } = await supabase
          .from("savings_goals")
          .update({
            name: parsed.data.name,
            target_amount_cents: targetCents,
            updated_at: new Date().toISOString(),
          })
          .eq("id", goal.id)
          .eq("user_id", user.id);

        if (updateError) {
          setFormError(
            mapSupabaseError(updateError, "Could not update savings goal.")
              .message,
          );
          setIsSubmitting(false);
          return;
        }
      } else {
        const { error: insertError } = await supabase
          .from("savings_goals")
          .insert({
            user_id: user.id,
            name: parsed.data.name,
            target_amount_cents: targetCents,
          });

        if (insertError) {
          setFormError(
            mapSupabaseError(insertError, "Could not save savings goal.")
              .message,
          );
          setIsSubmitting(false);
          return;
        }
      }

      onSaved();
      onClose();
    } catch {
      setFormError(
        "Network error while saving savings goal. Please try again.",
      );
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="savings-goal-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="animate-sheet-up w-full max-w-[480px] rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pb-[calc(20px+env(safe-area-inset-bottom))] pt-2.5 shadow-2xl sm:rounded-3xl sm:pb-5 sm:pt-4">
        <div className="mb-2 flex justify-center sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--text-muted)]/35" />
        </div>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2
            id="savings-goal-modal-title"
            className="text-[18px] font-bold text-[var(--text-primary)]"
          >
            {goal ? "Edit savings goal" : "Set savings goal"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="savings-goal-name-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Goal name
            </label>
            <input
              ref={nameRef}
              id="savings-goal-name-input"
              type="text"
              maxLength={60}
              placeholder="e.g. Emergency fund"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setFieldErrors((prev) => ({ ...prev, name: "" }));
              }}
              className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)]"
            />
            {fieldErrors.name ? (
              <p className="mt-1 text-[13px] font-medium text-[var(--semantic-danger)]">
                {fieldErrors.name}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="savings-goal-target-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Target amount ({symbol})
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[22px] font-bold text-[var(--text-secondary)]">
                {symbol}
              </span>
              <input
                id="savings-goal-target-input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={rawTarget}
                onChange={(event) => {
                  setRawTarget(event.target.value);
                  setFieldErrors((prev) => ({ ...prev, targetAmount: "" }));
                }}
                className="tabular-nums h-[56px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] pl-10 pr-4 text-[26px] font-bold text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)]"
              />
            </div>
            {fieldErrors.targetAmount ? (
              <p className="mt-1 text-[13px] font-medium text-[var(--semantic-danger)]">
                {fieldErrors.targetAmount}
              </p>
            ) : null}
          </div>

          {formError ? (
            <p
              role="alert"
              className="rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--semantic-danger)]"
            >
              {formError}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting}
            className="font-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : goal ? (
              "Save goal"
            ) : (
              "Create goal"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
