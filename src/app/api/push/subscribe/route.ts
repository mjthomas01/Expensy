import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url("Invalid push endpoint URL.")
    .refine((val) => val.startsWith("https://"), {
      message: "Push endpoint must use HTTPS.",
    }),
  keys: z.object({
    p256dh: z.string().trim().min(1, "Missing p256dh key."),
    auth: z.string().trim().min(1, "Missing auth key."),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().url().optional(),
});

async function countUserSubscriptions(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
): Promise<number> {
  const { count } = await supabase
    .from("push_subscriptions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return count ?? 0;
}

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let bodyJson: unknown;
  try {
    bodyJson = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsed = subscribeSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid subscription." },
      { status: 400 },
    );
  }

  const userAgent = request.headers.get("user-agent")?.slice(0, 300) ?? null;

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      user_agent: userAgent,
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    return NextResponse.json(
      { error: `Could not save push subscription: ${error.message}` },
      { status: 500 },
    );
  }

  const subscriptionCount = await countUserSubscriptions(supabase, user.id);
  return NextResponse.json({ ok: true, subscriptionCount });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isAllowedUserEmail(user.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let bodyJson: unknown = {};
  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      bodyJson = JSON.parse(rawText);
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsed = unsubscribeSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid unsubscribe request." },
      { status: 400 },
    );
  }

  let deleteQuery = supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", user.id);

  if (parsed.data.endpoint) {
    deleteQuery = deleteQuery.eq("endpoint", parsed.data.endpoint);
  }

  const { error } = await deleteQuery;
  if (error) {
    return NextResponse.json(
      { error: `Could not remove push subscription: ${error.message}` },
      { status: 500 },
    );
  }

  const subscriptionCount = await countUserSubscriptions(supabase, user.id);
  return NextResponse.json({ ok: true, subscriptionCount });
}
