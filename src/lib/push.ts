import type { SupabaseClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import type { PushNotificationPayload } from "@/lib/reminders";
import { getAllowedUserEmail } from "@/lib/supabase/env";

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SendPushSummary {
  totalSubscriptions: number;
  sentCount: number;
  failedCount: number;
  removedExpiredCount: number;
}

export function getPublicVapidKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function getPrivateVapidKey(): string | null {
  if (typeof window !== "undefined") {
    throw new Error("VAPID_PRIVATE_KEY must never be accessed in the browser.");
  }
  const key = process.env.VAPID_PRIVATE_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export function isPushConfigured(): boolean {
  return Boolean(getPublicVapidKey() && getPrivateVapidKey());
}

function configureWebPush(): boolean {
  const publicKey = getPublicVapidKey();
  const privateKey = getPrivateVapidKey();
  if (!publicKey || !privateKey) {
    return false;
  }
  const subjectEmail = getAllowedUserEmail();
  webpush.setVapidDetails(`mailto:${subjectEmail}`, publicKey, privateKey);
  return true;
}

function getStatusCode(error: unknown): number | null {
  if (
    error &&
    typeof error === "object" &&
    "statusCode" in error &&
    typeof (error as { statusCode?: unknown }).statusCode === "number"
  ) {
    return (error as { statusCode: number }).statusCode;
  }
  return null;
}

/**
 * Sends a Web Push notification payload to all saved subscriptions for a user,
 * automatically removing expired (404/410) subscriptions.
 */
export async function sendPushNotificationsToUser(
  supabase: SupabaseClient,
  userId: string,
  payload: PushNotificationPayload,
): Promise<SendPushSummary> {
  if (!configureWebPush()) {
    throw new Error(
      "Web Push is not configured. Set NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.",
    );
  }

  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId);

  if (error) {
    throw new Error(`Failed to load push subscriptions: ${error.message}`);
  }

  const subscriptions = (data ?? []) as StoredPushSubscription[];
  if (subscriptions.length === 0) {
    return {
      totalSubscriptions: 0,
      sentCount: 0,
      failedCount: 0,
      removedExpiredCount: 0,
    };
  }

  const body = JSON.stringify(payload);
  let sentCount = 0;
  let failedCount = 0;
  const expiredIds: string[] = [];

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        body,
        { TTL: 60 * 60 * 12 },
      );
      sentCount += 1;
    } catch (err) {
      failedCount += 1;
      const status = getStatusCode(err);
      if (status === 404 || status === 410) {
        expiredIds.push(sub.id);
      }
    }
  }

  let removedExpiredCount = 0;
  if (expiredIds.length > 0) {
    const { error: deleteError } = await supabase
      .from("push_subscriptions")
      .delete()
      .eq("user_id", userId)
      .in("id", expiredIds);

    if (!deleteError) {
      removedExpiredCount = expiredIds.length;
    }
  }

  return {
    totalSubscriptions: subscriptions.length,
    sentCount,
    failedCount,
    removedExpiredCount,
  };
}
