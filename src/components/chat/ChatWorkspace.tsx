"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, PieChart, Send, Settings, Sparkles } from "lucide-react";
import {
  LoggedExpenseReceiptCard,
  type ChatBalanceSnapshot,
  type ChatReceiptData,
} from "@/components/chat/LoggedExpenseReceiptCard";
import { BottomNav } from "@/components/layout/BottomNav";
import { CURRENCY_SYMBOLS, formatCents } from "@/lib/money";
import type { CurrencyCode } from "@/types/database";

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  text: string;
  receipt?: ChatReceiptData | null;
  summaryRedirect?: boolean;
  isError?: boolean;
}

interface ChatWorkspaceProps {
  currencyCode: CurrencyCode;
  todayDublin: string;
  initialBalances: ChatBalanceSnapshot[];
}

export function ChatWorkspace({
  currencyCode,
  todayDublin,
  initialBalances,
}: ChatWorkspaceProps) {
  const router = useRouter();
  const symbol = CURRENCY_SYMBOLS[currencyCode];

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isSending, setIsSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || isSending) {
        return;
      }

      const userMessage: ChatMessageItem = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "user",
        text: trimmed,
      };

      const historyPayload = messages
        .filter((m) => !m.isError)
        .slice(-10)
        .map((m) => ({
          role: m.role,
          text: m.text,
        }));

      setMessages((prev) => [...prev, userMessage]);
      setInputValue("");
      setIsSending(true);

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            history: historyPayload,
          }),
        });

        const data = (await response.json()) as {
          text?: string;
          receipt?: ChatReceiptData | null;
          summaryRedirect?: boolean;
          error?: string;
        };

        if (!response.ok) {
          throw new Error(
            data.error ?? "Could not reach the assistant. Please try again.",
          );
        }

        const assistantMessage: ChatMessageItem = {
          id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant",
          text: data.text ?? "Done.",
          receipt: data.receipt ?? null,
          summaryRedirect: data.summaryRedirect === true,
        };
        setMessages((prev) => [...prev, assistantMessage]);

        if (data.receipt) {
          router.refresh();
        }
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `error-${Date.now()}`,
            role: "assistant",
            text:
              err instanceof Error
                ? err.message
                : "Something went wrong. Please try again.",
            isError: true,
          },
        ]);
      } finally {
        setIsSending(false);
      }
    },
    [isSending, messages, router],
  );

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void sendMessage(inputValue);
    },
    [inputValue, sendMessage],
  );

  const handleUndo = useCallback(
    async (receipt: ChatReceiptData) => {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.receipt?.id === receipt.id &&
          msg.receipt.entityType === receipt.entityType
            ? {
                ...msg,
                receipt: { ...msg.receipt, undoing: true, undoError: null },
              }
            : msg,
        ),
      );

      try {
        const response = await fetch("/api/chat/undo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entityType: receipt.entityType,
            id: receipt.id,
          }),
        });

        const data = (await response.json()) as {
          error?: string;
          balances?: ChatBalanceSnapshot[];
        };

        if (!response.ok) {
          throw new Error(data.error ?? "Could not undo this entry.");
        }

        setMessages((prev) =>
          prev.map((msg) =>
            msg.receipt?.id === receipt.id &&
            msg.receipt.entityType === receipt.entityType
              ? {
                  ...msg,
                  receipt: {
                    ...msg.receipt,
                    undoing: false,
                    undone: true,
                    undoError: null,
                    balances: data.balances ?? msg.receipt.balances,
                  },
                }
              : msg,
          ),
        );
        router.refresh();
      } catch (err) {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.receipt?.id === receipt.id &&
            msg.receipt.entityType === receipt.entityType
              ? {
                  ...msg,
                  receipt: {
                    ...msg.receipt,
                    undoing: false,
                    undoError:
                      err instanceof Error
                        ? err.message
                        : "Could not undo this entry.",
                  },
                }
              : msg,
          ),
        );
      }
    },
    [router],
  );

  const promptSuggestions = [
    `${symbol}60 petrol from AIB`,
    `Groceries ${symbol}45 from Revolut, split equally with [name]`,
    `Transfer ${symbol}100 from AIB to Revolut`,
    `Someone paid ${symbol}15 for eating out`,
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--header-bg)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-[56px] w-full max-w-[480px] items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-[20px] font-bold text-[var(--text-primary)]">
              Chat
            </h1>
            <span className="rounded-full bg-[var(--accent-secondary-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-secondary)]">
              Gemini Flash
            </span>
          </div>
          <Link
            href="/settings"
            prefetch={true}
            aria-label="Settings"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] active:scale-[0.95]"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-4 pb-[calc(150px+env(safe-area-inset-bottom))] pt-4">
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col gap-4">
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-secondary-bg)] text-[var(--accent-secondary)]">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="font-display mt-3 text-[17px] font-bold text-[var(--text-primary)]">
                Log expenses in plain English
              </h2>
              <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                Entries write straight into your live Expensy database with the
                same exact-cent balance, split, and debt rules. Monthly summaries
                always stay in the{" "}
                <Link
                  href="/summary"
                  className="font-semibold text-[var(--accent-secondary)] underline-offset-2 hover:underline"
                >
                  Summary
                </Link>{" "}
                tab.
              </p>
              <p className="mt-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                Today in Europe/Dublin: {todayDublin}
              </p>
            </section>

            {/* Current balance snapshot */}
            <section className="grid grid-cols-2 gap-2.5">
              {initialBalances.map((account) => (
                <div
                  key={account.accountId}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5"
                >
                  <p className="text-[12px] font-semibold text-[var(--text-secondary)]">
                    {account.name}
                  </p>
                  <p
                    className={`mt-0.5 text-[16px] font-bold tabular-nums ${
                      account.isInitialized && account.balanceCents < 0
                        ? "text-[var(--semantic-danger)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {account.isInitialized
                      ? formatCents(account.balanceCents, currencyCode)
                      : "Not set"}
                  </p>
                </div>
              ))}
            </section>

            <section className="flex flex-col gap-2">
              <p className="text-[13px] font-medium text-[var(--text-secondary)]">
                Example phrasing
              </p>
              {promptSuggestions.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setInputValue(example)}
                  className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-[14px] text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-subtle)] active:scale-[0.98]"
                >
                  <span>{example}</span>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-[var(--accent-secondary)]"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </section>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[#CEF62E] font-medium text-[#201F1F]"
                      : msg.isError
                        ? "border border-[var(--semantic-danger)]/30 bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger)]"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>

                  {msg.summaryRedirect ? (
                    <Link
                      href="/summary"
                      className="mt-2.5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-secondary-bg)] px-4 text-[14px] font-semibold text-[var(--accent-secondary)] transition hover:opacity-90 active:scale-[0.98]"
                    >
                      <PieChart className="h-4 w-4" aria-hidden="true" />
                      Open Summary tab
                    </Link>
                  ) : null}
                </div>

                {msg.receipt ? (
                  <div className="w-full max-w-[96%]">
                    <LoggedExpenseReceiptCard
                      receipt={msg.receipt}
                      currencyCode={currencyCode}
                      onUndo={handleUndo}
                    />
                  </div>
                ) : null}
              </div>
            ))}

            {isSending ? (
              <div className="flex items-start">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-[14px] text-[var(--text-secondary)]">
                  Thinking…
                </div>
              </div>
            ) : null}

            <div ref={bottomRef} />
          </div>
        )}
      </main>

      {/* Composer anchored cleanly above BottomNav */}
      <form
        onSubmit={handleSubmit}
        className="fixed bottom-[calc(68px+env(safe-area-inset-bottom))] left-0 right-0 z-20 border-t border-[var(--border-subtle)] bg-[var(--header-bg)] px-3 py-2.5 backdrop-blur-xl"
      >
        <div className="mx-auto flex w-full max-w-[480px] items-center gap-2">
          <input
            type="text"
            value={inputValue}
            onChange={(event) => setInputValue(event.target.value)}
            placeholder="e.g. €60 petrol from AIB"
            aria-label="Message Expensy assistant"
            autoComplete="off"
            enterKeyHint="send"
            disabled={isSending}
            className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-secondary)] focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isSending || inputValue.trim().length === 0}
            aria-label="Send message"
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-[var(--accent-ink)] transition hover:bg-[var(--accent-primary-hover)] active:scale-[0.95] disabled:opacity-45"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>

      <BottomNav />
    </div>
  );
}
