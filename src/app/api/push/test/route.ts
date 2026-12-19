import { NextResponse } from "next/server";
import { isPushConfigured, sendPushNotificationsToUser } from "@/lib/push";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isPushConfigured()) {
    return NextResponse.json(
      {
        error:
          "VAPID keys are not configured yet (NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY).",
      },
      { status: 503 },
    );
  }

  try {
    const result = await sendPushNotificationsToUser(supabase, user.id, {
      title: "Expensy test notification",
      body: "Web Push reminders are working on this device.",
      url: "/settings",
      tag: `expensy-test-${Date.now()}`,
    });

    if (result.totalSubscriptions === 0) {
      return NextResponse.json(
        { error: "No active push subscriptions found for this account." },
        { status: 400 },
      );
    }

    if (result.sentCount === 0) {
      return NextResponse.json(
        {
          error:
            "Notification could not be delivered. Try disabling and re-enabling push notifications on this device.",
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      sentCount: result.sentCount,
      removedExpiredCount: result.removedExpiredCount,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not send test notification.",
      },
      { status: 500 },
    );
  }
}
