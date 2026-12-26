"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Minus, Plus, X } from "lucide-react";
import {
  CURRENCY_SYMBOLS,
  centsToInputString,
  formatCents,
  parseAmountToCents,
} from "@/lib/money";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { balanceAmountStringSchema } from "@/lib/validators";
import type {
  AccountId,
  CurrencyCode,
  DerivedAccountBalance,
} from "@/types/database";

interface BalanceEditModalProps {
  account: DerivedAccountBalance | null;
  currencyCode: CurrencyCode;
  onClose: () => void;
  onSaved: () => void;
}

function getAccountMeta(accountId: AccountId): {
  label: string;
  accentColor: string;
} {
  return accountId === "aib"
    ? { label: "AIB", accentColor: "var(--aib-brand)" }
    : { label: "Revolut", accentColor: "var(--revolut-brand)" };
}

export function BalanceEditModal({
  account,
  currencyCode,
  onClose,
  onSaved,
}: BalanceEditModalProps) {
  const [rawAmount, setRawAmount] = useState("");
  const [isNegative, setIsNegative] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!account) {
      return;
    }

    if (account.account.is_initialized) {
      const neg = account.balance_cents < 0;
      const absCents = neg ? -account.balance_cents : account.balance_cents;
      setIsNegative(neg);
      setRawAmount(centsToInputString(absCents, { trimWholeZeros: false }));
    } else {
      setIsNegative(false);
      setRawAmount("");
    }
    setError(null);
    setIsSubmitting(false);

    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [account]);

  useEffect(() => {
    if (!account) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [account, onClose]);

  if (!account) {
    return null;
  }

  const meta = getAccountMeta(account.account.id);
  const symbol = CURRENCY_SYMBOLS[currencyCode];
  const combinedInput = rawAmount.trim()
    ? `${isNegative ? "-" : ""}${rawAmount.trim().replace(/^-/, "")}`
    : "";
  const previewCents = combinedInput
    ? parseAmountToCents(combinedInput, {
        allowNegative: true,
        allowZero: true,
      })
    : null;

  const handleAmountChange = (value: string) => {
    if (value.startsWith("-")) {
      setIsNegative(true);
      setRawAmount(value.slice(1));
    } else {
      setRawAmount(value);
    }
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const candidate = rawAmount.trim()
      ? `${isNegative ? "-" : ""}${rawAmount.trim().replace(/^-/, "")}`
      : "";

    const parsed = balanceAmountStringSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid balance.");
      return;
    }

    const targetCents = parseAmountToCents(parsed.data, {
      allowNegative: true,
      allowZero: true,
    });
    if (targetCents === null) {
      setError("Enter a valid balance amount (up to 2 decimal places).");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: rpcError } = await supabase.rpc(
        "rpc_set_account_balance",
        {
          p_account_id: account.account.id,
          p_target_cents: targetCents,
        },
      );

      if (rpcError) {
        setError(
          mapSupabaseError(rpcError, "Could not save this account balance.")
            .message,
        );
        setIsSubmitting(false);
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError("Network error while saving balance. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="balance-modal-title"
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
          <div className="flex items-center gap-2">
            <span
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: meta.accentColor }}
              aria-hidden="true"
            />
            <h2
              id="balance-modal-title"
              className="text-[18px] font-bold text-[var(--text-primary)]"
            >
              {account.account.is_initialized
                ? `Update ${meta.label} balance`
                : `Set ${meta.label} balance`}
            </h2>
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
              htmlFor="account-balance-input"
              className="mb-1.5 block text-[14px] font-medium text-[var(--text-secondary)]"
            >
              Current balance ({symbol})
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsNegative((prev) => !prev);
                  setError(null);
                }}
                aria-label={
                  isNegative
                    ? "Switch to positive balance"
                    : "Switch to negative (overdrawn) balance"
                }
                aria-pressed={isNegative}
                className={`flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-xl border text-[18px] font-bold transition active:scale-95 ${
                  isNegative
                    ? "border-[var(--semantic-danger)] bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                }`}
              >
                {isNegative ? (
                  <Minus className="h-5 w-5" strokeWidth={2.5} />
                ) : (
                  <Plus className="h-5 w-5" strokeWidth={2.5} />
                )}
              </button>

              <div className="relative flex-1">
                <span
                  className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[22px] font-bold ${
                    isNegative
                      ? "text-[var(--semantic-danger)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {isNegative ? `-${symbol}` : symbol}
                </span>
                <input
                  ref={inputRef}
                  id="account-balance-input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={rawAmount}
                  onChange={(event) => handleAmountChange(event.target.value)}
                  className={`tabular-nums h-[56px] w-full rounded-xl border bg-[var(--bg-surface-subtle)] pr-4 text-[26px] font-bold outline-none transition focus:border-[var(--accent-secondary)] ${
                    isNegative ? "pl-14" : "pl-10"
                  } ${
                    isNegative
                      ? "border-[var(--semantic-danger)]/50 text-[var(--semantic-danger)]"
                      : "border-[var(--border-subtle)] text-[var(--text-primary)]"
                  }`}
                />
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between text-[13px]">
              <span className="text-[var(--text-secondary)]">
                Use − if the account is overdrawn
              </span>
              {previewCents !== null ? (
                <span
                  className={`tabular-nums font-semibold ${
                    previewCents < 0
                      ? "text-[var(--semantic-danger)]"
                      : "text-[var(--text-primary)]"
                  }`}
                >
                  {formatCents(previewCents, currencyCode)}
                </span>
              ) : null}
            </div>

            {error ? (
              <p
                role="alert"
                className="mt-2 rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[13px] font-medium text-[var(--semantic-danger)]"
              >
                {error}
              </p>
            ) : null}
          </div>

          <p className="text-[13px] text-[var(--text-secondary)]">
            Updating this figure adjusts the account offset without changing any
            past expenses or transactions.
          </p>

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
            ) : (
              `Save ${meta.label} balance`
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
