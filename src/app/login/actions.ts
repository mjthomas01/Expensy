"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedUserEmail } from "@/lib/supabase/env";
import { loginSchema } from "@/lib/validators";

export interface LoginActionState {
  error: string | null;
}

export async function signInWithPassword(
  _prevState: LoginActionState,
  formData: FormData,
): Promise<LoginActionState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return { error: firstIssue?.message ?? "Please check your login details." };
  }

  const { email, password } = parsed.data;

  // Enforce single-user access before calling Supabase Auth.
  // Return a generic message so unauthorized probes do not learn which email is allowed.
  if (!isAllowedUserEmail(email)) {
    return { error: "Invalid email or password." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.toLowerCase(),
    password,
  });

  if (error || !data.user) {
    return { error: "Invalid email or password." };
  }

  if (!isAllowedUserEmail(data.user.email)) {
    await supabase.auth.signOut();
    return { error: "Access is restricted to the account owner." };
  }

  const { error: bootstrapError } = await supabase.rpc("rpc_bootstrap_user");
  if (bootstrapError) {
    console.error("Bootstrap RPC error during login:", bootstrapError.message);
  }

  revalidatePath("/", "layout");
  redirect("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}
