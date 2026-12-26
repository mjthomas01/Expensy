"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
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
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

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

  const activeItem =
    activeIndex !== null ? (chartData[activeIndex] ?? null) : null;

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
          {/* Fixed-height readout strip directly above the donut (never overlaps center total or jumps layout) */}
          <div className="mt-3 flex h-[40px] items-center justify-center">
            {activeItem ? (
              <div
                aria-live="polite"
                className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-[13px] shadow-sm"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activeItem.color }}
                  aria-hidden="true"
                />
                <span className="truncate font-semibold text-[var(--text-primary)]">
                  {activeItem.name}
                </span>
                <span className="text-[var(--text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span className="tabular-nums shrink-0 font-bold text-[var(--text-primary)]">
                  {formatCents(activeItem.value, currencyCode)}
                </span>
                <span className="text-[var(--text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span className="tabular-nums shrink-0 font-semibold text-[var(--text-secondary)]">
                  {activeItem.sharePercent}%
                </span>
              </div>
            ) : (
              <span className="text-[12px] font-medium text-[var(--text-muted)]">
                Hover or tap a slice to inspect
              </span>
            )}
          </div>

          <div className="relative mt-1 h-[228px] w-full">
            <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Own spending
              </span>
              <span className="font-display tabular-nums text-[20px] font-extrabold leading-tight text-[var(--text-primary)]">
                {formatCents(totalSpentCents, currencyCode)}
              </span>
            </div>

            {mounted ? (
              <div className="relative z-10 h-full w-full">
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
                      onMouseEnter={(_, index) => setActiveIndex(index)}
                      onMouseLeave={() => setActiveIndex(null)}
                      onClick={(_, index) => {
                        const entry = chartData[index];
                        if (entry) {
                          handleNavigateCategory(entry.categoryId);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {chartData.map((entry, index) => (
                        <Cell
                          key={entry.categoryId}
                          fill={entry.color}
                          fillOpacity={
                            activeIndex === null || activeIndex === index
                              ? 1
                              : 0.42
                          }
                          className="transition-opacity duration-150"
                        />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <div className="h-[188px] w-[188px] animate-pulse rounded-full bg-[var(--bg-surface-subtle)]" />
              </div>
            )}
          </div>

          {/* Single-column full-width legend rows prevent clipping at 375px–480px widths */}
          <ul
            aria-label="Category legend"
            className="mt-2 grid grid-cols-1 divide-y divide-[var(--border-subtle)]"
          >
            {chartData.map((entry, index) => {
              const isActive = activeIndex === index;
              return (
                <li key={entry.categoryId}>
                  <Link
                    href={buildFilteredHomeHref(
                      selectedMonthKey,
                      currentMonthKey,
                      entry.categoryId,
                    )}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseLeave={() => setActiveIndex(null)}
                    onFocus={() => setActiveIndex(index)}
                    onBlur={() => setActiveIndex(null)}
                    className={`flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-2 py-2 transition active:scale-[0.98] ${
                      isActive
                        ? "bg-[var(--bg-surface-subtle)]"
                        : "hover:bg-[var(--bg-surface-subtle)]/60"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
                        style={{
                          backgroundColor: `${entry.color}1F`,
                          boxShadow: `inset 0 0 0 1.5px ${entry.color}55`,
                        }}
                        aria-hidden="true"
                      >
                        <CategoryIcon
                          slug={entry.slug}
                          name={entry.name}
                          variant="inline"
                          size="sm"
                          className="text-[var(--text-primary)]"
                        />
                      </span>
                      <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                        {entry.name}
                      </span>
                    </span>
                    <span className="tabular-nums shrink-0 whitespace-nowrap text-[13px] font-semibold text-[var(--text-primary)]">
                      {formatCents(entry.value, currencyCode)}{" "}
                      <span className="font-medium text-[var(--text-muted)]">
                        ({entry.sharePercent}%)
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
