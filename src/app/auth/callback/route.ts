import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedUserEmail } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(`${origin}/login?error=auth_failed`);
  }

  if (!isAllowedUserEmail(data.user.email)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=unauthorized`);
  }

  const { error: bootstrapError } = await supabase.rpc("rpc_bootstrap_user");
  if (bootstrapError) {
    console.error("Bootstrap error after auth callback:", bootstrapError.message);
    return NextResponse.redirect(`${origin}/login?error=bootstrap_failed`);
  }

  return NextResponse.redirect(`${origin}/`);
}
