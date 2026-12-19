export function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) {
    throw new Error("Missing environment variable: NEXT_PUBLIC_SUPABASE_URL");
  }
  return url;
}

export function getSupabasePublishableKey(): string {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key) {
    throw new Error(
      "Missing environment variable: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    );
  }
  return key;
}

export function getSupabaseSecretKey(): string {
  if (typeof window !== "undefined") {
    throw new Error("SUPABASE_SECRET_KEY must never be accessed in the browser.");
  }
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) {
    throw new Error("Missing environment variable: SUPABASE_SECRET_KEY");
  }
  return key;
}

export function getAllowedUserEmail(): string {
  const email = process.env.ALLOWED_USER_EMAIL;
  if (!email) {
    throw new Error("Missing environment variable: ALLOWED_USER_EMAIL");
  }
  return email.trim().toLowerCase();
}

export function isAllowedUserEmail(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }
  return email.trim().toLowerCase() === getAllowedUserEmail();
}
