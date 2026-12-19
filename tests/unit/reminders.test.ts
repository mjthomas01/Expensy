import { describe, expect, it } from "vitest";
import {
  buildMondayOverdueNotification,
  buildThursdaySalaryNotification,
  evaluateReminderSchedule,
  hasReminderLogForDate,
  selectOverdueOwedToYouItems,
  shouldSendThursdaySalaryReminder,
  type OverdueCandidateItem,
} from "@/lib/reminders";

function makeDebtCandidate(
  overrides: Partial<OverdueCandidateItem> = {},
): OverdueCandidateItem {
  return {
    id: "debt-1",
    personId: "person-1",
    personName: "John",
    direction: "owed_to_you",
    description: "Petrol split",
    date: "2026-11-30",
    remainingCents: 1250,
    daysOutstanding: 15,
    ...overrides,
  };
}

describe("reminders schedule evaluation (Europe/Dublin)", () => {
  it("detects Thursday in GMT (winter)", () => {
    // 2026-12-17 is a Thursday in UTC/GMT
    const result = evaluateReminderSchedule(new Date("2026-12-17T08:30:00Z"));
    expect(result.dateDublin).toBe("2026-12-17");
    expect(result.weekday).toBe(4);
    expect(result.reminderType).toBe("thursday_salary");
  });

  it("detects Monday in IST (summer DST boundary)", () => {
    // 2026-06-21T23:30:00Z is Monday 2026-06-22T00:30:00 IST in Europe/Dublin
    const result = evaluateReminderSchedule(new Date("2026-06-21T23:30:00Z"));
    expect(result.dateDublin).toBe("2026-06-22");
    expect(result.weekday).toBe(1);
    expect(result.reminderType).toBe("monday_overdue_debts");
  });

  it("returns null reminderType on non-Monday / non-Thursday days", () => {
    // 2026-12-19 is a Saturday
    const saturday = evaluateReminderSchedule(new Date("2026-12-19T08:30:00Z"));
    expect(saturday.reminderType).toBeNull();

    // 2026-12-18 is a Friday
    const friday = evaluateReminderSchedule(new Date("2026-12-18T08:30:00Z"));
    expect(friday.reminderType).toBeNull();
  });
});

describe("Thursday salary reminder", () => {
  it("sends only when salary is unlogged and no log was already sent", () => {
    expect(
      shouldSendThursdaySalaryReminder({
        hasSalaryForDate: false,
        alreadySentLog: false,
      }),
    ).toBe(true);

    expect(
      shouldSendThursdaySalaryReminder({
        hasSalaryForDate: true,
        alreadySentLog: false,
      }),
    ).toBe(false);

    expect(
      shouldSendThursdaySalaryReminder({
        hasSalaryForDate: false,
        alreadySentLog: true,
      }),
    ).toBe(false);
  });

  it("never prompts the AIB-to-Revolut transfer as a required step", () => {
    const payload = buildThursdaySalaryNotification("2026-12-17");
    expect(payload.title.toLowerCase()).toContain("thursday");
    expect(payload.body.toLowerCase()).toContain("aib");
    expect(payload.body.toLowerCase()).not.toContain("revolut");
    expect(payload.url).toBe("/?salaryPrompt=1");
    expect(payload.tag).toBe("thursday-salary-2026-12-17");
  });
});

describe("Monday overdue debts reminder", () => {
  it("includes only unpaid owed_to_you items strictly older than 14 days", () => {
    const items: OverdueCandidateItem[] = [
      makeDebtCandidate({ id: "days-14", personName: "Exact14", daysOutstanding: 14 }),
      makeDebtCandidate({ id: "days-15", personName: "Over15", daysOutstanding: 15, remainingCents: 400 }),
      makeDebtCandidate({ id: "days-30", personName: "Over30", daysOutstanding: 30, remainingCents: 2000 }),
      makeDebtCandidate({ id: "paid", personName: "PaidUp", daysOutstanding: 45, remainingCents: 0 }),
      makeDebtCandidate({ id: "you-owe", personName: "MelvinOwes", direction: "you_owe", daysOutstanding: 45, remainingCents: 900 }),
    ];

    const selected = selectOverdueOwedToYouItems(items);
    expect(selected.map((i) => i.id)).toEqual(["days-30", "days-15"]);
  });

  it("returns null when zero items are older than 14 days", () => {
    const payload = buildMondayOverdueNotification(
      [makeDebtCandidate({ daysOutstanding: 14 })],
      "EUR",
      "2026-12-21",
    );
    expect(payload).toBeNull();
  });

  it("formats each person, unpaid amount in selected currency, and exact days", () => {
    const items: OverdueCandidateItem[] = [
      makeDebtCandidate({
        id: "1",
        personName: "John",
        remainingCents: 200,
        daysOutstanding: 21,
      }),
      makeDebtCandidate({
        id: "2",
        personName: "Ayush",
        remainingCents: 1450,
        daysOutstanding: 16,
      }),
    ];

    const eur = buildMondayOverdueNotification(items, "EUR", "2026-12-21");
    expect(eur).not.toBeNull();
    expect(eur?.title).toBe("2 overdue amounts owed to you");
    expect(eur?.body).toContain("John: €2.00 (21 days)");
    expect(eur?.body).toContain("Ayush: €14.50 (16 days)");
    expect(eur?.url).toBe("/owed?tab=owed_to_you");

    const gbp = buildMondayOverdueNotification([items[0]!], "GBP", "2026-12-21");
    expect(gbp?.title).toBe("1 overdue amount owed to you");
    expect(gbp?.body).toBe("John: £2.00 (21 days)");

    const usd = buildMondayOverdueNotification([items[1]!], "USD", "2026-12-21");
    expect(usd?.body).toBe("Ayush: $14.50 (16 days)");
  });

  it("checks reminder log idempotency accurately", () => {
    const logs = [
      { reminder_type: "thursday_salary" as const, reminder_date: "2026-12-17" },
    ];
    expect(hasReminderLogForDate(logs, "thursday_salary", "2026-12-17")).toBe(true);
    expect(hasReminderLogForDate(logs, "thursday_salary", "2026-12-24")).toBe(false);
    expect(hasReminderLogForDate(logs, "monday_overdue_debts", "2026-12-17")).toBe(false);
  });
});
