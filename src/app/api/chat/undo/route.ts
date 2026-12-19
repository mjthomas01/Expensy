import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { fetchDerivedAccounts } from "@/lib/queries/accounts";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { mapSupabaseError } from "@/lib/supabase/errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const undoRequestSchema = z.object({
  entityType: z.enum(["expense", "petrol_split", "salary", "transfer"]),
  id: z.string().uuid("Invalid entry ID."),
});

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

  const parsed = undoRequestSchema.safeParse(bodyJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid undo request." },
      { status: 400 },
    );
  }

  const { entityType, id } = parsed.data;
  let error = null;

  if (entityType === "expense") {
    const res = await supabase.rpc("rpc_delete_expense", { p_expense_id: id });
    error = res.error;
  } else if (entityType === "petrol_split") {
    const res = await supabase.rpc("rpc_delete_petrol_split", {
      p_petrol_split_id: id,
    });
    error = res.error;
  } else if (entityType === "salary") {
    const res = await supabase.rpc("rpc_delete_salary", { p_salary_id: id });
    error = res.error;
  } else {
    const res = await supabase.rpc("rpc_delete_transfer", {
      p_transfer_id: id,
    });
    error = res.error;
  }

  if (error) {
    const mapped = mapSupabaseError(error, "Could not undo this entry.");
    return NextResponse.json({ error: mapped.message }, { status: 400 });
  }

  const freshAccounts = await fetchDerivedAccounts(supabase, user.id);
  const balances = freshAccounts.accounts.map((item) => ({
    accountId: item.account.id,
    name: item.account.name,
    isInitialized: item.account.is_initialized,
    balanceCents: item.balance_cents,
  }));

  return NextResponse.json({ ok: true, balances });
}
