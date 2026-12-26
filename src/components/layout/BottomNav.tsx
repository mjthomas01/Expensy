"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Home,
  MessageSquare,
  Users,
} from "lucide-react";

const TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/owed", label: "Owed", icon: Users },
  { href: "/summary", label: "Summary", icon: BarChart3 },
  { href: "/chat", label: "Chat", icon: MessageSquare },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const activePath = optimisticHref ?? pathname;

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--nav-bg)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
    >
      <div className="mx-auto grid h-[68px] w-full max-w-[480px] grid-cols-4 items-center gap-1 px-2.5">
        {TABS.map(({ href, label, icon: Icon }) => {
          const isActive =
            href === "/"
              ? activePath === "/"
              : activePath.startsWith(href);

          return (
            <Link
              key={href}
              href={href}
              prefetch={true}
              onClick={() => {
                if (href !== pathname) {
                  setOptimisticHref(href);
                }
              }}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 transition-all duration-150 active:scale-[0.95] ${
                isActive
                  ? "bg-[#201F1F] text-[#CEF62E] shadow-sm dark:bg-[#CEF62E]/12 dark:text-[#CEF62E]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="hidden h-[2px] w-5 rounded-full bg-[#CEF62E] dark:block"
                />
              ) : null}
              <Icon
                className="h-[19px] w-[19px]"
                strokeWidth={isActive ? 2.4 : 1.9}
                aria-hidden="true"
              />
              <span
                className={`text-[11px] leading-tight ${
                  isActive ? "font-semibold" : "font-medium"
                }`}
              >
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
