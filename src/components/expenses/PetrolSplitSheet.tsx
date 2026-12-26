"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Fuel, Loader2, Plus, Trash2, X } from "lucide-react";
import { PersonDropdown } from "@/components/debts/PersonDropdown";
import { formatDisplayDate, isValidISODate } from "@/lib/dates";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
  sumCents,
} from "@/lib/money";
import type {
  PetrolExpenseOption,
  PetrolSplitView,
} from "@/lib/queries/home";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import {
  resolveOrCreatePerson,
  type PersonSelection,
} from "@/lib/supabase/people";
import type { CurrencyCode, Person } from "@/types/database";

interface PetrolSplitRowDraft {
  key: string;
  person: PersonSelection | null;
  amount: string;
}

function makeRow(): PetrolSplitRowDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    person: null,
    amount: "",
  };
}

interface PetrolSplitSheetProps {
  isOpen: boolean;
  petrolExpenseOptions: PetrolExpenseOption[];
  people: Person[];
  currencyCode: CurrencyCode;
  defaultDate: string;
  initialPetrolExpenseId?: string | null;
  editingPetrolSplit?: PetrolSplitView | null;
  onClose: () => void;
  onSaved: () => void;
}

export function PetrolSplitSheet({
  isOpen,
  petrolExpenseOptions,
  people,
  currencyCode,
  defaultDate,
  initialPetrolExpenseId = null,
  editingPetrolSplit = null,
  onClose,
  onSaved,
}: PetrolSplitSheetProps) {
  const isEditing = editingPetrolSplit !== null;
  const [petrolExpenseId, setPetrolExpenseId] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<PetrolSplitRowDraft[]>([makeRow()]);
  const [error, setError] = useState<{
    message: string;
    isLockWarning: boolean;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    if (editingPetrolSplit) {
      setPetrolExpenseId(editingPetrolSplit.petrolExpenseId);
      setDate(editingPetrolSplit.date);
      setNote(editingPetrolSplit.note ?? "");
      setRows(
        editingPetrolSplit.shares.length > 0
          ? editingPetrolSplit.shares.map((share) => ({
              key: share.debtItemId,
              person: { mode: "existing", personId: share.personId },
              amount: centsToInputString(share.amountCents, {
                trimWholeZeros: false,
              }),
            }))
          : [makeRow()],
      );
    } else {
      const preferredId =
        initialPetrolExpenseId &&
        petrolExpenseOptions.some((o) => o.expense.id === initialPetrolExpenseId)
          ? initialPetrolExpenseId
          : (petrolExpenseOptions[0]?.expense.id ?? "");
      setPetrolExpenseId(preferredId);
      setDate(defaultDate);
      setNote("");
      setRows([makeRow()]);
    }

    setError(null);
    setIsSubmitting(false);
    setIsDeleting(false);
    setConfirmDelete(false);
  }, [
    isOpen,
    editingPetrolSplit,
    initialPetrolExpenseId,
    petrolExpenseOptions,
    defaultDate,
  ]);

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
  const selectedOption =
    petrolExpenseOptions.find((o) => o.expense.id === petrolExpenseId) ?? null;

  // When editing a split on its SAME parent fill-up, add back this split's existing total to available capacity.
  const sameParentExistingTotal =
    editingPetrolSplit &&
    selectedOption &&
    editingPetrolSplit.petrolExpenseId === selectedOption.expense.id
      ? editingPetrolSplit.totalCents
      : 0;

  const availableCapacityCents = selectedOption
    ? selectedOption.availableToSplitCents + sameParentExistingTotal
    : 0;

  const draftAmountsCents: Array<number | null> = rows.map((row) => {
    const trimmed = row.amount.trim();
    if (!trimmed) return 0;
    return parseAmountToCents(trimmed, {
      allowNegative: false,
      allowZero: false,
    });
  });

  const hasInvalidDraft = draftAmountsCents.some((val) => val === null);
  const splitTotalCents = hasInvalidDraft
    ? null
    : sumCents(draftAmountsCents.map((val) => val ?? 0));
  const projectedShareCents =
    selectedOption && splitTotalCents !== null
      ? Math.max(0, availableCapacityCents - splitTotalCents)
      : null;

  const isRepaidLocked =
    isEditing && Boolean(editingPetrolSplit?.isRepaidLocked);
  const isOffsetLocked =
    isEditing && Boolean(editingPetrolSplit?.isOffsetLocked);
  const isLocked = isRepaidLocked || isOffsetLocked;
  const lockedHref = editingPetrolSplit?.lockedPersonId
    ? `/owed?tab=owed_to_you&person=${editingPetrolSplit.lockedPersonId}`
    : "/owed?tab=owed_to_you";
  const busy = isSubmitting || isDeleting;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isLocked) {
      return;
    }

    if (!selectedOption) {
      setError({
        message: "Log a Petrol expense first before adding a petrol split.",
        isLockWarning: false,
      });
      return;
    }

    if (!isValidISODate(date)) {
      setError({ message: "Choose a valid date.", isLockWarning: false });
      return;
    }

    if (rows.length === 0) {
      setError({
        message: "Add at least one person to split this petrol with.",
        isLockWarning: false,
      });
      return;
    }

    if (hasInvalidDraft || splitTotalCents === null) {
      setError({
        message: "Enter a valid positive amount for each person.",
        isLockWarning: false,
      });
      return;
    }

    const rowCents = draftAmountsCents.map((val) => val ?? 0);
    if (rowCents.some((c) => c <= 0)) {
      setError({
        message: "Each person's split amount must be greater than 0.",
        isLockWarning: false,
      });
      return;
    }

    if (rows.some((r) => !r.person)) {
      setError({
        message: "Select a person for every split row.",
        isLockWarning: false,
      });
      return;
    }

    if (splitTotalCents > availableCapacityCents) {
      setError({
        message: `Split total (${formatCents(splitTotalCents, currencyCode)}) exceeds the remaining splittable amount (${formatCents(availableCapacityCents, currencyCode)}) on this fill-up.`,
        isLockWarning: false,
      });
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
        setError({
          message: "Your session expired. Please sign in again.",
          isLockWarning: false,
        });
        setIsSubmitting(false);
        return;
      }

      const localKnownPeople = [...people];
      const resolvedSplits: Array<{ person_id: string; amount_cents: number }> =
        [];
      const seenIds = new Set<string>();

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        const resolved = await resolveOrCreatePerson(
          supabase,
          user.id,
          row.person!,
          localKnownPeople,
        );
        if (!resolved.person) {
          setError({
            message: resolved.error ?? "Check each person's name.",
            isLockWarning: false,
          });
          setIsSubmitting(false);
          return;
        }
        if (!localKnownPeople.some((p) => p.id === resolved.person!.id)) {
          localKnownPeople.push(resolved.person);
        }
        if (seenIds.has(resolved.person.id)) {
          setError({
            message: `${resolved.person.name} is listed more than once.`,
            isLockWarning: false,
          });
          setIsSubmitting(false);
          return;
        }
        seenIds.add(resolved.person.id);
        resolvedSplits.push({
          person_id: resolved.person.id,
          amount_cents: rowCents[i]!,
        });
      }

      const { error: rpcError } = await supabase.rpc(
        "rpc_upsert_petrol_split",
        {
          p_petrol_expense_id: selectedOption.expense.id,
          p_date: date,
          p_splits: resolvedSplits,
          p_petrol_split_id: editingPetrolSplit ? editingPetrolSplit.id : null,
          p_note: note.trim() === "" ? null : note.trim(),
        },
      );

      if (rpcError) {
        const mapped = mapSupabaseError(
          rpcError,
          "Could not save this petrol split.",
        );
        setError({
          message: mapped.message,
          isLockWarning:
            mapped.code === "REPAID_SHARE_LOCKED" ||
            mapped.code === "OFFSET_DEBT_LOCKED",
        });
        setIsSubmitting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError({
        message: "Network error while saving petrol split. Please try again.",
        isLockWarning: false,
      });
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingPetrolSplit) {
      return;
    }
    setIsDeleting(true);
    setError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: rpcError } = await supabase.rpc(
        "rpc_delete_petrol_split",
        {
          p_petrol_split_id: editingPetrolSplit.id,
        },
      );

      if (rpcError) {
        const mapped = mapSupabaseError(
          rpcError,
          "Could not delete this petrol split.",
        );
        setError({
          message: mapped.message,
          isLockWarning:
            mapped.code === "REPAID_SHARE_LOCKED" ||
            mapped.code === "OFFSET_DEBT_LOCKED",
        });
        setIsDeleting(false);
        setConfirmDelete(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError({
        message: "Network error while deleting petrol split. Please try again.",
        isLockWarning: false,
      });
      setIsDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="petrol-split-title"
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
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[var(--accent-text)]">
              <Fuel className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2
              id="petrol-split-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              {isEditing ? "Edit petrol split" : "Log petrol split"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
              Deducts from the selected Petrol fill-up&apos;s share (and its
              month).{" "}
              <span className="font-semibold text-[var(--text-primary)]">
                Never charges AIB or Revolut again.
              </span>
            </div>

            {isLocked ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--semantic-warning)]/30 bg-[var(--semantic-warning-bg)] p-3 text-[13px] text-[var(--semantic-warning)]"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold">
                      {isRepaidLocked
                        ? "One or more shares in this petrol split have been repaid."
                        : "A share in this petrol split was cleared by a 'Someone paid for me' entry."}
                    </p>
                    <p className="mt-1 opacity-90">
                      {isRepaidLocked
                        ? "Mark them unpaid before editing. Deleting this petrol split reverses the repayment and restores your Petrol share."
                        : "Edit or delete the linked 'Someone paid for me' entry first."}
                    </p>
                    {isRepaidLocked ? (
                      <Link
                        href={lockedHref}
                        onClick={onClose}
                        className="mt-2 inline-flex min-h-[36px] items-center rounded-lg bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] shadow-sm"
                      >
                        Go to Owed to mark unpaid
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {petrolExpenseOptions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-center text-[14px] text-[var(--text-secondary)]">
                No Petrol expenses logged yet. Log the full Petrol fill-up
                first, then come back to split it.
              </div>
            ) : (
              <>
                {/* Choose specific Petrol expense */}
                <div>
                  <label
                    htmlFor="petrol-parent-select"
                    className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
                  >
                    Petrol fill-up to deduct from
                  </label>
                  <select
                    id="petrol-parent-select"
                    disabled={isLocked}
                    value={petrolExpenseId}
                    onChange={(event) => {
                      setPetrolExpenseId(event.target.value);
                      setError(null);
                    }}
                    className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)] disabled:opacity-60"
                  >
                    {petrolExpenseOptions.map((opt) => {
                      const labelNote = opt.expense.note
                        ? ` · ${opt.expense.note}`
                        : "";
                      return (
                        <option key={opt.expense.id} value={opt.expense.id}>
                          {formatDisplayDate(opt.expense.date, {
                            includeYear: true,
                          })}{" "}
                          · Paid{" "}
                          {formatCents(
                            opt.expense.total_amount_cents,
                            currencyCode,
                          )}{" "}
                          (Share{" "}
                          {formatCents(
                            opt.expense.user_share_cents,
                            currencyCode,
                          )}
                          ){labelNote}
                        </option>
                      );
                    })}
                  </select>

                  {selectedOption ? (
                    <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-canvas)] p-2.5 text-[12px]">
                      <div>
                        <p className="text-[var(--text-muted)]">
                          Max splittable now
                        </p>
                        <p className="tabular-nums text-[15px] font-bold text-[var(--text-primary)]">
                          {formatCents(availableCapacityCents, currencyCode)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[var(--text-muted)]">
                          Your share after split
                        </p>
                        <p className="tabular-nums text-[15px] font-bold text-[var(--semantic-positive)]">
                          {projectedShareCents !== null
                            ? formatCents(projectedShareCents, currencyCode)
                            : "—"}
                        </p>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Split rows */}
                <div className="space-y-2.5">
                  <p className="text-[14px] font-medium text-[var(--text-secondary)]">
                    Who owes what
                  </p>
                  {rows.map((row) => {
                    const siblingExcludedIds = rows
                      .filter((other) => other.key !== row.key)
                      .map((other) =>
                        other.person?.mode === "existing"
                          ? other.person.personId
                          : null,
                      )
                      .filter((id): id is string => id !== null);

                    return (
                      <div
                        key={row.key}
                        className="flex items-start gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <PersonDropdown
                            id={`petrol-person-${row.key}`}
                            people={people}
                            value={row.person}
                            onChange={(next) => {
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, person: next } : r,
                                ),
                              );
                              setError(null);
                            }}
                            excludedPersonIds={siblingExcludedIds}
                            disabled={isLocked}
                            placeholder="Who owes?"
                          />
                        </div>

                        <div className="relative w-[104px] shrink-0">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-[var(--text-secondary)]">
                            {symbol}
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={isLocked}
                            aria-label="Petrol split amount"
                            placeholder="0.00"
                            value={row.amount}
                            onChange={(event) => {
                              const nextAmt = event.target.value;
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? { ...r, amount: nextAmt }
                                    : r,
                                ),
                              );
                              setError(null);
                            }}
                            className="tabular-nums h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-7 pr-2 text-right text-[16px] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)] disabled:opacity-60"
                          />
                        </div>

                        {rows.length > 1 ? (
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              setRows((prev) =>
                                prev.filter((r) => r.key !== row.key),
                              )
                            }
                            aria-label="Remove person"
                            className="flex h-[46px] w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)] disabled:opacity-50"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setRows((prev) => [...prev, makeRow()])}
                    className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/60 px-3 text-[13px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add another person
                  </button>
                </div>

                {/* Split date & optional note */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="petrol-split-date"
                      className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
                    >
                      Split date
                    </label>
                    <input
                      id="petrol-split-date"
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
                  <div>
                    <label
                      htmlFor="petrol-split-note"
                      className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
                    >
                      Note{" "}
                      <span className="text-[var(--text-muted)]">(optional)</span>
                    </label>
                    <input
                      id="petrol-split-note"
                      type="text"
                      maxLength={180}
                      disabled={isLocked}
                      placeholder="e.g. Drive to Galway"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      className="h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 text-[16px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)] disabled:opacity-60"
                    />
                  </div>
                </div>
              </>
            )}

            {error ? (
              <div
                role="alert"
                className={`rounded-xl p-3 text-[13px] font-medium ${
                  error.isLockWarning
                    ? "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]"
                    : "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
                }`}
              >
                <p>{error.message}</p>
                {error.isLockWarning ? (
                  <Link
                    href={lockedHref}
                    onClick={onClose}
                    className="mt-2 inline-flex min-h-[36px] items-center rounded-lg bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] shadow-sm"
                  >
                    Go to Owed to mark unpaid
                  </Link>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="space-y-2.5 border-t border-[var(--border-subtle)] px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3 sm:pb-4">
            <button
              type="submit"
              disabled={busy || isLocked || petrolExpenseOptions.length === 0}
              className="font-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : isEditing ? (
                "Save petrol split"
              ) : splitTotalCents !== null && splitTotalCents > 0 ? (
                `Save petrol split (${formatCents(splitTotalCents, currencyCode)})`
              ) : (
                "Save petrol split"
              )}
            </button>

            {isEditing ? (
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
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-transparent px-4 text-[14px] font-semibold text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete petrol split
                </button>
              )
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
