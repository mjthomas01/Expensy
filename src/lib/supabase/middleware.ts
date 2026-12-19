import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  getSupabasePublishableKey,
  getSupabaseUrl,
  isAllowedUserEmail,
} from "./env";

const PUBLIC_PATHS = new Set(["/login", "/auth/callback"]);
const CRON_API_PATHS = new Set(["/api/cron/reminders"]);

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Cron routes authenticate strictly via Authorization: Bearer ${CRON_SECRET}
  // inside the Route Handler itself (no browser session cookie).
  if (CRON_API_PATHS.has(pathname)) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    getSupabaseUrl(),
    getSupabasePublishableKey(),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: { name: string; value: string; options: CookieOptions }[],
        ) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({
            request,
          });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublicPath = PUBLIC_PATHS.has(pathname);
  const isApiPath = pathname.startsWith("/api/");

  if (user && !isAllowedUserEmail(user.email)) {
    await supabase.auth.signOut();
    if (isApiPath) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("error", "unauthorized");
    return NextResponse.redirect(redirectUrl);
  }

  if (!user && !isPublicPath) {
    if (isApiPath) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/login";
    return NextResponse.redirect(redirectUrl);
  }

  if (user && pathname === "/login") {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/";
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}
