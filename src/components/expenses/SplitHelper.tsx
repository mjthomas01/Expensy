"use client";

import { Plus, Trash2 } from "lucide-react";
import { PersonDropdown } from "@/components/debts/PersonDropdown";
import {
  CURRENCY_SYMBOLS,
  calculateCustomSplitUserShare,
  calculateEqualSplit,
  calculatePersonalCommonSplit,
  centsToInputString,
  formatCents,
  parseAmountToCents,
  sumCents,
} from "@/lib/money";
import type { PersonSelection } from "@/lib/supabase/people";
import type { CurrencyCode, Person, SplitMode } from "@/types/database";

export interface SplitRowDraft {
  key: string;
  person: PersonSelection | null;
  amount: string;
}

export interface ComputedSplitSummary {
  isValid: boolean;
  validationError: string | null;
  userShareCents: number;
  friendsTotalCents: number;
  personalCents: number | null;
  commonCents: number | null;
  resolvedRowCents: number[];
}

/**
 * Pure exact integer-cent validator/calculator for the SplitHelper UI.
 */
export function computeSplitSummary(
  totalAmountCents: number | null,
  splitMode: SplitMode,
  rows: readonly SplitRowDraft[],
  personalRaw: string,
  commonRaw: string,
  currencyCode: CurrencyCode,
): ComputedSplitSummary {
  if (totalAmountCents === null || totalAmountCents <= 0) {
    return {
      isValid: false,
      validationError: "Enter the full amount paid above first.",
      userShareCents: 0,
      friendsTotalCents: 0,
      personalCents: null,
      commonCents: null,
      resolvedRowCents: rows.map(() => 0),
    };
  }

  if (rows.length === 0) {
    return {
      isValid: false,
      validationError: "Add at least one person to split with.",
      userShareCents: totalAmountCents,
      friendsTotalCents: 0,
      personalCents: null,
      commonCents: null,
      resolvedRowCents: [],
    };
  }

  if (splitMode === "equal") {
    const equal = calculateEqualSplit(totalAmountCents, rows.length + 1);
    const friendsTotalCents = sumCents(equal.friendSharesCents);
    return {
      isValid: true,
      validationError: null,
      userShareCents: equal.userShareCents,
      friendsTotalCents,
      personalCents: null,
      commonCents: null,
      resolvedRowCents: equal.friendSharesCents,
    };
  }

  if (splitMode === "personal_common") {
    const personalCents =
      personalRaw.trim() === ""
        ? 0
        : parseAmountToCents(personalRaw.trim(), {
            allowNegative: false,
            allowZero: true,
          });
    const commonCents =
      commonRaw.trim() === ""
        ? 0
        : parseAmountToCents(commonRaw.trim(), {
            allowNegative: false,
            allowZero: true,
          });

    if (personalCents === null || commonCents === null) {
      return {
        isValid: false,
        validationError: "Enter valid non-negative personal and common amounts.",
        userShareCents: 0,
        friendsTotalCents: 0,
        personalCents: null,
        commonCents: null,
        resolvedRowCents: rows.map(() => 0),
      };
    }

    if (personalCents + commonCents !== totalAmountCents) {
      const combined = personalCents + commonCents;
      return {
        isValid: false,
        validationError: `Personal + common total ${formatCents(combined, currencyCode)} — must equal ${formatCents(totalAmountCents, currencyCode)}.`,
        userShareCents: 0,
        friendsTotalCents: 0,
        personalCents,
        commonCents,
        resolvedRowCents: rows.map(() => 0),
      };
    }

    const result = calculatePersonalCommonSplit(
      totalAmountCents,
      personalCents,
      commonCents,
      rows.length,
    );
    const friendsTotalCents = sumCents(result.friendSharesCents);
    const hasZeroFriend = result.friendSharesCents.some((c) => c <= 0);

    return {
      isValid: !hasZeroFriend,
      validationError: hasZeroFriend
        ? "Common items must be large enough so each friend owes at least 1 cent."
        : null,
      userShareCents: result.userShareCents,
      friendsTotalCents,
      personalCents,
      commonCents,
      resolvedRowCents: result.friendSharesCents,
    };
  }

  // custom mode
  const rowCents: number[] = [];
  for (const row of rows) {
    const trimmed = row.amount.trim();
    if (!trimmed) {
      rowCents.push(0);
      continue;
    }
    const parsed = parseAmountToCents(trimmed, {
      allowNegative: false,
      allowZero: false,
    });
    if (parsed === null) {
      return {
        isValid: false,
        validationError: "Enter a valid positive amount for each person.",
        userShareCents: 0,
        friendsTotalCents: 0,
        personalCents: null,
        commonCents: null,
        resolvedRowCents: rows.map(() => 0),
      };
    }
    rowCents.push(parsed);
  }

  const friendsTotalCents = sumCents(rowCents);
  const userShareCents = calculateCustomSplitUserShare(
    totalAmountCents,
    rowCents,
  );
  if (userShareCents === null) {
    return {
      isValid: false,
      validationError: `Friends' shares total ${formatCents(friendsTotalCents, currencyCode)} — cannot exceed ${formatCents(totalAmountCents, currencyCode)}.`,
      userShareCents: 0,
      friendsTotalCents,
      personalCents: null,
      commonCents: null,
      resolvedRowCents: rowCents,
    };
  }

  const hasEmptyFriend = rowCents.some((c) => c <= 0);
  return {
    isValid: !hasEmptyFriend,
    validationError: hasEmptyFriend
      ? "Enter each person's share (greater than 0)."
      : null,
    userShareCents,
    friendsTotalCents,
    personalCents: null,
    commonCents: null,
    resolvedRowCents: rowCents,
  };
}

interface SplitHelperProps {
  totalAmountCents: number | null;
  currencyCode: CurrencyCode;
  people: readonly Person[];
  splitMode: SplitMode;
  onSplitModeChange: (mode: SplitMode) => void;
  rows: SplitRowDraft[];
  onRowsChange: (rows: SplitRowDraft[]) => void;
  personalAmount: string;
  commonAmount: string;
  onPersonalAmountChange: (value: string) => void;
  onCommonAmountChange: (value: string) => void;
  disabled?: boolean;
  error?: string | null;
}

const SPLIT_MODE_OPTIONS: Array<{ value: SplitMode; label: string }> = [
  { value: "custom", label: "Custom" },
  { value: "equal", label: "Equal split" },
  { value: "personal_common", label: "Personal + common" },
];

export function SplitHelper({
  totalAmountCents,
  currencyCode,
  people,
  splitMode,
  onSplitModeChange,
  rows,
  onRowsChange,
  personalAmount,
  commonAmount,
  onPersonalAmountChange,
  onCommonAmountChange,
  disabled = false,
  error = null,
}: SplitHelperProps) {
  const symbol = CURRENCY_SYMBOLS[currencyCode];
  const summary = computeSplitSummary(
    totalAmountCents,
    splitMode,
    rows,
    personalAmount,
    commonAmount,
    currencyCode,
  );

  const handleApplyEqualSplit = () => {
    onSplitModeChange("equal");
    if (totalAmountCents !== null && totalAmountCents > 0 && rows.length > 0) {
      const equal = calculateEqualSplit(totalAmountCents, rows.length + 1);
      onRowsChange(
        rows.map((row, index) => ({
          ...row,
          amount: centsToInputString(equal.friendSharesCents[index] ?? 0, {
            trimWholeZeros: false,
          }),
        })),
      );
    }
  };

  const handleAddRow = () => {
    onRowsChange([
      ...rows,
      {
        key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        person: null,
        amount: "",
      },
    ]);
  };

  const handleRemoveRow = (key: string) => {
    onRowsChange(rows.filter((r) => r.key !== key));
  };

  const handleRowPersonChange = (key: string, next: PersonSelection | null) => {
    onRowsChange(
      rows.map((row) => (row.key === key ? { ...row, person: next } : row)),
    );
  };

  const handleRowAmountChange = (key: string, amount: string) => {
    onRowsChange(
      rows.map((row) => (row.key === key ? { ...row, amount } : row)),
    );
  };

  const handlePersonalChange = (nextPersonal: string) => {
    onPersonalAmountChange(nextPersonal);
    if (totalAmountCents !== null && totalAmountCents > 0) {
      const pCents =
        nextPersonal.trim() === ""
          ? 0
          : parseAmountToCents(nextPersonal.trim(), {
              allowNegative: false,
              allowZero: true,
            });
      if (pCents !== null && pCents >= 0 && pCents <= totalAmountCents) {
        onCommonAmountChange(
          centsToInputString(totalAmountCents - pCents, {
            trimWholeZeros: false,
          }),
        );
      }
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
      {/* Split Mode Picker */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-surface-subtle)] p-1">
        {SPLIT_MODE_OPTIONS.map((option) => {
          const isActive = splitMode === option.value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (option.value === "equal") {
                  handleApplyEqualSplit();
                } else {
                  onSplitModeChange(option.value);
                }
              }}
              className={`min-h-[38px] rounded-lg px-2 text-[12px] font-semibold leading-tight transition ${
                isActive
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {/* Personal + Common inputs */}
      {splitMode === "personal_common" ? (
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="split-personal-input"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Personal (100% yours)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-[var(--text-secondary)]">
                {symbol}
              </span>
              <input
                id="split-personal-input"
                type="text"
                inputMode="decimal"
                disabled={disabled}
                placeholder="0.00"
                value={personalAmount}
                onChange={(event) => handlePersonalChange(event.target.value)}
                className="tabular-nums h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-2.5 text-[16px] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)]"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="split-common-input"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Common (split equally)
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-[var(--text-secondary)]">
                {symbol}
              </span>
              <input
                id="split-common-input"
                type="text"
                inputMode="decimal"
                disabled={disabled}
                placeholder="0.00"
                value={commonAmount}
                onChange={(event) => onCommonAmountChange(event.target.value)}
                className="tabular-nums h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-2.5 text-[16px] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)]"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Who owes what rows */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-semibold text-[var(--text-secondary)]">
            Who owes what
          </p>
          {splitMode !== "equal" && totalAmountCents !== null && totalAmountCents > 0 ? (
            <button
              type="button"
              disabled={disabled}
              onClick={handleApplyEqualSplit}
              className="min-h-[32px] text-[12px] font-semibold text-[var(--accent-secondary)] hover:underline"
            >
              Split equally
            </button>
          ) : null}
        </div>

        {rows.map((row, index) => {
          const siblingExcludedIds = rows
            .filter((other) => other.key !== row.key)
            .map((other) =>
              other.person?.mode === "existing" ? other.person.personId : null,
            )
            .filter((id): id is string => id !== null);

          const computedAmountCents = summary.resolvedRowCents[index] ?? 0;

          return (
            <div
              key={row.key}
              className="flex items-start gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
            >
              <div className="min-w-0 flex-1">
                <PersonDropdown
                  id={`split-person-${row.key}`}
                  people={people}
                  value={row.person}
                  onChange={(next) => handleRowPersonChange(row.key, next)}
                  excludedPersonIds={siblingExcludedIds}
                  disabled={disabled}
                  placeholder="Who owes?"
                />
              </div>

              {splitMode === "custom" ? (
                <div className="relative w-[104px] shrink-0">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[14px] font-semibold text-[var(--text-secondary)]">
                    {symbol}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={disabled}
                    aria-label="Friend share amount"
                    placeholder="0.00"
                    value={row.amount}
                    onChange={(event) =>
                      handleRowAmountChange(row.key, event.target.value)
                    }
                    className="tabular-nums h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] pl-7 pr-2 text-right text-[16px] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent-secondary)]"
                  />
                </div>
              ) : (
                <div className="flex h-[46px] w-[96px] shrink-0 items-center justify-end rounded-xl bg-[var(--bg-surface-subtle)] px-2.5">
                  <span className="tabular-nums text-[15px] font-bold text-[var(--text-primary)]">
                    {formatCents(computedAmountCents, currencyCode)}
                  </span>
                </div>
              )}

              {rows.length > 1 ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => handleRemoveRow(row.key)}
                  aria-label="Remove person"
                  className="flex h-[46px] w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          );
        })}

        <button
          type="button"
          disabled={disabled}
          onClick={handleAddRow}
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--accent-text)] transition hover:opacity-90 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add another person
        </button>
      </div>

      {/* Live Your Share vs Friends Owe summary */}
      {totalAmountCents !== null && totalAmountCents > 0 ? (
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-surface)] p-2.5 text-[13px]">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Your share (plan)
            </p>
            <p className="tabular-nums text-[16px] font-bold text-[var(--text-primary)]">
              {formatCents(summary.userShareCents, currencyCode)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Owed to you
            </p>
            <p className="tabular-nums text-[16px] font-bold text-[var(--semantic-positive)]">
              {formatCents(summary.friendsTotalCents, currencyCode)}
            </p>
          </div>
        </div>
      ) : null}

      {error || (totalAmountCents !== null && totalAmountCents > 0 && summary.validationError) ? (
        <p
          role="alert"
          className="rounded-xl bg-[var(--semantic-danger-bg)] px-3 py-2 text-[12px] font-medium text-[var(--semantic-danger)]"
        >
          {error ?? summary.validationError}
        </p>
      ) : null}
    </div>
  );
}
