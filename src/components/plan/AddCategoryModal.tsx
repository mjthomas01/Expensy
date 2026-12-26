"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import {
  CURRENCY_SYMBOLS,
  formatCents,
  parseAmountToCents,
  sumCents,
} from "@/lib/money";
import { generateCategorySlug } from "@/lib/plan";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { addCategorySchema } from "@/lib/validators";
import type { Category, CurrencyCode } from "@/types/database";

interface AddCategoryModalProps {
  isOpen: boolean;
  existingCategories: Category[];
  currencyCode: CurrencyCode;
  onClose: () => void;
  onSaved: () => void;
}

export function AddCategoryModal({
  isOpen,
  existingCategories,
  currencyCode,
  onClose,
  onSaved,
}: AddCategoryModalProps) {
  const [name, setName] = useState("");
  const [plannedAmount, setPlannedAmount] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setName("");
    setPlannedAmount("0");
    setError(null);
    setIsSubmitting(false);

    const frame = window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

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

  if (!isOpen) {
    return null;
  }

  const symbol = CURRENCY_SYMBOLS[currencyCode];
  const currentPlanTotal = sumCents(
    existingCategories.map((c) => Number(c.planned_amount_cents)),
  );
  const previewAmountCents = plannedAmount.trim()
    ? parseAmountToCents(plannedAmount.trim(), {
        allowNegative: false,
        allowZero: true,
      })
    : 0;
  const newPlanTotal =
    previewAmountCents !== null ? currentPlanTotal + previewAmountCents : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const parsed = addCategorySchema.safeParse({
      name,
      plannedAmount: plannedAmount.trim() === "" ? "0" : plannedAmount,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Check your category details.",
      );
      return;
    }

    const trimmedName = parsed.data.name;
    const duplicateExists = existingCategories.some(
      (cat) => cat.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicateExists) {
      setError(`A category named "${trimmedName}" already exists.`);
      return;
    }

    const plannedCents = parseAmountToCents(parsed.data.plannedAmount, {
      allowNegative: false,
      allowZero: true,
    });
    if (plannedCents === null) {
      setError("Enter 0 or a positive monthly planned amount.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setError("Your session expired. Please sign in again.");
        setIsSubmitting(false);
        return;
      }

      const maxSortOrder = existingCategories.reduce(
        (max, cat) => Math.max(max, cat.sort_order),
        140,
      );
      const slug = generateCategorySlug(
        trimmedName,
        existingCategories.map((cat) => cat.slug),
      );

      const { error: insertError } = await supabase.from("categories").insert({
        user_id: user.id,
        slug,
        name: trimmedName,
        planned_amount_cents: plannedCents,
        sort_order: maxSortOrder + 10,
        is_system_default: false,
        first_log_plan_prompt_pending: false,
      });

      if (insertError) {
        setError(
          mapSupabaseError(insertError, "Could not add this category.").message,
        );
        setIsSubmitting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Network error while adding category. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-category-title"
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
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2
              id="add-category-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              Add category
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Joins your plan, expense form, and filters immediately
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="new-category-name"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Category name
            </label>
            <input
              ref={nameInputRef}
              id="new-category-name"
              type="text"
              maxLength={50}
              autoComplete="off"
              placeholder="e.g. Gym, Coffee, Gifts"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-[16px] text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="new-category-plan"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Monthly planned amount ({symbol})
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[16px] font-semibold text-[var(--text-secondary)]">
                {symbol}
              </span>
              <input
                id="new-category-plan"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={plannedAmount}
                onChange={(event) => {
                  setPlannedAmount(event.target.value);
                  setError(null);
                }}
                className="tabular-nums h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-9 pr-3.5 text-[16px] font-semibold text-[var(--text-primary)] outline-none transition focus:border-[var(--accent-primary)]"
              />
            </div>

            {newPlanTotal !== null ? (
              <p className="tabular-nums mt-1.5 text-[13px] text-[var(--text-secondary)]">
                New plan total:{" "}
                <span className="font-semibold text-[var(--text-primary)]">
                  {formatCents(newPlanTotal, currencyCode)}
                </span>
              </p>
            ) : null}
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--semantic-danger)]"
            >
              {error}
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
                Adding…
              </>
            ) : (
              "Add category"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
