import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeRedirectPath } from "@/lib/authRedirect";

const ALLOWED_OTP_TYPES = new Set(["email", "signup", "recovery", "email_change"]);

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const rawNext = searchParams.get("next");
  const fallbackNext = type === "recovery" ? "/auth/reset-password" : "/dashboard";
  const nextPath = sanitizeRedirectPath(rawNext, fallbackNext);

  const redirectWithNoStore = (targetUrl) => {
    const response = NextResponse.redirect(targetUrl);
    response.headers.set("Cache-Control", "no-store, private, max-age=0");
    return response;
  };

  const supabase = await createClient();
  if (!supabase) {
    return redirectWithNoStore(`${origin}/login?error=auth_unconfigured`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return redirectWithNoStore(`${origin}${nextPath}`);
    }
  } else if (tokenHash && type && ALLOWED_OTP_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error) {
      return redirectWithNoStore(`${origin}${nextPath}`);
    }
  }

  return redirectWithNoStore(`${origin}/login?error=auth_link_expired`);
}
