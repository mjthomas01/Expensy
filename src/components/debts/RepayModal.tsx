"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import { getRepaymentAccountPromptLabel } from "@/lib/debts";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
} from "@/lib/money";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import type {
  AccountId,
  CurrencyCode,
  DebtDirection,
  DerivedAccountBalance,
} from "@/types/database";

export type RepayModalTarget =
  | {
      mode: "single";
      debtItemId: string;
      personName: string;
      description: string;
      direction: DebtDirection;
      remainingCents: number;
    }
  | {
      mode: "mark_all";
      personId: string;
      personName: string;
      direction: DebtDirection;
      totalRemainingCents: number;
      unpaidCount: number;
    };

interface RepayModalProps {
  target: RepayModalTarget | null;
  accounts: DerivedAccountBalance[];
  currencyCode: CurrencyCode;
  onClose: () => void;
  onSaved: () => void;
}

export function RepayModal({
  target,
  accounts,
  currencyCode,
  onClose,
  onSaved,
}: RepayModalProps) {
  // Always require explicit user choice of AIB or Revolut before saving.
  const [selectedAccountId, setSelectedAccountId] = useState<AccountId | null>(
    null,
  );
  const [amountInput, setAmountInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!target) {
      return;
    }
    setSelectedAccountId(null);
    setError(null);
    setIsSubmitting(false);
    if (target.mode === "single") {
      setAmountInput(
        centsToInputString(target.remainingCents, { trimWholeZeros: false }),
      );
      const frame = window.requestAnimationFrame(() => {
        amountRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(frame);
    } else {
      setAmountInput("");
    }
  }, [target]);

  useEffect(() => {
    if (!target) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [target, isSubmitting, onClose]);

  if (!target) {
    return null;
  }

  const symbol = CURRENCY_SYMBOLS[currencyCode];
  const isInflow = target.direction === "owed_to_you";
  const accountPromptLabel = getRepaymentAccountPromptLabel(target.direction);
  const maxAmountCents =
    target.mode === "single"
      ? target.remainingCents
      : target.totalRemainingCents;

  const activeAmountCents =
    target.mode === "mark_all"
      ? target.totalRemainingCents
      : amountInput.trim()
        ? parseAmountToCents(amountInput.trim(), {
            allowNegative: false,
            allowZero: false,
          })
        : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!selectedAccountId) {
      setError(
        `Please select which account this was ${isInflow ? "paid into" : "paid from"} (AIB or Revolut).`,
      );
      return;
    }

    if (target.mode === "single") {
      if (activeAmountCents === null) {
        setError("Enter a valid positive repayment amount.");
        return;
      }
      if (activeAmountCents > target.remainingCents) {
        setError(
          `Amount cannot exceed the remaining balance (${formatCents(target.remainingCents, currencyCode)}).`,
        );
        return;
      }
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const supabase = createSupabaseBrowserClient();

      if (target.mode === "single") {
        const { error: rpcError } = await supabase.rpc(
          "rpc_record_debt_repayment",
          {
            p_debt_item_id: target.debtItemId,
            p_account_id: selectedAccountId,
            p_amount_cents: activeAmountCents!,
          },
        );
        if (rpcError) {
          setError(
            mapSupabaseError(rpcError, "Could not record repayment.").message,
          );
          setIsSubmitting(false);
          return;
        }
      } else {
        const { error: rpcError } = await supabase.rpc(
          "rpc_mark_all_paid_for_person",
          {
            p_person_id: target.personId,
            p_direction: target.direction,
            p_account_id: selectedAccountId,
          },
        );
        if (rpcError) {
          setError(
            mapSupabaseError(rpcError, "Could not mark all items paid.").message,
          );
          setIsSubmitting(false);
          return;
        }
      }

      onSaved();
      onClose();
    } catch {
      setError("Network error while saving repayment. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="repay-modal-title"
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
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2
              id="repay-modal-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              {target.mode === "mark_all"
                ? `Mark all paid — ${target.personName}`
                : isInflow
                  ? `Record payment from ${target.personName}`
                  : `Mark paid to ${target.personName}`}
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)]">
              {target.mode === "mark_all"
                ? `${target.unpaidCount} unpaid ${target.unpaidCount === 1 ? "item" : "items"} totaling ${formatCents(target.totalRemainingCents, currencyCode)}`
                : target.description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-subtle)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {target.mode === "single" ? (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="repay-amount-input"
                  className="text-[14px] font-medium text-[var(--text-secondary)]"
                >
                  Amount (full or partial)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAmountInput(
                      centsToInputString(maxAmountCents, {
                        trimWholeZeros: false,
                      }),
                    );
                    setError(null);
                  }}
                  className="tabular-nums text-[12px] font-semibold text-[var(--accent-secondary)] hover:underline"
                >
                  Full: {formatCents(maxAmountCents, currencyCode)}
                </button>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[22px] font-bold text-[var(--text-secondary)]">
                  {symbol}
                </span>
                <input
                  ref={amountRef}
                  id="repay-amount-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={amountInput}
                  onChange={(event) => {
                    setAmountInput(event.target.value);
                    setError(null);
                  }}
                  className="tabular-nums h-[56px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] pl-10 pr-4 text-[26px] font-bold text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)]"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-center">
              <p className="text-[12px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Total settlement
              </p>
              <p className="tabular-nums mt-0.5 text-[28px] font-bold text-[var(--text-primary)]">
                {formatCents(target.totalRemainingCents, currencyCode)}
              </p>
            </div>
          )}

          {/* Mandatory explicit account picker (no default selected) */}
          <div>
            <p className="mb-1.5 text-[14px] font-semibold text-[var(--text-primary)]">
              {accountPromptLabel}{" "}
              <span className="text-[var(--semantic-danger)]">*</span>
            </p>
            <p className="mb-2 text-[12px] text-[var(--text-secondary)]">
              Choose AIB or Revolut before saving.
            </p>
            <div className="grid grid-cols-2 gap-3">
              {(["aib", "revolut"] as const).map((accId) => {
                const found = accounts.find((a) => a.account.id === accId);
                const isInitialized = found?.account.is_initialized ?? false;
                const currentCents = found?.balance_cents ?? 0;
                const isSelected = selectedAccountId === accId;
                const projectedCents =
                  isInitialized && activeAmountCents !== null
                    ? isInflow
                      ? currentCents + activeAmountCents
                      : currentCents - activeAmountCents
                    : null;
                const accentColor =
                  accId === "aib" ? "var(--aib-brand)" : "var(--revolut-brand)";

                return (
                  <button
                    key={accId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedAccountId(accId);
                      setError(null);
                    }}
                    className={`flex min-h-[82px] flex-col items-start justify-between rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                      isSelected
                        ? "border-[var(--accent-secondary)] bg-[var(--accent-secondary-bg)] ring-1 ring-[var(--accent-secondary)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--text-muted)]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: accentColor }}
                          aria-hidden="true"
                        />
                        <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                          {accId === "aib" ? "AIB" : "Revolut"}
                        </span>
                      </span>
                      <span
                        className={`h-4 w-4 rounded-full border-2 ${
                          isSelected
                            ? "border-[var(--accent-secondary)] bg-[var(--accent-secondary)]"
                            : "border-[var(--border-subtle)]"
                        }`}
                        aria-hidden="true"
                      />
                    </div>

                    <div className="mt-2 w-full">
                      {isInitialized ? (
                        <>
                          <p className="tabular-nums truncate text-[12px] text-[var(--text-secondary)]">
                            Now: {formatCents(currentCents, currencyCode)}
                          </p>
                          {projectedCents !== null ? (
                            <p
                              className={`tabular-nums truncate text-[12px] font-semibold ${
                                projectedCents < 0
                                  ? "text-[var(--semantic-danger)]"
                                  : isSelected
                                    ? "text-[var(--semantic-positive)]"
                                    : "text-[var(--text-secondary)]"
                              }`}
                            >
                              After: {formatCents(projectedCents, currencyCode)}
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-[12px] text-[var(--text-muted)]">
                          Not set
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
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
            disabled={isSubmitting || selectedAccountId === null}
            className="font-display flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : selectedAccountId === null ? (
              `Select ${accountPromptLabel.toLowerCase()} account`
            ) : activeAmountCents !== null ? (
              `Confirm ${formatCents(activeAmountCents, currencyCode)} ${isInflow ? "into" : "from"} ${selectedAccountId === "aib" ? "AIB" : "Revolut"}`
            ) : (
              "Confirm payment"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
