import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import { isProtectedWorkspacePath } from "@/lib/authRedirect";
import { isDemoLoginModeEnabled } from "@/lib/demoMode";
import { isSupabaseClientConfigured } from "@/lib/supabase/client";

const DEMO_HIDDEN_AUTH_PATHS = new Set([
  "/login/client",
  "/login/freelancer",
  "/signup",
  "/signup/client",
  "/signup/freelancer",
  "/forgot-password",
]);

export async function updateSession(request) {
  let supabaseResponse = NextResponse.next({ request });
  const { pathname, search } = request.nextUrl;
  const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  // During temporary Public Demo Login Mode, route direct visits to hidden auth forms back to /login.
  // Original pages remain completely untouched and return immediately when DEMO_LOGIN_MODE=false (command 721).
  if (isDemoLoginModeEnabled() && DEMO_HIDDEN_AUTH_PATHS.has(cleanPath)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }

  // Fail closed for protected workspace routes when Supabase env vars are not configured yet.
  if (!isSupabaseClientConfigured()) {
    if (isProtectedWorkspacePath(pathname)) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.search = `?error=auth_unconfigured&next=${encodeURIComponent(pathname + search)}`;
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  // Always create a fresh request-scoped client (never a global singleton).
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
          // Forward Supabase cache-prevention headers (Cache-Control, Expires, Pragma)
          // so CDNs never cache a refreshed session cookie.
          if (headers && typeof headers === "object") {
            Object.entries(headers).forEach(([key, value]) =>
              supabaseResponse.headers.set(key, value)
            );
          }
        },
      },
    }
  );

  // IMPORTANT: Do not run code between createServerClient and supabase.auth.getClaims().
  let isAuthenticated = false;
  let clearStaleAuthCookies = false;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error) {
      const code = String(error.code || "").toLowerCase();
      if (code === "refresh_token_not_found" || code === "invalid_refresh_token") {
        clearStaleAuthCookies = true;
      }
    } else {
      const claims = data?.claims;
      isAuthenticated = Boolean(claims?.sub) && claims?.is_anonymous !== true;
    }
  } catch {
    clearStaleAuthCookies = true;
    isAuthenticated = false;
  }

  const stripStaleCookies = (response) => {
    if (!clearStaleAuthCookies) return;
    request.cookies.getAll().forEach(({ name }) => {
      if (name.startsWith("sb-")) {
        response.cookies.set(name, "", { path: "/", maxAge: 0 });
      }
    });
  };

  if (!isAuthenticated && isProtectedWorkspacePath(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = `?next=${encodeURIComponent(pathname + search)}`;
    const redirectResponse = NextResponse.redirect(loginUrl);
    if (typeof supabaseResponse.headers.getSetCookie === "function") {
      supabaseResponse.headers.getSetCookie().forEach((cookieHeader) => {
        redirectResponse.headers.append("set-cookie", cookieHeader);
      });
    }
    ["cache-control", "expires", "pragma"].forEach((hdr) => {
      const val = supabaseResponse.headers.get(hdr);
      if (val) redirectResponse.headers.set(hdr, val);
    });
    stripStaleCookies(redirectResponse);
    return redirectResponse;
  }

  stripStaleCookies(supabaseResponse);
  return supabaseResponse;
}
