"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronRight,
  LogOut,
  Monitor,
  Moon,
  Send,
  Share,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Trash2,
} from "lucide-react";
import { signOut } from "@/app/login/actions";
import { ResetDataModal } from "@/components/settings/ResetDataModal";
import { useTheme } from "@/components/theme/ThemeProvider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { CurrencyCode, ThemePreference } from "@/types/database";

interface SettingsClientProps {
  userEmail: string;
  initialCurrencyCode: CurrencyCode;
  initialThemePreference: ThemePreference;
  pushConfigured: boolean;
  vapidPublicKey: string | null;
  initialSubscriptionCount: number;
}

const CURRENCY_OPTIONS: { code: CurrencyCode; symbol: string; label: string }[] = [
  { code: "EUR", symbol: "€", label: "EUR" },
  { code: "GBP", symbol: "£", label: "GBP" },
  { code: "USD", symbol: "$", label: "USD" },
];

const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  icon: typeof Monitor;
}[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll("-", "+").replaceAll("_", "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

interface PushEnvironment {
  checked: boolean;
  isSupported: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  permission: NotificationPermission | "unsupported";
}

export function SettingsClient({
  userEmail,
  initialCurrencyCode,
  initialThemePreference,
  pushConfigured,
  vapidPublicKey,
  initialSubscriptionCount,
}: SettingsClientProps) {
  const router = useRouter();
  const { preference: activeTheme, setPreference } = useTheme();

  const [currencyCode, setCurrencyCode] =
    useState<CurrencyCode>(initialCurrencyCode);
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [currencyStatus, setCurrencyStatus] = useState<string | null>(null);
  const [currencyError, setCurrencyError] = useState<string | null>(null);

  const [savingTheme, setSavingTheme] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);

  const [pushEnv, setPushEnv] = useState<PushEnvironment>({
    checked: false,
    isSupported: false,
    isIOS: false,
    isStandalone: false,
    permission: "unsupported",
  });
  const [isSubscribed, setIsSubscribed] = useState(initialSubscriptionCount > 0);
  const [subscriptionCount, setSubscriptionCount] = useState(
    initialSubscriptionCount,
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);

  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  // Sync DB theme preference into ThemeProvider on initial load.
  useEffect(() => {
    if (initialThemePreference && initialThemePreference !== activeTheme) {
      setPreference(initialThemePreference);
    }
    // Intentionally run once on mount with server-loaded DB preference.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const ua = window.navigator.userAgent || "";
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === "MacIntel" &&
        window.navigator.maxTouchPoints > 1);
    const navWithStandalone = window.navigator as Navigator & {
      standalone?: boolean;
    };
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      navWithStandalone.standalone === true;
    const isSupported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;

    setPushEnv({
      checked: true,
      isSupported,
      isIOS,
      isStandalone,
      permission: isSupported ? Notification.permission : "unsupported",
    });

    if (isSupported) {
      navigator.serviceWorker
        .getRegistration("/sw.js")
        .then(async (registration) => {
          if (!registration) {
            return;
          }
          const sub = await registration.pushManager.getSubscription();
          if (sub) {
            setIsSubscribed(true);
          }
        })
        .catch(() => {
          // Non-fatal: keep server-loaded subscription status.
        });
    }
  }, []);

  const handleCurrencyChange = useCallback(
    async (next: CurrencyCode) => {
      if (next === currencyCode || savingCurrency) {
        return;
      }
      const previous = currencyCode;
      setCurrencyCode(next);
      setCurrencyError(null);
      setCurrencyStatus(null);
      setSavingCurrency(true);

      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          throw new Error("Please sign in again.");
        }
        const { error } = await supabase
          .from("user_settings")
          .update({ currency_code: next })
          .eq("user_id", user.id);

        if (error) {
          throw new Error(error.message);
        }
        setCurrencyStatus(`Display currency updated to ${next}.`);
        router.refresh();
      } catch (err) {
        setCurrencyCode(previous);
        setCurrencyError(
          err instanceof Error
            ? err.message
            : "Could not update display currency.",
        );
      } finally {
        setSavingCurrency(false);
      }
    },
    [currencyCode, savingCurrency, router],
  );

  const handleThemeChange = useCallback(
    async (next: ThemePreference) => {
      if (savingTheme) {
        return;
      }
      const previous = activeTheme;
      setPreference(next);
      setThemeError(null);
      setSavingTheme(true);

      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) {
          throw new Error("Please sign in again.");
        }
        const { error } = await supabase
          .from("user_settings")
          .update({ theme_preference: next })
          .eq("user_id", user.id);

        if (error) {
          throw new Error(error.message);
        }
        router.refresh();
      } catch (err) {
        setPreference(previous);
        setThemeError(
          err instanceof Error ? err.message : "Could not save theme.",
        );
      } finally {
        setSavingTheme(false);
      }
    },
    [activeTheme, savingTheme, setPreference, router],
  );

  const handleEnablePush = useCallback(async () => {
    setPushError(null);
    setPushMessage(null);

    if (!pushConfigured || !vapidPublicKey) {
      setPushError(
        "Push keys are not configured yet on the server (NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).",
      );
      return;
    }

    if (!pushEnv.isSupported) {
      setPushError(
        pushEnv.isIOS && !pushEnv.isStandalone
          ? "On iPhone, add Expensy to your Home Screen first (iOS 16.4+), then open it from there to enable notifications."
          : "Web Push notifications are not supported in this browser.",
      );
      return;
    }

    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      setPushEnv((prev) => ({ ...prev, permission }));

      if (permission !== "granted") {
        setPushError(
          "Notification permission was denied. Enable notifications for Expensy in iOS Settings.",
        );
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Browser returned an incomplete push subscription.");
      }

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
        }),
      });

      const body = (await response.json()) as {
        error?: string;
        subscriptionCount?: number;
      };
      if (!response.ok) {
        throw new Error(body.error ?? "Failed to save push subscription.");
      }

      setIsSubscribed(true);
      setSubscriptionCount(body.subscriptionCount ?? 1);
      setPushMessage(
        "Push reminders enabled for Thursday salary checks and Monday >14-day overdue checks.",
      );
      router.refresh();
    } catch (err) {
      setPushError(
        err instanceof Error ? err.message : "Could not enable push reminders.",
      );
    } finally {
      setPushBusy(false);
    }
  }, [pushConfigured, vapidPublicKey, pushEnv, router]);

  const handleDisablePush = useCallback(async () => {
    setPushError(null);
    setPushMessage(null);
    setPushBusy(true);

    try {
      let endpoint: string | undefined;
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration("/sw.js");
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
          endpoint = subscription.endpoint;
          await subscription.unsubscribe();
        }
      }

      const response = await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(endpoint ? { endpoint } : {}),
      });

      const body = (await response.json()) as {
        error?: string;
        subscriptionCount?: number;
      };
      if (!response.ok) {
        throw new Error(body.error ?? "Failed to disable push reminders.");
      }

      const remaining = body.subscriptionCount ?? 0;
      setSubscriptionCount(remaining);
      setIsSubscribed(remaining > 0);
      setPushMessage("Push reminders disabled for this device.");
      router.refresh();
    } catch (err) {
      setPushError(
        err instanceof Error ? err.message : "Could not disable push reminders.",
      );
    } finally {
      setPushBusy(false);
    }
  }, [router]);

  const handleSendTest = useCallback(async () => {
    setPushError(null);
    setPushMessage(null);
    setTestBusy(true);

    try {
      const response = await fetch("/api/push/test", { method: "POST" });
      const body = (await response.json()) as {
        error?: string;
        sentCount?: number;
      };
      if (!response.ok) {
        throw new Error(body.error ?? "Could not send test notification.");
      }
      setPushMessage(
        `Test notification sent to ${body.sentCount ?? 1} device${(body.sentCount ?? 1) === 1 ? "" : "s"}.`,
      );
    } catch (err) {
      setPushError(
        err instanceof Error ? err.message : "Could not send test notification.",
      );
    } finally {
      setTestBusy(false);
    }
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-col gap-4 px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-4">
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <p className="text-[13px] font-medium text-[var(--text-secondary)]">
          Signed in as
        </p>
        <p className="mt-1 truncate text-[16px] font-semibold text-[var(--text-primary)]">
          {userEmail}
        </p>
      </section>

      {/* Currency Selector */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
              Display currency
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
              Changes the symbol across Expensy (no conversion math).
            </p>
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label="Display currency"
          className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-surface-subtle)] p-1"
        >
          {CURRENCY_OPTIONS.map((option) => {
            const active = currencyCode === option.code;
            return (
              <button
                key={option.code}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={savingCurrency}
                onClick={() => void handleCurrencyChange(option.code)}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-[15px] font-semibold tabular-nums transition ${
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{option.symbol}</span>
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>

        {currencyStatus ? (
          <p className="mt-2.5 text-[13px] font-medium text-[var(--semantic-positive)]">
            {currencyStatus}
          </p>
        ) : null}
        {currencyError ? (
          <p className="mt-2.5 text-[13px] font-medium text-[var(--semantic-danger)]">
            {currencyError}
          </p>
        ) : null}
      </section>

      {/* Theme Selector */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
          Appearance
        </h2>
        <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
          Follows your iPhone setting or choose Light / Dark mode.
        </p>

        <div
          role="radiogroup"
          aria-label="Appearance"
          className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[var(--bg-surface-subtle)] p-1"
        >
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
            const active = activeTheme === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={savingTheme}
                onClick={() => void handleThemeChange(value)}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-[14px] font-semibold transition ${
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {themeError ? (
          <p className="mt-2.5 text-[13px] font-medium text-[var(--semantic-danger)]">
            {themeError}
          </p>
        ) : null}
      </section>

      {/* Quick link to Edit Monthly Plan */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <Link
          href="/?editPlan=1"
          className="flex min-h-[56px] items-center justify-between px-4 py-3 transition hover:bg-[var(--bg-surface-subtle)]"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[var(--accent-text)]">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                Edit monthly plan
              </p>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Update category targets or add a category
              </p>
            </div>
          </div>
          <ChevronRight
            className="h-5 w-5 text-[var(--text-muted)]"
            aria-hidden="true"
          />
        </Link>
      </section>

      {/* iOS Push Notifications Card */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                isSubscribed
                  ? "bg-[var(--semantic-positive-bg)] text-[var(--semantic-positive)]"
                  : "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              {isSubscribed ? (
                <Bell className="h-4 w-4" aria-hidden="true" />
              ) : (
                <BellOff className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                iOS Push Notifications
              </h2>
              <p className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                {isSubscribed
                  ? `Active (${subscriptionCount} device${subscriptionCount === 1 ? "" : "s"})`
                  : "Off"}
              </p>
            </div>
          </div>
        </div>

        <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          Reminders run in <span className="font-medium text-[var(--text-primary)]">Europe/Dublin</span>:
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          <li>
            <span className="font-medium text-[var(--text-primary)]">Thursday morning:</span>{" "}
            salary reminder only if that Thursday&apos;s salary is not logged yet.
          </li>
          <li>
            <span className="font-medium text-[var(--text-primary)]">Monday morning:</span>{" "}
            alerts you only if someone has owed you money for over 14 days.
          </li>
          <li>No monthly summaries are sent via push or chat.</li>
        </ul>

        {/* Home Screen status check & iOS 16.4+ guidance */}
        <div className="mt-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
            {pushEnv.checked && pushEnv.isStandalone ? (
              <CheckCircle2
                className="h-4 w-4 text-[var(--semantic-positive)]"
                aria-hidden="true"
              />
            ) : (
              <Smartphone
                className="h-4 w-4 text-[var(--accent-secondary)]"
                aria-hidden="true"
              />
            )}
            <span>
              {pushEnv.checked && pushEnv.isStandalone
                ? "Running from Home Screen"
                : "iOS 16.4+ Home Screen setup"}
            </span>
          </div>

          {!pushEnv.isStandalone ? (
            <ol className="mt-2 space-y-1.5 text-[13px] leading-snug text-[var(--text-secondary)]">
              <li className="flex items-start gap-2">
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  1.
                </span>
                <span>
                  Open Expensy in <span className="font-medium">Safari</span> on iPhone.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  2.
                </span>
                <span className="inline-flex flex-wrap items-center gap-1">
                  Tap Share
                  <Share className="inline h-3.5 w-3.5" aria-hidden="true" />
                  then <span className="font-medium">&ldquo;Add to Home Screen&rdquo;</span>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  3.
                </span>
                <span>Launch Expensy from your Home Screen icon and enable push below.</span>
              </li>
            </ol>
          ) : (
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              Permission status:{" "}
              <span className="font-medium capitalize text-[var(--text-primary)]">
                {pushEnv.permission}
              </span>
            </p>
          )}
        </div>

        {!pushConfigured ? (
          <p className="mt-3 rounded-xl bg-[var(--semantic-warning-bg)] px-3 py-2 text-[13px] text-[var(--semantic-warning)]">
            VAPID keys are not configured in this environment yet. Once deployed with{" "}
            <code className="font-mono text-[12px]">NEXT_PUBLIC_VAPID_PUBLIC_KEY</code>{" "}
            and <code className="font-mono text-[12px]">VAPID_PRIVATE_KEY</code>, you
            can enable push here.
          </p>
        ) : null}

        <div className="mt-3.5 flex flex-col gap-2.5">
          {isSubscribed ? (
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleDisablePush()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-[15px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] disabled:opacity-60"
            >
              <BellOff className="h-4 w-4" aria-hidden="true" />
              {pushBusy ? "Disabling…" : "Disable push notifications"}
            </button>
          ) : (
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleEnablePush()}
              className="font-display flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-[15px] font-bold text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.98] disabled:opacity-60"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {pushBusy ? "Enabling…" : "Enable push notifications"}
            </button>
          )}

          <button
            type="button"
            disabled={testBusy || !isSubscribed || !pushConfigured}
            onClick={() => void handleSendTest()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 text-[15px] font-semibold text-[var(--text-primary)] transition hover:opacity-90 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {testBusy ? "Sending test…" : "Send test notification"}
          </button>
        </div>

        {pushMessage ? (
          <p className="mt-2.5 text-[13px] font-medium text-[var(--semantic-positive)]">
            {pushMessage}
          </p>
        ) : null}
        {pushError ? (
          <p className="mt-2.5 text-[13px] font-medium text-[var(--semantic-danger)]">
            {pushError}
          </p>
        ) : null}
      </section>

      <form action={signOut}>
        <button
          type="submit"
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-[15px] font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.99]"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </button>
      </form>

      {/* Danger zone */}
      <section
        aria-label="Danger zone"
        className="rounded-2xl border border-[var(--semantic-danger)]/30 bg-[var(--bg-surface)] p-4"
      >
        <div className="flex items-center gap-2">
          <AlertTriangle
            className="h-4 w-4 shrink-0 text-[var(--semantic-danger)]"
            aria-hidden="true"
          />
          <h2 className="font-display text-[16px] font-bold text-[var(--semantic-danger)]">
            Danger zone
          </h2>
        </div>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          Clears all expenses, splits, petrol splits, debts, repayments, salary,
          transfers, hidden savings, goals, balances, and custom categories,
          then restores the 14 default categories (€830 plan). Your login,
          currency, theme, and iOS push notifications stay intact.
        </p>

        {resetNotice ? (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--semantic-positive-bg)] px-3 py-2.5 text-[13px] font-semibold text-[var(--semantic-positive)]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{resetNotice}</span>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => setIsResetModalOpen(true)}
          className="mt-3.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--semantic-danger)]/45 bg-[var(--semantic-danger-bg)]/50 px-4 text-[15px] font-semibold text-[var(--semantic-danger)] transition hover:bg-[var(--semantic-danger-bg)] active:scale-[0.98]"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Reset all data
        </button>
      </section>

      <ResetDataModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onResetComplete={() => {
          setIsResetModalOpen(false);
          setResetNotice("All data erased. Returning to Home…");
          router.push("/");
          router.refresh();
        }}
      />
    </main>
  );
}
