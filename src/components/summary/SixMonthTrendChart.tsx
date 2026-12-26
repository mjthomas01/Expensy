"use client";

import { useEffect, useId, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CURRENCY_SYMBOLS, formatCents } from "@/lib/money";
import { formatAxisCurrency, type MonthlyTrendPoint } from "@/lib/summary";
import type { CurrencyCode } from "@/types/database";

interface SixMonthTrendChartProps {
  points: MonthlyTrendPoint[];
  totalPlannedCents: number;
  currencyCode: CurrencyCode;
  isDark: boolean;
}

interface TrendTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MonthlyTrendPoint }>;
  totalPlannedCents: number;
  currencyCode: CurrencyCode;
}

function CustomTrendTooltip({
  active,
  payload,
  totalPlannedCents,
  currencyCode,
}: TrendTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) {
    return null;
  }

  const varianceCents = point.spentCents - totalPlannedCents;

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 shadow-lg">
      <p className="text-[13px] font-semibold text-[var(--text-primary)]">
        {point.fullLabel}
      </p>
      <p className="font-display tabular-nums mt-0.5 text-[15px] font-bold text-[var(--accent-text)]">
        {formatCents(point.spentCents, currencyCode)}
      </p>
      {totalPlannedCents > 0 ? (
        <p className="tabular-nums text-[11px] text-[var(--text-secondary)]">
          {varianceCents > 0
            ? `${formatCents(varianceCents, currencyCode)} over plan`
            : varianceCents < 0
              ? `${formatCents(-varianceCents, currencyCode)} under plan`
              : "On plan"}
        </p>
      ) : null}
    </div>
  );
}

interface TrendDotProps {
  cx?: number;
  cy?: number;
  payload?: MonthlyTrendPoint;
  accentColor: string;
  surfaceColor: string;
}

function TrendDot({
  cx,
  cy,
  payload,
  accentColor,
  surfaceColor,
}: TrendDotProps) {
  if (typeof cx !== "number" || typeof cy !== "number" || !payload) {
    return null;
  }

  if (payload.isSelectedMonth) {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={5.5}
        fill={accentColor}
        stroke={surfaceColor}
        strokeWidth={2.5}
      />
    );
  }

  return (
    <circle
      cx={cx}
      cy={cy}
      r={3.5}
      fill={surfaceColor}
      stroke={accentColor}
      strokeWidth={2}
    />
  );
}

export function SixMonthTrendChart({
  points,
  totalPlannedCents,
  currencyCode,
  isDark,
}: SixMonthTrendChartProps) {
  const [mounted, setMounted] = useState(false);
  const gradientId = useId().replaceAll(":", "");

  useEffect(() => {
    setMounted(true);
  }, []);

  const hasAnySpending = points.some((p) => p.spentCents > 0);
  const accentColor = isDark ? "#CEF62E" : "#201F1F";
  const surfaceColor = isDark ? "#201F1F" : "#FFFFFF";
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(32,31,31,0.08)";
  const tickColor = isDark ? "#A1A1AA" : "#5C5B5B";
  const planLineColor = isDark ? "#61A4F4" : "#2563EB";
  const currencySymbol = CURRENCY_SYMBOLS[currencyCode];

  return (
    <section
      aria-label="Six-month spending trend chart"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
            6-month trend
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
            Monthly own spending ending in{" "}
            {points[points.length - 1]?.fullLabel ?? "this month"}
          </p>
        </div>

        {totalPlannedCents > 0 ? (
          <span className="tabular-nums inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)]">
            <span
              className="h-0.5 w-3 border-t-2 border-dashed"
              style={{ borderColor: planLineColor }}
              aria-hidden="true"
            />
            Plan {formatAxisCurrency(totalPlannedCents, currencySymbol)}
          </span>
        ) : null}
      </div>

      {!hasAnySpending ? (
        <div className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-10 text-center">
          <p className="text-[14px] font-semibold text-[var(--text-primary)]">
            No trend data yet
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Your 6-month own spending chart will appear once expenses are logged.
          </p>
        </div>
      ) : (
        <div className="mt-3 h-[220px] w-full">
          {mounted ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={points}
                margin={{ top: 12, right: 12, left: -4, bottom: 4 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={accentColor}
                      stopOpacity={isDark ? 0.35 : 0.22}
                    />
                    <stop
                      offset="95%"
                      stopColor={accentColor}
                      stopOpacity={0.02}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke={gridColor}
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fill: tickColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={52}
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value: number) =>
                    formatAxisCurrency(value, currencySymbol)
                  }
                />
                <Tooltip
                  content={
                    <CustomTrendTooltip
                      totalPlannedCents={totalPlannedCents}
                      currencyCode={currencyCode}
                    />
                  }
                />
                {totalPlannedCents > 0 ? (
                  <ReferenceLine
                    y={totalPlannedCents}
                    stroke={planLineColor}
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                ) : null}
                <Area
                  type="monotone"
                  dataKey="spentCents"
                  stroke={accentColor}
                  strokeWidth={2.5}
                  fill={`url(#${gradientId})`}
                  dot={(props) => (
                    <TrendDot
                      key={props.payload?.monthKey ?? String(props.index)}
                      cx={props.cx}
                      cy={props.cy}
                      payload={props.payload}
                      accentColor={accentColor}
                      surfaceColor={surfaceColor}
                    />
                  )}
                  activeDot={{
                    r: 6,
                    fill: accentColor,
                    stroke: surfaceColor,
                    strokeWidth: 2.5,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full w-full animate-pulse rounded-xl bg-[var(--bg-surface-subtle)]" />
          )}
        </div>
      )}
    </section>
  );
}
