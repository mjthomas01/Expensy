"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import type { DebtItemView } from "@/lib/debts";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  parseAmountToCents,
} from "@/lib/money";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import {
  resolveOrCreatePerson,
  type PersonSelection,
} from "@/lib/supabase/people";
import { manualDebtSchema } from "@/lib/validators";
import { PersonDropdown } from "@/components/debts/PersonDropdown";
import type { CurrencyCode, DebtDirection, Person } from "@/types/database";

interface ManualDebtModalProps {
  isOpen: boolean;
  defaultDirection: DebtDirection;
  defaultDate: string;
  people: Person[];
  currencyCode: CurrencyCode;
  editingDebt?: DebtItemView | null;
  onClose: () => void;
  onSaved: () => void;
}

export function ManualDebtModal({
  isOpen,
  defaultDirection,
  defaultDate,
  people,
  currencyCode,
  editingDebt = null,
  onClose,
  onSaved,
}: ManualDebtModalProps) {
  const isEditing = editingDebt !== null;
  const [direction, setDirection] = useState<DebtDirection>(defaultDirection);
  const [person, setPerson] = useState<PersonSelection | null>(null);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [personError, setPersonError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (editingDebt) {
      setDirection(editingDebt.item.direction);
      setPerson({ mode: "existing", personId: editingDebt.item.person_id });
      setDescription(editingDebt.item.description);
      setAmount(
        centsToInputString(editingDebt.item.original_amount_cents, {
          trimWholeZeros: false,
        }),
      );
      setDate(editingDebt.item.date);
    } else {
      setDirection(defaultDirection);
      setPerson(null);
      setDescription("");
      setAmount("");
      setDate(defaultDate);
    }
    setPersonError(null);
    setError(null);
    setIsSubmitting(false);
    setIsDeleting(false);
    setConfirmDelete(false);
  }, [isOpen, editingDebt, defaultDirection, defaultDate]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, isDeleting, onClose]);

  if (!isOpen) {
    return null;
  }

  const symbol = CURRENCY_SYMBOLS[currencyCode];
  const isRepaidLocked = isEditing && Boolean(editingDebt?.isRepaidLocked);
  const isOffsetLocked = isEditing && Boolean(editingDebt?.isOffsetLocked);
  const isLocked = isRepaidLocked || isOffsetLocked;
  const busy = isSubmitting || isDeleting;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isLocked) {
      return;
    }

    setPersonError(null);
    setError(null);

    if (!person) {
      setPersonError("Select or add a person.");
      return;
    }

    const parsed = manualDebtSchema.safeParse({
      direction,
      description,
      date,
      amount,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Check your entry details.",
      );
      return;
    }

    const amountCents = parseAmountToCents(parsed.data.amount, {
      allowNegative: false,
      allowZero: false,
    });
    if (amountCents === null) {
      setError("Enter a valid positive amount.");
      return;
    }

    setIsSubmitting(true);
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

      const resolved = await resolveOrCreatePerson(
        supabase,
        user.id,
        person,
        people,
      );
      if (!resolved.person) {
        setPersonError(resolved.error ?? "Select a valid person.");
        setIsSubmitting(false);
        return;
      }

      const { error: rpcError } = await supabase.rpc(
        "rpc_upsert_manual_debt",
        {
          p_person_id: resolved.person.id,
          p_direction: parsed.data.direction,
          p_description: parsed.data.description,
          p_date: parsed.data.date,
          p_amount_cents: amountCents,
          p_debt_item_id: editingDebt ? editingDebt.item.id : null,
        },
      );

      if (rpcError) {
        setError(
          mapSupabaseError(rpcError, "Could not save manual entry.").message,
        );
        setIsSubmitting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Network error while saving entry. Please try again.");
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingDebt) {
      return;
    }
    setIsDeleting(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: rpcError } = await supabase.rpc(
        "rpc_delete_manual_debt",
        {
          p_debt_item_id: editingDebt.item.id,
        },
      );
      if (rpcError) {
        setError(
          mapSupabaseError(rpcError, "Could not delete manual entry.").message,
        );
        setIsDeleting(false);
        setConfirmDelete(false);
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError("Network error while deleting entry. Please try again.");
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-debt-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div className="animate-sheet-up flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl sm:rounded-3xl">
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--text-muted)]/35" />
        </div>
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <h2
            id="manual-debt-title"
            className="text-[18px] font-bold text-[var(--text-primary)]"
          >
            {isEditing ? "Edit manual entry" : "Add manual entry"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-subtle)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[13px] text-[var(--text-secondary)]">
              Adds a pending balance with{" "}
              <span className="font-semibold text-[var(--text-primary)]">
                no change to AIB or Revolut
              </span>{" "}
              until repaid.
            </p>

            {isLocked ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[var(--semantic-warning-bg)] p-3 text-[13px] font-medium text-[var(--semantic-warning)]"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {isRepaidLocked
                    ? "Undo the recorded repayment(s) on this entry before editing."
                    : "This entry was cleared by a 'Someone paid for me' expense. Delete or edit that expense first."}
                </span>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--bg-surface-subtle)] p-1">
              {(
                [
                  { value: "owed_to_you", label: "Owed to you" },
                  { value: "you_owe", label: "You owe" },
                ] as const
              ).map((tab) => {
                const isActive = direction === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    disabled={isLocked}
                    onClick={() => setDirection(tab.value)}
                    className={`min-h-[40px] rounded-lg px-2 text-[13px] font-semibold transition ${
                      isActive
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <PersonDropdown
              id="manual-debt-person"
              label="Person"
              people={people}
              value={person}
              onChange={(next) => {
                setPerson(next);
                setPersonError(null);
              }}
              disabled={isLocked}
              error={personError}
              placeholder="Select a person"
            />

            <div>
              <label
                htmlFor="manual-debt-amount"
                className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
              >
                Amount
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] font-bold text-[var(--text-secondary)]">
                  {symbol}
                </span>
                <input
                  id="manual-debt-amount"
                  type="text"
                  inputMode="decimal"
                  disabled={isLocked}
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setError(null);
                  }}
                  className="tabular-nums h-[52px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] pl-10 pr-4 text-[22px] font-bold text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)] disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="manual-debt-desc"
                className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
              >
                What for?
              </label>
              <input
                id="manual-debt-desc"
                type="text"
                maxLength={180}
                disabled={isLocked}
                placeholder="e.g. Pending from before tracker"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  setError(null);
                }}
                className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)] disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="manual-debt-date"
                className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
              >
                Date
              </label>
              <input
                id="manual-debt-date"
                type="date"
                disabled={isLocked}
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setError(null);
                }}
                className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)] disabled:opacity-60"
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
          </div>

          <div className="space-y-2.5 border-t border-[var(--border-subtle)] px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 sm:pb-4">
            <button
              type="submit"
              disabled={busy || isLocked}
              className="font-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : isEditing ? (
                "Save changes"
              ) : (
                "Add manual entry"
              )}
            </button>

            {isEditing && !isOffsetLocked ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(false)}
                    className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[14px] font-semibold text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDelete}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--semantic-danger)] px-3 text-[14px] font-semibold text-white disabled:opacity-60"
                  >
                    {isDeleting ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    Confirm delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 text-[14px] font-semibold text-[var(--semantic-danger)] hover:bg-[var(--semantic-danger-bg)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete entry
                </button>
              )
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
