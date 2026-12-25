"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import PasswordInput from "@/components/auth/PasswordInput";
import PasswordStrengthMeter from "@/components/auth/PasswordStrengthMeter";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import {
  evaluatePasswordStrength,
  mapPasswordUpdateError,
  MIN_PASSWORD_LENGTH,
} from "@/lib/authErrors";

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
        setHasSession(!userError && Boolean(data?.user) && data.user.is_anonymous !== true);
      })
      .catch(() => {
        if (active) setHasSession(false);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!updated) return undefined;
    const timer = window.setTimeout(() => {
      router.replace("/dashboard");
      router.refresh();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [updated, router]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const strength = evaluatePasswordStrength(password);
    if (!strength.ok) {
      setError(strength.message);
      return;
    }
    if (password !== confirmPassword) {
      setError("New password and confirm new password do not match.");
      return;
    }

    if (!isSupabaseClientConfigured()) {
      setError("Authentication is temporarily unavailable. Please try again later.");
      return;
    }
    const supabase = createClient();
    if (!supabase) {
      setError("Authentication is temporarily unavailable. Please try again later.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        const mapped = mapPasswordUpdateError(updateError);
        if (mapped.sessionExpired) {
          setHasSession(false);
        }
        setError(mapped.message);
        return;
      }

      // Best-effort revoke other active sessions after a password change.
      await supabase.auth.signOut({ scope: "others" }).catch(() => {});
      setPassword("");
      setConfirmPassword("");
      setUpdated(true);
    } catch (err) {
      const mapped = mapPasswordUpdateError(err);
      if (mapped.sessionExpired) {
        setHasSession(false);
      }
      setError(mapped.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      eyebrow="[ RECOVERY ] // NEW PASSWORD"
      title="Reset your password"
      description="Choose a strong, unique password for your BriefReady account."
      footer={
        !updated ? (
          <>
            <span>Need a fresh code? </span>
            <Link href="/forgot-password" className="auth-link">
              Restart recovery
            </Link>
          </>
        ) : null
      }
    >
      {checking ? (
        <p className="auth-card__subtitle" role="status">
          Verifying recovery session…
        </p>
      ) : updated ? (
        <div className="auth-form">
          <div className="auth-alert auth-alert--success" role="status" aria-live="polite">
            Your password has been updated successfully. Other active sessions have been signed
            out. Redirecting to your workspace…
          </div>
          <Link href="/dashboard" className="btn btn--primary btn--full">
            Continue to Dashboard
          </Link>
        </div>
      ) : !hasSession ? (
        <div className="auth-form">
          <div className="auth-alert auth-alert--error" role="alert">
            {error ||
              "Your password recovery session is invalid or has expired. Request a new verification code to continue."}
          </div>
          <Link href="/forgot-password" className="btn btn--primary btn--full">
            Request a New Verification Code
          </Link>
          <Link href="/login" className="btn btn--ghost btn--full">
            Back to Sign In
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
            <PasswordInput
              id="reset-password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              className="text-input"
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              aria-describedby="reset-password-strength"
              required
            />
            <PasswordStrengthMeter id="reset-password-strength" password={password} />
          </div>

          <div className="form-group">
            <label htmlFor="reset-confirm" className="form-label">
              Confirm new password
            </label>
            <PasswordInput
              id="reset-confirm"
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
            {submitting && <span className="auth-spinner" aria-hidden="true" />}
            <span>{submitting ? "Updating password…" : "Update Password"}</span>
          </button>
        </form>
      )}
    </AuthCard>
  );
}
