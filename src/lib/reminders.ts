import { getDublinToday, getWeekday } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type { CurrencyCode, DebtDirection, ReminderType } from "@/types/database";

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface ReminderScheduleEvaluation {
  dateDublin: string;
  weekday: number;
  reminderType: ReminderType | null;
}

export interface OverdueCandidateItem {
  id: string;
  personId: string;
  personName: string;
  direction: DebtDirection;
  description: string;
  date: string;
  remainingCents: number;
  daysOutstanding: number;
}

export interface ReminderLogKey {
  reminder_type: ReminderType;
  reminder_date: string;
}

export const OVERDUE_DEBT_DAYS_THRESHOLD = 14;

/**
 * Evaluates what reminder (if any) applies to the given timestamp in Europe/Dublin.
 * - Thursday (4) -> thursday_salary
 * - Monday (1)   -> monday_overdue_debts
 * - All other days -> null
 */
export function evaluateReminderSchedule(
  now: Date = new Date(),
): ReminderScheduleEvaluation {
  const dateDublin = getDublinToday(now);
  const weekday = getWeekday(dateDublin);

  if (weekday === 4) {
    return { dateDublin, weekday, reminderType: "thursday_salary" };
  }
  if (weekday === 1) {
    return { dateDublin, weekday, reminderType: "monday_overdue_debts" };
  }
  return { dateDublin, weekday, reminderType: null };
}

/**
 * Returns true if the given reminder_type + reminder_date already has a log entry.
 */
export function hasReminderLogForDate(
  logs: readonly ReminderLogKey[],
  reminderType: ReminderType,
  reminderDate: string,
): boolean {
  return logs.some(
    (log) =>
      log.reminder_type === reminderType && log.reminder_date === reminderDate,
  );
}

/**
 * Thursday salary reminder rule:
 * Send ONLY if no salary_entries row exists for that Thursday date AND
 * no thursday_salary reminder log was already recorded for that date.
 */
export function shouldSendThursdaySalaryReminder(params: {
  hasSalaryForDate: boolean;
  alreadySentLog: boolean;
}): boolean {
  return !params.hasSalaryForDate && !params.alreadySentLog;
}

/**
 * Builds the Thursday salary push notification.
 * Strictly NEVER prompts the AIB-to-Revolut transfer as a required step.
 */
export function buildThursdaySalaryNotification(
  dateDublin: string,
): PushNotificationPayload {
  return {
    title: "Thursday payday",
    body: "Tap to log your salary into AIB.",
    url: "/?salaryPrompt=1",
    tag: `thursday-salary-${dateDublin}`,
  };
}

/**
 * Selects unpaid or partially unpaid "owed_to_you" debt items strictly older
 * than 14 days (daysOutstanding > 14), ordered oldest first then largest amount.
 */
export function selectOverdueOwedToYouItems(
  items: readonly OverdueCandidateItem[],
): OverdueCandidateItem[] {
  return items
    .filter(
      (item) =>
        item.direction === "owed_to_you" &&
        item.remainingCents > 0 &&
        item.daysOutstanding > OVERDUE_DEBT_DAYS_THRESHOLD,
    )
    .slice()
    .sort((a, b) => {
      if (b.daysOutstanding !== a.daysOutstanding) {
        return b.daysOutstanding - a.daysOutstanding;
      }
      if (b.remainingCents !== a.remainingCents) {
        return b.remainingCents - a.remainingCents;
      }
      return a.personName.localeCompare(b.personName);
    });
}

/**
 * Builds the Monday overdue debt notification for Melvin only.
 * Returns null when there are zero overdue items (>14 days unpaid).
 * Lists each person, unpaid amount in Melvin's currency, and exact days outstanding.
 * Never contacts friends.
 */
export function buildMondayOverdueNotification(
  overdueItems: readonly OverdueCandidateItem[],
  currencyCode: CurrencyCode,
  dateDublin: string,
): PushNotificationPayload | null {
  const qualified = selectOverdueOwedToYouItems(overdueItems);
  if (qualified.length === 0) {
    return null;
  }

  const lines = qualified.map((item) => {
    const amount = formatCents(item.remainingCents, currencyCode);
    return `${item.personName}: ${amount} (${item.daysOutstanding} days)`;
  });

  // Keep push body readable on iOS lock screens while listing all items when concise.
  const maxLines = 5;
  const shown = lines.slice(0, maxLines);
  const overflowCount = lines.length - shown.length;
  const body =
    overflowCount > 0
      ? `${shown.join("\n")}\n+${overflowCount} more item${overflowCount === 1 ? "" : "s"}`
      : shown.join("\n");

  const title =
    qualified.length === 1
      ? "1 overdue amount owed to you"
      : `${qualified.length} overdue amounts owed to you`;

  return {
    title,
    body,
    url: "/owed?tab=owed_to_you",
    tag: `monday-overdue-${dateDublin}`,
  };
}
