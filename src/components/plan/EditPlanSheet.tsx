"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { SheetHandle } from "@/components/ui/SheetHandle";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
  sumCents,
} from "@/lib/money";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import type { Category, CurrencyCode } from "@/types/database";

interface EditPlanSheetProps {
  isOpen: boolean;
  categories: Category[];
  currencyCode: CurrencyCode;
  onClose: () => void;
  onSaved: () => void;
  onOpenAddCategory: () => void;
}

export function EditPlanSheet({
  isOpen,
  categories,
  currencyCode,
  onClose,
  onSaved,
  onOpenAddCategory,
}: EditPlanSheetProps) {
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const initial: Record<string, string> = {};
    for (const cat of categories) {
      initial[cat.id] = centsToInputString(cat.planned_amount_cents, {
        trimWholeZeros: true,
      });
    }
    setDraftValues(initial);
    setError(null);
    setIsSubmitting(false);
  }, [isOpen, categories]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const { liveTotalCents, invalidCategoryIds } = useMemo(() => {
    const validAmounts: number[] = [];
    const invalidIds = new Set<string>();

    for (const cat of categories) {
      const raw = (draftValues[cat.id] ?? "").trim();
      if (raw === "") {
        validAmounts.push(0);
        continue;
      }
      const parsed = parseAmountToCents(raw, {
        allowNegative: false,
        allowZero: true,
      });
      if (parsed === null) {
        invalidIds.add(cat.id);
      } else {
        validAmounts.push(parsed);
      }
    }

    return {
      liveTotalCents: sumCents(validAmounts),
      invalidCategoryIds: invalidIds,
    };
  }, [categories, draftValues]);

  if (!isOpen) {
    return null;
  }

  const symbol = CURRENCY_SYMBOLS[currencyCode];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (invalidCategoryIds.size > 0) {
      setError("Fix the highlighted category amounts (0 or positive, up to 2 decimals).");
      return;
    }

    const updates: Array<{ id: string; planned_amount_cents: number }> = [];
    for (const cat of categories) {
      const raw = (draftValues[cat.id] ?? "").trim();
      const nextCents =
        raw === ""
          ? 0
          : parseAmountToCents(raw, { allowNegative: false, allowZero: true });
      if (nextCents === null) {
        setError(`Enter a valid amount for ${cat.name}.`);
        return;
      }
      if (nextCents !== Number(cat.planned_amount_cents)) {
        updates.push({ id: cat.id, planned_amount_cents: nextCents });
      }
    }

    if (updates.length === 0) {
      onClose();
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const results = await Promise.all(
        updates.map((u) =>
          supabase
            .from("categories")
            .update({ planned_amount_cents: u.planned_amount_cents })
            .eq("id", u.id),
        ),
      );

      const firstError = results.find((res) => res.error)?.error;
      if (firstError) {
        setError(
          mapSupabaseError(firstError, "Could not update monthly plan.").message,
        );
        setIsSubmitting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Network error while saving plan changes. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-plan-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div className="animate-sheet-up flex max-h-[90dvh] w-full max-w-[480px] flex-col rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl sm:rounded-3xl">
        <SheetHandle />
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 pb-3 pt-2">
          <div>
            <h2
              id="edit-plan-title"
              className="font-display text-[19px] font-bold text-[var(--text-primary)]"
            >
              Edit monthly plan
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Changes recalculate your plan total immediately
            </p>
          </div>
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

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-4 py-3">
            <div className="mb-3 flex items-center justify-between rounded-2xl bg-[var(--bg-surface-subtle)] px-4 py-3">
              <span className="text-[14px] font-semibold text-[var(--text-secondary)]">
                Plan total
              </span>
              <span className="font-display tabular-nums text-[24px] font-extrabold text-[var(--text-primary)]">
                {formatCents(liveTotalCents, currencyCode)}
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {categories.map((cat) => {
                const isInvalid = invalidCategoryIds.has(cat.id);
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <label
                      htmlFor={`plan-${cat.id}`}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-[15px] font-medium text-[var(--text-primary)]"
                    >
                      <CategoryIcon slug={cat.slug} name={cat.name} size="sm" />
                      <span className="truncate">{cat.name}</span>
                    </label>
                    <div className="relative w-[132px] shrink-0">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-[var(--text-secondary)]">
                        {symbol}
                      </span>
                      <input
                        id={`plan-${cat.id}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={draftValues[cat.id] ?? ""}
                        onChange={(event) => {
                          setDraftValues((prev) => ({
                            ...prev,
                            [cat.id]: event.target.value,
                          }));
                          setError(null);
                        }}
                        placeholder="0"
                        className={`tabular-nums h-[44px] w-full rounded-xl border bg-[var(--bg-surface-subtle)] pl-7 pr-3 text-right text-[16px] font-semibold text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-secondary)] ${
                          isInvalid
                            ? "border-[var(--semantic-danger)]"
                            : "border-transparent"
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAddCategory();
              }}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/60 px-4 text-[14px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add category
            </button>

            {error ? (
              <p
                role="alert"
                className="mt-3 rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--semantic-danger)]"
              >
                {error}
              </p>
            ) : null}
          </div>

          <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 sm:pb-4">
            <button
              type="submit"
              disabled={isSubmitting}
              className="font-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving plan…
                </>
              ) : (
                `Save plan (${formatCents(liveTotalCents, currencyCode)})`
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
