"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CURRENCY_SYMBOLS, formatCents } from "@/lib/money";
import {
  formatAxisCurrency,
  type ComparisonWindowSpec,
} from "@/lib/summary";
import type { CurrencyCode } from "@/types/database";

interface ComparisonRow {
  categoryId: string;
  name: string;
  categoryIndex: number;
  currentCents: number;
  previousCents: number;
}

interface PrevMonthBarChartProps {
  rows: ComparisonRow[];
  comparisonWindow: ComparisonWindowSpec;
  currencyCode: CurrencyCode;
  isDark: boolean;
}

interface BarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ComparisonRow }>;
  comparisonWindow: ComparisonWindowSpec;
  currencyCode: CurrencyCode;
}

function CustomBarTooltip({
  active,
  payload,
  comparisonWindow,
  currencyCode,
}: BarTooltipProps) {
  const row = payload?.[0]?.payload;
  if (!active || !row) {
    return null;
  }

  const deltaCents = row.currentCents - row.previousCents;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 shadow-lg">
      <p className="text-[13px] font-semibold text-[var(--text-primary)]">
        {row.name}
      </p>
      <div className="tabular-nums mt-1 space-y-0.5 text-[12px]">
        <p className="text-[var(--text-secondary)]">
          {comparisonWindow.currentShortLabel}:{" "}
          <span className="font-semibold text-[var(--text-primary)]">
            {formatCents(row.currentCents, currencyCode)}
          </span>
        </p>
        <p className="text-[var(--text-secondary)]">
          {comparisonWindow.previousShortLabel}:{" "}
          <span className="font-semibold text-[var(--text-primary)]">
            {formatCents(row.previousCents, currencyCode)}
          </span>
        </p>
        <p
          className={`pt-0.5 font-semibold ${
            deltaCents > 0
              ? "text-[var(--semantic-danger)]"
              : deltaCents < 0
                ? "text-[var(--semantic-positive)]"
                : "text-[var(--text-secondary)]"
          }`}
        >
          {deltaCents === 0
            ? "No change"
            : formatCents(deltaCents, currencyCode, { showPlus: true })}
        </p>
      </div>
    </div>
  );
}

function truncateCategoryLabel(name: string, maxLen = 14): string {
  if (name.length <= maxLen) {
    return name;
  }
  return `${name.slice(0, maxLen - 1)}…`;
}

export function PrevMonthBarChart({
  rows,
  comparisonWindow,
  currencyCode,
  isDark,
}: PrevMonthBarChartProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const currentColor = isDark ? "#61A4F4" : "#2563EB";
  const previousColor = isDark ? "#52525B" : "#A1A1AA";
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(32,31,31,0.08)";
  const tickColor = isDark ? "#A1A1AA" : "#5C5B5B";
  const currencySymbol = CURRENCY_SYMBOLS[currencyCode];

  const chartHeight = Math.max(200, rows.length * 52 + 40);

  return (
    <section
      aria-label="Previous month comparison chart"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
            Compared to last month
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
            {comparisonWindow.descriptionLabel}
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-10 text-center">
          <p className="text-[14px] font-semibold text-[var(--text-primary)]">
            Nothing to compare yet
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            No expenses found in either comparison window.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] font-medium text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: currentColor }}
                aria-hidden="true"
              />
              {comparisonWindow.currentShortLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: previousColor }}
                aria-hidden="true"
              />
              {comparisonWindow.previousShortLabel}
            </span>
          </div>

          <div
            className="mt-2 w-full"
            style={{ height: `${chartHeight}px` }}
          >
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={rows}
                  layout="vertical"
                  margin={{ top: 8, right: 14, left: 0, bottom: 4 }}
                  barGap={3}
                  barCategoryGap="24%"
                >
                  <CartesianGrid
                    horizontal={false}
                    stroke={gridColor}
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    type="number"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value: number) =>
                      formatAxisCurrency(value, currencySymbol)
                    }
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={102}
                    tick={{ fill: tickColor, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value: string) =>
                      truncateCategoryLabel(value)
                    }
                  />
                  <Tooltip
                    cursor={{
                      fill: isDark
                        ? "rgba(255, 255, 255, 0.05)"
                        : "rgba(32, 31, 31, 0.04)",
                    }}
                    content={
                      <CustomBarTooltip
                        comparisonWindow={comparisonWindow}
                        currencyCode={currencyCode}
                      />
                    }
                  />
                  <Bar
                    dataKey="currentCents"
                    name={comparisonWindow.currentShortLabel}
                    fill={currentColor}
                    radius={[0, 4, 4, 0]}
                    maxBarSize={16}
                  />
                  <Bar
                    dataKey="previousCents"
                    name={comparisonWindow.previousShortLabel}
                    fill={previousColor}
                    radius={[0, 4, 4, 0]}
                    maxBarSize={16}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full animate-pulse rounded-xl bg-[var(--bg-surface-subtle)]" />
            )}
          </div>
        </>
      )}
    </section>
  );
}
