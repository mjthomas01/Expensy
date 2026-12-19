"use client";

import { ArrowLeftRight } from "lucide-react";
import { formatCents } from "@/lib/money";
import type { CurrencyCode } from "@/types/database";

interface NetPositionBadgeProps {
  personName: string;
  /** owedToYouCents - youOweCents */
  netCents: number;
  currencyCode: CurrencyCode;
  variant?: "badge" | "banner";
}

export function NetPositionBadge({
  personName,
  netCents,
  currencyCode,
  variant = "badge",
}: NetPositionBadgeProps) {
  const isPositive = netCents > 0;
  const isNegative = netCents < 0;
  const absCents = Math.abs(netCents);

  const message = isPositive
    ? `Net: ${personName} owes you ${formatCents(absCents, currencyCode)}`
    : isNegative
      ? `Net: You owe ${personName} ${formatCents(absCents, currencyCode)}`
      : `Net: Even with ${personName}`;

  const colorClasses = isPositive
    ? "bg-[var(--semantic-positive-bg)] text-[var(--semantic-positive)]"
    : isNegative
      ? "bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
      : "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]";

  if (variant === "banner") {
    return (
      <div
        className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold ${colorClasses}`}
      >
        <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="tabular-nums">{message}</span>
      </div>
    );
  }

  return (
    <span
      className={`tabular-nums inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${colorClasses}`}
    >
      <ArrowLeftRight className="h-3 w-3 shrink-0" aria-hidden="true" />
      {message}
    </span>
  );
}
