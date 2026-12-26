"use client";

import { useState } from "react";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import { sanitizeRedirectPath } from "@/lib/authRedirect";

export default function GoogleSignInButton({
  next = "/dashboard",
  label = "Continue with Google",
  onError,
}) {
  const [loading, setLoading] = useState(false);
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true";

  const handleGoogleLogin = async () => {
    if (loading) return;
    if (!googleEnabled) {
      onError?.("Google sign-in is not currently enabled. Please continue with email and password.");
      return;
    }
    if (!isSupabaseClientConfigured()) {
      onError?.("Authentication is temporarily unavailable. Please try again later.");
      return;
    }
    const supabase = createClient();
    if (!supabase) {
      onError?.("Authentication is temporarily unavailable. Please try again later.");
      return;
    }

    setLoading(true);
    onError?.("");

    try {
      const safeNext = sanitizeRedirectPath(next, "/dashboard");
      const secureFlag = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `briefready_oauth_next=${encodeURIComponent(safeNext)}; Path=/; Max-Age=300; SameSite=Lax${secureFlag}`;
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            prompt: "select_account",
          },
        },
      });
      if (error) {
        onError?.("Unable to start Google sign-in right now. Please try again or use email.");
        setLoading(false);
      }
    } catch {
      onError?.("Unable to start Google sign-in right now. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="auth-google-wrap">
      <button
        type="button"
        className="btn btn--secondary btn--full auth-google-btn"
        onClick={handleGoogleLogin}
        disabled={loading || !googleEnabled}
        aria-disabled={loading || !googleEnabled}
        title={googleEnabled ? undefined : "Google OAuth awaits Supabase provider configuration"}
      >
        {loading ? (
          <span className="auth-spinner" aria-hidden="true" />
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
        )}
        <span>{loading ? "Redirecting to Google…" : label}</span>
      </button>
      {!googleEnabled && (
        <p className="auth-google-hint">
          Google Sign-In is awaiting Supabase OAuth configuration.
        </p>
      )}
    </div>
  );
}
