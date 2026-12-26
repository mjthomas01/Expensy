"use client";

import {
  Bus,
  Film,
  Fuel,
  Globe,
  HeartPulse,
  Home,
  Landmark,
  MoreHorizontal,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Utensils,
  Zap,
  type LucideIcon,
} from "lucide-react";

interface CategoryIconMeta {
  icon: LucideIcon;
  badgeClassName: string;
}

const DEFAULT_META: CategoryIconMeta = {
  icon: Tag,
  badgeClassName:
    "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]",
};

const ICON_BY_SLUG: Record<string, CategoryIconMeta> = {
  housing: {
    icon: Home,
    badgeClassName:
      "bg-sky-500/12 text-[#2563EB] dark:bg-sky-400/15 dark:text-[#61A4F4]",
  },
  bills_and_utilities: {
    icon: Zap,
    badgeClassName:
      "bg-amber-500/12 text-[#B45309] dark:bg-amber-400/15 dark:text-[#FBBF24]",
  },
  groceries: {
    icon: ShoppingBasket,
    badgeClassName:
      "bg-emerald-500/12 text-[#0E9F6E] dark:bg-emerald-400/15 dark:text-[#30E48D]",
  },
  eating_out: {
    icon: Utensils,
    badgeClassName:
      "bg-orange-500/12 text-[#C2410C] dark:bg-orange-400/15 dark:text-[#FB923C]",
  },
  transport: {
    icon: Bus,
    badgeClassName:
      "bg-cyan-500/12 text-[#0E7490] dark:bg-cyan-400/15 dark:text-[#22D3EE]",
  },
  petrol: {
    icon: Fuel,
    badgeClassName:
      "bg-lime-500/18 text-[#3F6212] dark:bg-[#CEF62E]/15 dark:text-[#CEF62E]",
  },
  subscriptions: {
    icon: Repeat,
    badgeClassName:
      "bg-violet-500/12 text-[#6D28D9] dark:bg-violet-400/15 dark:text-[#A78BFA]",
  },
  shopping: {
    icon: ShoppingBag,
    badgeClassName:
      "bg-pink-500/12 text-[#BE185D] dark:bg-pink-400/15 dark:text-[#F472B6]",
  },
  entertainment: {
    icon: Film,
    badgeClassName:
      "bg-fuchsia-500/12 text-[#A21CAF] dark:bg-fuchsia-400/15 dark:text-[#E879F9]",
  },
  health: {
    icon: HeartPulse,
    badgeClassName:
      "bg-rose-500/12 text-[#DC2626] dark:bg-rose-400/15 dark:text-[#FF5C5C]",
  },
  aib_loan: {
    icon: Landmark,
    badgeClassName:
      "bg-purple-500/12 text-[#7C3AED] dark:bg-purple-400/15 dark:text-[#A78BFA]",
  },
  car_insurance: {
    icon: ShieldCheck,
    badgeClassName:
      "bg-blue-500/12 text-[#2563EB] dark:bg-blue-400/15 dark:text-[#61A4F4]",
  },
  send_to_india: {
    icon: Globe,
    badgeClassName:
      "bg-teal-500/12 text-[#0F766E] dark:bg-teal-400/15 dark:text-[#2DD4BF]",
  },
  other: {
    icon: MoreHorizontal,
    badgeClassName:
      "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]",
  },
};

const SLUG_BY_NAME: Record<string, string> = {
  housing: "housing",
  "bills and utilities": "bills_and_utilities",
  groceries: "groceries",
  "eating out": "eating_out",
  transport: "transport",
  petrol: "petrol",
  subscriptions: "subscriptions",
  shopping: "shopping",
  entertainment: "entertainment",
  health: "health",
  "aib loan": "aib_loan",
  "car insurance": "car_insurance",
  "send to india": "send_to_india",
  other: "other",
  misc: "other",
  "personal care": "health",
};

function resolveCategoryMeta(slug?: string | null, name?: string | null): CategoryIconMeta {
  const normalizedSlug = slug?.trim().toLowerCase();
  if (normalizedSlug && ICON_BY_SLUG[normalizedSlug]) {
    return ICON_BY_SLUG[normalizedSlug];
  }
  const normalizedName = name?.trim().toLowerCase();
  if (normalizedName) {
    const mappedSlug = SLUG_BY_NAME[normalizedName];
    if (mappedSlug && ICON_BY_SLUG[mappedSlug]) {
      return ICON_BY_SLUG[mappedSlug];
    }
  }
  return DEFAULT_META;
}

interface CategoryIconProps {
  slug?: string | null;
  name?: string | null;
  /** "badge" wraps icon in a subtle tinted container; "inline" renders bare icon (e.g. filter pills). */
  variant?: "badge" | "inline";
  size?: "sm" | "md";
  className?: string;
}

export function CategoryIcon({
  slug,
  name,
  variant = "badge",
  size = "md",
  className = "",
}: CategoryIconProps) {
  const { icon: Icon, badgeClassName } = resolveCategoryMeta(slug, name);
  const iconSizeClass = size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]";

  if (variant === "inline") {
    return (
      <Icon
        className={`shrink-0 ${iconSizeClass} ${className}`}
        strokeWidth={2}
        aria-hidden="true"
      />
    );
  }

  const badgeSizeClass = size === "sm" ? "h-7 w-7 rounded-lg" : "h-9 w-9 rounded-xl";

  return (
    <span
      className={`flex shrink-0 items-center justify-center ${badgeSizeClass} ${badgeClassName} ${className}`}
      aria-hidden="true"
    >
      <Icon className={iconSizeClass} strokeWidth={2} />
    </span>
  );
}
