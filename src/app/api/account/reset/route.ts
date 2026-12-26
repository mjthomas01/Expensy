import { NextResponse, type NextRequest } from "next/server";
import { RESET_DELETE_ORDER, resetAccountSchema } from "@/lib/account-reset";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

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

  const parsed = resetAccountSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Type RESET exactly to confirm resetting your data.",
      },
      { status: 400 },
    );
  }

  // Delete strictly the authenticated user's activity rows in FK-safe order.
  // Auth login, `user_settings`, and `push_subscriptions` stay intact.
  for (const table of RESET_DELETE_ORDER) {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq("user_id", user.id);

    if (error) {
      const mapped = mapSupabaseError(
        error,
        `Could not clear ${table.replaceAll("_", " ")}.`,
      );
      return NextResponse.json({ error: mapped.message }, { status: 500 });
    }
  }

  // Re-seed the 14 default categories (€830 plan) and uninitialized AIB/Revolut accounts.
  const { error: bootstrapError } = await supabase.rpc("rpc_bootstrap_user");
  if (bootstrapError) {
    const mapped = mapSupabaseError(
      bootstrapError,
      "Data was cleared, but default categories could not be restored.",
    );
    return NextResponse.json({ error: mapped.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
