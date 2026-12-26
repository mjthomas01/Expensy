"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { formatCents } from "@/lib/money";
import {
  buildFilteredHomeHref,
  getCategoryColor,
  type BiggestCategoryRow,
} from "@/lib/summary";
import type { CurrencyCode } from "@/types/database";

interface CategoryPieChartProps {
  rows: BiggestCategoryRow[];
  totalSpentCents: number;
  currencyCode: CurrencyCode;
  selectedMonthKey: string;
  currentMonthKey: string;
  isDark: boolean;
}

interface PieDatum {
  categoryId: string;
  slug: string;
  name: string;
  value: number;
  sharePercent: number;
  color: string;
}

interface PieTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PieDatum }>;
  currencyCode: CurrencyCode;
}

function CustomPieTooltip({ active, payload, currencyCode }: PieTooltipProps) {
  const item = payload?.[0]?.payload;
  if (!active || !item) {
    return null;
  }

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 shadow-lg">
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: item.color }}
          aria-hidden="true"
        />
        <span className="text-[13px] font-semibold text-[var(--text-primary)]">
          {item.name}
        </span>
      </div>
      <p className="tabular-nums mt-0.5 text-[13px] text-[var(--text-secondary)]">
        <span className="font-bold text-[var(--text-primary)]">
          {formatCents(item.value, currencyCode)}
        </span>{" "}
        · {item.sharePercent}%
      </p>
    </div>
  );
}

export function CategoryPieChart({
  rows,
  totalSpentCents,
  currencyCode,
  selectedMonthKey,
  currentMonthKey,
  isDark,
}: CategoryPieChartProps) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const chartData: PieDatum[] = rows.map((row) => ({
    categoryId: row.category.id,
    slug: row.category.slug,
    name: row.category.name,
    value: row.spentCents,
    sharePercent: row.sharePercent,
    color: getCategoryColor(row.categoryIndex, isDark),
  }));

  const handleNavigateCategory = (categoryId: string) => {
    router.push(
      buildFilteredHomeHref(selectedMonthKey, currentMonthKey, categoryId),
    );
  };

  return (
    <section
      aria-label="Spending by category chart"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <h2 className="font-display text-[17px] font-bold text-[var(--text-primary)]">
        Spending by category
      </h2>
      <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
        Own share only · Tap a slice or category to filter Home
      </p>

      {chartData.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-10 text-center">
          <p className="text-[14px] font-semibold text-[var(--text-primary)]">
            No category spending yet
          </p>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            Log an expense on Home to see your category breakdown here.
          </p>
        </div>
      ) : (
        <>
          <div className="relative mt-2 h-[230px] w-full">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={94}
                    paddingAngle={chartData.length > 1 ? 2 : 0}
                    stroke={isDark ? "#201F1F" : "#FFFFFF"}
                    strokeWidth={2}
                    onClick={(_, index) => {
                      const entry = chartData[index];
                      if (entry) {
                        handleNavigateCategory(entry.categoryId);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    {chartData.map((entry) => (
                      <Cell key={entry.categoryId} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={<CustomPieTooltip currencyCode={currencyCode} />}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <div className="h-[188px] w-[188px] animate-pulse rounded-full bg-[var(--bg-surface-subtle)]" />
              </div>
            )}

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Own spending
              </span>
              <span className="font-display tabular-nums text-[20px] font-extrabold leading-tight text-[var(--text-primary)]">
                {formatCents(totalSpentCents, currencyCode)}
              </span>
            </div>
          </div>

          <ul
            aria-label="Category legend"
            className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2"
          >
            {chartData.map((entry) => (
              <li key={entry.categoryId}>
                <Link
                  href={buildFilteredHomeHref(
                    selectedMonthKey,
                    currentMonthKey,
                    entry.categoryId,
                  )}
                  className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.99]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <CategoryIcon
                      slug={entry.slug}
                      name={entry.name}
                      size="sm"
                    />
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: entry.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                      {entry.name}
                    </span>
                  </span>
                  <span className="tabular-nums shrink-0 text-[12px] font-semibold text-[var(--text-secondary)]">
                    {formatCents(entry.value, currencyCode)}{" "}
                    <span className="text-[var(--text-muted)]">
                      ({entry.sharePercent}%)
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
