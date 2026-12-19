import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { deriveDebtItemViews } from "@/lib/debts";
import { isPushConfigured, sendPushNotificationsToUser } from "@/lib/push";
import {
  buildMondayOverdueNotification,
  buildThursdaySalaryNotification,
  evaluateReminderSchedule,
  hasReminderLogForDate,
  shouldSendThursdaySalaryReminder,
  type ReminderLogKey,
} from "@/lib/reminders";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAllowedUserEmail } from "@/lib/supabase/env";
import type {
  CurrencyCode,
  DebtItem,
  DebtOffset,
  DebtRepayment,
  Person,
} from "@/types/database";

export const dynamic = "force-dynamic";

function isValidCronAuthorization(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return false;
  }

  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) {
    return false;
  }

  const provided = Buffer.from(header.slice("Bearer ".length).trim(), "utf8");
  const expected = Buffer.from(cronSecret, "utf8");
  if (provided.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(provided, expected);
}

async function resolveOwnerUserId(
  admin: ReturnType<typeof createSupabaseAdminClient>,
): Promise<string | null> {
  const allowedEmail = getAllowedUserEmail();
  const { data, error } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 100,
  });

  if (error || !data?.users) {
    return null;
  }

  const matched = data.users.find(
    (u) => u.email?.trim().toLowerCase() === allowedEmail,
  );
  return matched?.id ?? null;
}

async function runReminders(request: NextRequest) {
  if (!isValidCronAuthorization(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dryRun = request.nextUrl.searchParams.get("dryRun") === "1";
  const schedule = evaluateReminderSchedule(new Date());

  if (!schedule.reminderType) {
    return NextResponse.json({
      status: "skipped_not_reminder_day",
      dateDublin: schedule.dateDublin,
      weekday: schedule.weekday,
      dryRun,
    });
  }

  const admin = createSupabaseAdminClient();
  const ownerId = await resolveOwnerUserId(admin);
  if (!ownerId) {
    return NextResponse.json(
      { error: "Owner user matching ALLOWED_USER_EMAIL was not found." },
      { status: 404 },
    );
  }

  const [settingsRes, existingLogsRes] = await Promise.all([
    admin
      .from("user_settings")
      .select("currency_code")
      .eq("user_id", ownerId)
      .maybeSingle(),
    admin
      .from("reminder_logs")
      .select("reminder_type, reminder_date")
      .eq("user_id", ownerId)
      .eq("reminder_type", schedule.reminderType)
      .eq("reminder_date", schedule.dateDublin),
  ]);

  const currencyCode =
    (settingsRes.data?.currency_code as CurrencyCode | undefined) ?? "EUR";
  const existingLogs = (existingLogsRes.data ?? []) as ReminderLogKey[];
  const alreadySent = hasReminderLogForDate(
    existingLogs,
    schedule.reminderType,
    schedule.dateDublin,
  );

  if (alreadySent) {
    return NextResponse.json({
      status: "skipped_already_sent",
      reminderType: schedule.reminderType,
      dateDublin: schedule.dateDublin,
      dryRun,
    });
  }

  let payload = null;

  if (schedule.reminderType === "thursday_salary") {
    const { data: salaryRows, error: salaryError } = await admin
      .from("salary_entries")
      .select("id")
      .eq("user_id", ownerId)
      .eq("date", schedule.dateDublin)
      .limit(1);

    if (salaryError) {
      return NextResponse.json(
        { error: `Failed to check salary entries: ${salaryError.message}` },
        { status: 500 },
      );
    }

    const hasSalaryForDate = (salaryRows ?? []).length > 0;
    if (
      !shouldSendThursdaySalaryReminder({
        hasSalaryForDate,
        alreadySentLog: alreadySent,
      })
    ) {
      return NextResponse.json({
        status: "skipped_salary_already_logged",
        reminderType: schedule.reminderType,
        dateDublin: schedule.dateDublin,
        dryRun,
      });
    }

    payload = buildThursdaySalaryNotification(schedule.dateDublin);
  } else {
    // monday_overdue_debts: query unpaid/partially unpaid owed_to_you items > 14 days old.
    const [peopleRes, itemsRes, repaymentsRes, offsetsRes] = await Promise.all([
      admin
        .from("people")
        .select("id, user_id, name, created_at")
        .eq("user_id", ownerId),
      admin
        .from("debt_items")
        .select(
          "id, user_id, person_id, direction, source_type, source_id, linked_expense_id, description, date, original_amount_cents, created_at, updated_at",
        )
        .eq("user_id", ownerId)
        .eq("direction", "owed_to_you"),
      admin
        .from("debt_repayments")
        .select(
          "id, user_id, debt_item_id, account_id, amount_cents, repayment_batch_id, paid_at",
        )
        .eq("user_id", ownerId),
      admin
        .from("debt_offsets")
        .select(
          "id, user_id, paid_for_me_expense_id, cleared_debt_item_id, amount_cents, created_at",
        )
        .eq("user_id", ownerId),
    ]);

    if (
      peopleRes.error ||
      itemsRes.error ||
      repaymentsRes.error ||
      offsetsRes.error
    ) {
      return NextResponse.json(
        { error: "Failed to load debt items for Monday reminder check." },
        { status: 500 },
      );
    }

    const itemViews = deriveDebtItemViews(
      (itemsRes.data ?? []) as DebtItem[],
      (peopleRes.data ?? []) as Person[],
      (repaymentsRes.data ?? []) as DebtRepayment[],
      (offsetsRes.data ?? []) as DebtOffset[],
      schedule.dateDublin,
    );

    payload = buildMondayOverdueNotification(
      itemViews.map((v) => ({
        id: v.item.id,
        personId: v.item.person_id,
        personName: v.personName,
        direction: v.item.direction,
        description: v.item.description,
        date: v.item.date,
        remainingCents: v.remainingCents,
        daysOutstanding: v.daysOutstanding,
      })),
      currencyCode,
      schedule.dateDublin,
    );

    if (!payload) {
      return NextResponse.json({
        status: "skipped_no_overdue_debts",
        reminderType: schedule.reminderType,
        dateDublin: schedule.dateDublin,
        dryRun,
      });
    }
  }

  if (dryRun) {
    return NextResponse.json({
      status: "dry_run_would_send",
      reminderType: schedule.reminderType,
      dateDublin: schedule.dateDublin,
      dryRun: true,
      payload,
    });
  }

  if (!isPushConfigured()) {
    return NextResponse.json(
      { error: "Web Push VAPID keys are not configured." },
      { status: 503 },
    );
  }

  // Check for active subscriptions before consuming the idempotency log.
  const { count: subCount } = await admin
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", ownerId);

  if ((subCount ?? 0) === 0) {
    return NextResponse.json({
      status: "skipped_no_subscriptions",
      reminderType: schedule.reminderType,
      dateDublin: schedule.dateDublin,
      dryRun: false,
    });
  }

  // Claim the idempotency slot atomically BEFORE sending so concurrent triggers
  // can never double-send. Roll back the claim if zero notifications deliver.
  const { error: claimError } = await admin.from("reminder_logs").insert({
    user_id: ownerId,
    reminder_type: schedule.reminderType,
    reminder_date: schedule.dateDublin,
  });

  if (claimError) {
    if (claimError.code === "23505") {
      return NextResponse.json({
        status: "skipped_already_sent",
        reminderType: schedule.reminderType,
        dateDublin: schedule.dateDublin,
        dryRun: false,
      });
    }
    return NextResponse.json(
      { error: `Failed to claim reminder log: ${claimError.message}` },
      { status: 500 },
    );
  }

  let sendSummary;
  try {
    sendSummary = await sendPushNotificationsToUser(admin, ownerId, payload);
  } catch (err) {
    await admin
      .from("reminder_logs")
      .delete()
      .eq("user_id", ownerId)
      .eq("reminder_type", schedule.reminderType)
      .eq("reminder_date", schedule.dateDublin);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to deliver push notification.",
      },
      { status: 500 },
    );
  }

  if (sendSummary.sentCount === 0) {
    await admin
      .from("reminder_logs")
      .delete()
      .eq("user_id", ownerId)
      .eq("reminder_type", schedule.reminderType)
      .eq("reminder_date", schedule.dateDublin);
  }

  return NextResponse.json({
    status: sendSummary.sentCount > 0 ? "sent" : "failed_all_deliveries",
    reminderType: schedule.reminderType,
    dateDublin: schedule.dateDublin,
    sendSummary,
    payload,
  });
}

export async function GET(request: NextRequest) {
  return runReminders(request);
}

export async function POST(request: NextRequest) {
  return runReminders(request);
}
