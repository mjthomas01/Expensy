import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BottomNav } from "@/components/layout/BottomNav";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { getPublicVapidKey, isPushConfigured } from "@/lib/push";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CurrencyCode, ThemePreference } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    redirect("/login");
  }

  const [settingsResult, subscriptionsResult] = await Promise.all([
    supabase
      .from("user_settings")
      .select("currency_code, theme_preference")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id),
  ]);

  const currencyCode =
    (settingsResult.data?.currency_code as CurrencyCode | undefined) ?? "EUR";
  const themePreference =
    (settingsResult.data?.theme_preference as ThemePreference | undefined) ??
    "system";

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center gap-2 px-3">
          <Link
            href="/"
            aria-label="Back to Home"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.95]"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <h1 className="font-display text-[20px] font-bold text-[var(--text-primary)]">
            Settings
          </h1>
        </div>
      </header>

      <SettingsClient
        userEmail={user.email ?? ""}
        initialCurrencyCode={currencyCode}
        initialThemePreference={themePreference}
        pushConfigured={isPushConfigured()}
        vapidPublicKey={getPublicVapidKey()}
        initialSubscriptionCount={subscriptionsResult.count ?? 0}
      />

      <BottomNav />
    </div>
  );
}
