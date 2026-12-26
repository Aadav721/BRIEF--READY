import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeRedirectPath } from "@/lib/authRedirect";
import { mapOAuthCallbackError } from "@/lib/authErrors";

const ALLOWED_OTP_TYPES = new Set(["email", "signup", "recovery", "email_change"]);
const OAUTH_NEXT_COOKIE = "briefready_oauth_next";

function readCookieValue(request, cookieName) {
  const cookieHeader = request.headers.get("cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === cookieName) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function resolveLoginReturnPath(nextPath) {
  if (typeof nextPath === "string") {
    if (nextPath.includes("intent=client")) return "/login/client";
    if (nextPath.includes("intent=freelancer")) return "/login/freelancer";
  }
  return "/login";
}

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const rawNext = searchParams.get("next") || readCookieValue(request, OAUTH_NEXT_COOKIE);
  const rawError = searchParams.get("error");
  const rawErrorCode = searchParams.get("error_code");
  const fallbackNext = type === "recovery" ? "/auth/reset-password" : "/dashboard";
  const nextPath = sanitizeRedirectPath(rawNext, fallbackNext);
  const loginReturnPath = resolveLoginReturnPath(nextPath);

  const redirectWithNoStore = (targetUrl) => {
    const response = NextResponse.redirect(targetUrl);
    response.headers.set("Cache-Control", "no-store, private, max-age=0");
    response.cookies.set(OAUTH_NEXT_COOKIE, "", {
      path: "/",
      maxAge: 0,
      sameSite: "lax",
    });
    return response;
  };

  if (rawError || rawErrorCode) {
    const safeErrorKey = mapOAuthCallbackError(rawError, rawErrorCode);
    return redirectWithNoStore(`${origin}${loginReturnPath}?error=${encodeURIComponent(safeErrorKey)}`);
  }

  const supabase = await createClient();
  if (!supabase) {
    return redirectWithNoStore(`${origin}${loginReturnPath}?error=auth_unconfigured`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return redirectWithNoStore(`${origin}${nextPath}`);
    }
    const safeErrorKey = mapOAuthCallbackError(error.message, error.code);
    return redirectWithNoStore(`${origin}${loginReturnPath}?error=${encodeURIComponent(safeErrorKey)}`);
  }

  if (tokenHash && type && ALLOWED_OTP_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error) {
      return redirectWithNoStore(`${origin}${nextPath}`);
    }
  }

  return redirectWithNoStore(`${origin}${loginReturnPath}?error=auth_link_expired`);
}
