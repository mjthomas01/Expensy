"use client";

import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { formatCents } from "@/lib/money";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import type { CurrencyCode } from "@/types/database";

export interface FirstLogPlanPromptData {
  categoryId: string;
  categoryName: string;
  amountCents: number;
  newPlanTotalIfAdoptedCents: number;
}

interface FirstLogPlanPromptProps {
  prompt: FirstLogPlanPromptData | null;
  currencyCode: CurrencyCode;
  onResolved: () => void;
}

export function FirstLogPlanPrompt({
  prompt,
  currencyCode,
  onResolved,
}: FirstLogPlanPromptProps) {
  const [activeAction, setActiveAction] = useState<"adopt" | "keep" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  if (!prompt) {
    return null;
  }

  const formattedAmount = formatCents(prompt.amountCents, currencyCode);
  const formattedNewTotal = formatCents(
    prompt.newPlanTotalIfAdoptedCents,
    currencyCode,
  );
  const formattedZero = formatCents(0, currencyCode);

  const handleChoice = async (adopt: boolean) => {
    setActiveAction(adopt ? "adopt" : "keep");
    setError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const payload = adopt
        ? {
            planned_amount_cents: prompt.amountCents,
            first_log_plan_prompt_pending: false,
          }
        : {
            first_log_plan_prompt_pending: false,
          };

      const { error: updateError } = await supabase
        .from("categories")
        .update(payload)
        .eq("id", prompt.categoryId);

      if (updateError) {
        setError(
          mapSupabaseError(updateError, "Could not save your choice.").message,
        );
        setActiveAction(null);
        return;
      }

      setActiveAction(null);
      onResolved();
    } catch {
      setError("Network error while saving your choice. Please try again.");
      setActiveAction(null);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-log-prompt-title"
    >
      <div className="animate-sheet-up w-full max-w-[480px] rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pb-[calc(24px+env(safe-area-inset-bottom))] pt-2.5 shadow-2xl sm:rounded-3xl sm:pb-6 sm:pt-5">
        <div className="mb-2 flex justify-center sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--text-muted)]/35" />
        </div>
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-secondary-bg)] text-[var(--accent-secondary)]">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>

        <h2
          id="first-log-prompt-title"
          className="text-[19px] font-bold leading-snug text-[var(--text-primary)]"
        >
          Set a monthly plan for {prompt.categoryName}?
        </h2>

        <p className="mt-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
          You just logged{" "}
          <span className="tabular-nums font-semibold text-[var(--text-primary)]">
            {formattedAmount}
          </span>{" "}
          for <span className="font-medium text-[var(--text-primary)]">{prompt.categoryName}</span>{" "}
          for the first time. Would you like to use this amount as its monthly
          plan? Either choice permanently dismisses this prompt.
        </p>

        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--semantic-danger)]"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            disabled={activeAction !== null}
            onClick={() => handleChoice(true)}
            className="flex min-h-[52px] w-full flex-col items-center justify-center rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-60"
          >
            {activeAction === "adopt" ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <>
                <span className="tabular-nums text-[15px] font-semibold">
                  Use {formattedAmount} as monthly plan
                </span>
                <span className="tabular-nums text-[12px] opacity-90">
                  New plan total: {formattedNewTotal}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={activeAction !== null}
            onClick={() => handleChoice(false)}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-[15px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.99] disabled:opacity-60"
          >
            {activeAction === "keep" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <span className="tabular-nums">Keep it at {formattedZero}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
