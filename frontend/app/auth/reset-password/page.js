"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setChecking(false);
      return;
    }
    const supabase = createClient();
    if (!supabase) {
      setChecking(false);
      return;
    }
    let active = true;
    supabase.auth
      .getUser()
      .then(({ data, error: userError }) => {
        if (!active) return;
        setHasSession(!userError && Boolean(data?.user));
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    setError("");
    setSubmitting(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError("Unable to update password. Please request a fresh reset link and try again.");
        return;
      }

      // Best-effort revoke other active sessions after a password change.
      await supabase.auth.signOut({ scope: "others" }).catch(() => {});
      setUpdated(true);
      setTimeout(() => {
        router.replace("/dashboard");
        router.refresh();
      }, 1200);
    } catch {
      setError("Unable to update password right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Choose a new password"
      description="Enter a strong new password for your BriefReady account."
    >
      {checking ? (
        <p className="auth-card__subtitle">Verifying reset link…</p>
      ) : updated ? (
        <div className="auth-alert auth-alert--success" role="status">
          Password updated successfully. Redirecting to your dashboard…
        </div>
      ) : !hasSession ? (
        <div className="auth-form">
          <div className="auth-alert auth-alert--error" role="alert">
            This password reset link is invalid or has expired. Open reset links in the same
            browser where you requested them.
          </div>
          <Link href="/forgot-password" className="btn btn--primary btn--full">
            Request a New Reset Link
          </Link>
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {error && (
            <div className="auth-alert auth-alert--error" role="alert">
              {error}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="reset-password" className="form-label">
              New password
            </label>
            <input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              className="text-input"
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="reset-confirm" className="form-label">
              Confirm new password
            </label>
            <input
              id="reset-confirm"
              type="password"
              autoComplete="new-password"
              className="text-input"
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <button type="submit" className="btn btn--primary btn--full" disabled={submitting}>
            {submitting ? "Updating password…" : "Update Password"}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
