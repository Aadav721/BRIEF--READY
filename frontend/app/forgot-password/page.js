"use client";

import { useState } from "react";
import Link from "next/link";
import AuthCard from "@/components/auth/AuthCard";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (!isSupabaseClientConfigured()) {
      setError(
        "Supabase Auth is not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in frontend/.env.local."
      );
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    setError("");
    setSubmitting(true);

    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`;
      await supabase.auth.resetPasswordForEmail(trimmedEmail, { redirectTo });
      // Non-enumerating confirmation regardless of whether the email exists.
      setSent(true);
    } catch {
      setSent(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Reset your password"
      description="Enter the email address for your BriefReady account and we'll send a reset link."
      footer={
        <>
          <span>Remembered it? </span>
          <Link href="/login" className="auth-link">
            Back to Sign In
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="auth-alert auth-alert--success" role="status">
          If an account exists for that email address, a password reset link has been sent. Open
          the link in this same browser to choose a new password.
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {error && (
            <div className="auth-alert auth-alert--error" role="alert">
              {error}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="forgot-email" className="form-label">
              Email address
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              className="text-input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <button type="submit" className="btn btn--primary btn--full" disabled={submitting}>
            {submitting ? "Sending link…" : "Send Reset Link"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
