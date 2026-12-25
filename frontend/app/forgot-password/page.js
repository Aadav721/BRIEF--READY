"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import {
  isValidEmailFormat,
  mapRecoverySendError,
  mapVerifyOtpError,
  MAX_OTP_ATTEMPTS,
  normalizeOtpCode,
  RESEND_COOLDOWN_SECONDS,
  validateOtpCode,
} from "@/lib/authErrors";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState("email"); // "email" | "verify"
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);

  const attemptsLocked = attempts >= MAX_OTP_ATTEMPTS;

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const sendRecoveryEmail = async (targetEmail, { isResend = false } = {}) => {
    if (!isSupabaseClientConfigured()) {
      setError("Authentication is temporarily unavailable. Please try again later.");
      return false;
    }
    const supabase = createClient();
    if (!supabase) {
      setError("Authentication is temporarily unavailable. Please try again later.");
      return false;
    }

    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/reset-password")}`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo,
      });

      if (resetError) {
        const mapped = mapRecoverySendError(resetError);
        if (!mapped.shouldAdvanceToOtp) {
          setError(mapped.message);
          return false;
        }
      }

      setSubmittedEmail(targetEmail);
      setStep("verify");
      setAttempts(0);
      setOtpCode("");
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setError("");
      setNotice(
        isResend
          ? "If an account exists for that email address, a fresh verification code has been sent. Check your inbox and Spam/Promotions folder."
          : "If an account exists for that email address, a verification code has been sent. Check your inbox and Spam/Promotions folder."
      );
      return true;
    } catch (err) {
      const mapped = mapRecoverySendError(err);
      if (!mapped.shouldAdvanceToOtp) {
        setError(mapped.message);
        return false;
      }
      setSubmittedEmail(targetEmail);
      setStep("verify");
      setAttempts(0);
      setOtpCode("");
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setError("");
      setNotice(
        "If an account exists for that email address, a verification code has been sent. Check your inbox and Spam/Promotions folder."
      );
      return true;
    }
  };

  const handleRequestCode = async (event) => {
    event.preventDefault();
    if (sending) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isValidEmailFormat(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setError("");
    setNotice("");
    setSending(true);
    try {
      await sendRecoveryEmail(trimmedEmail, { isResend: false });
    } finally {
      setSending(false);
    }
  };

  const handleResendCode = async () => {
    if (resending || verifying || cooldown > 0 || !submittedEmail) return;
    setError("");
    setNotice("");
    setResending(true);
    try {
      await sendRecoveryEmail(submittedEmail, { isResend: true });
    } finally {
      setResending(false);
    }
  };

  const handleVerifyCode = async (event) => {
    event.preventDefault();
    if (verifying || attemptsLocked) return;

    const validation = validateOtpCode(otpCode);
    if (!validation.ok) {
      setError(validation.message);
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
    setNotice("");
    setVerifying(true);

    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: submittedEmail,
        token: validation.code,
        type: "recovery",
      });

      if (verifyError || !data?.session) {
        const mapped = mapVerifyOtpError(verifyError);
        if (mapped.countsAsAttempt) {
          const nextAttempts = attempts + 1;
          setAttempts(nextAttempts);
          if (nextAttempts >= MAX_OTP_ATTEMPTS) {
            setOtpCode("");
            setError(
              "Too many incorrect verification attempts. Please resend a new verification code to try again."
            );
            return;
          }
          const remaining = MAX_OTP_ATTEMPTS - nextAttempts;
          setError(`${mapped.message} (${remaining} attempt${remaining === 1 ? "" : "s"} remaining.)`);
          return;
        }
        setError(mapped.message);
        return;
      }

      // Note: client-side attempt limiting complements Supabase server-side OTP expiry and rate limits.
      setOtpCode("");
      router.replace("/auth/reset-password?verified=1");
      router.refresh();
    } catch (err) {
      const mapped = mapVerifyOtpError(err);
      setError(mapped.message);
    } finally {
      setVerifying(false);
    }
  };

  const handleChangeEmail = () => {
    setStep("email");
    setOtpCode("");
    setAttempts(0);
    setCooldown(0);
    setError("");
    setNotice("");
  };

  return (
    <AuthCard
      eyebrow={step === "email" ? "[ RECOVERY ] // STEP 1 OF 2" : "[ RECOVERY ] // STEP 2 OF 2"}
      title={step === "email" ? "Forgot your password?" : "Enter verification code"}
      description={
        step === "email"
          ? "Enter your registered email address and we'll send a verification code via Supabase Authentication."
          : `Enter the numeric recovery code sent to ${submittedEmail}.`
      }
      footer={
        <>
          <span>Remembered your password? </span>
          <Link href="/login" className="auth-link">
            Back to Sign In
          </Link>
        </>
      }
    >
      {step === "email" ? (
        <form className="auth-form" onSubmit={handleRequestCode} noValidate>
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
              disabled={sending}
              required
            />
          </div>

          <button type="submit" className="btn btn--primary btn--full" disabled={sending}>
            {sending && <span className="auth-spinner" aria-hidden="true" />}
            <span>{sending ? "Sending code…" : "Send Verification Code"}</span>
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={handleVerifyCode} noValidate>
          {notice && (
            <div className="auth-alert auth-alert--success" role="status" aria-live="polite">
              {notice}
            </div>
          )}

          {error && (
            <div className="auth-alert auth-alert--error" role="alert">
              {error}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="recovery-otp" className="form-label">
              Verification code
            </label>
            <input
              id="recovery-otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              className="text-input otp-input"
              placeholder="000000"
              value={otpCode}
              onChange={(e) => setOtpCode(normalizeOtpCode(e.target.value).slice(0, 8))}
              disabled={verifying || attemptsLocked}
              aria-describedby="recovery-otp-help"
              required
            />
            <p id="recovery-otp-help" className="auth-attempts-note">
              {attemptsLocked
                ? "Maximum verification attempts reached for this code. Request a new code below."
                : "Enter the 6-to-8-digit code from your email. You can also open the recovery link in the same browser."}
            </p>
          </div>

          <button
            type="submit"
            className="btn btn--primary btn--full"
            disabled={verifying || attemptsLocked}
          >
            {verifying && <span className="auth-spinner" aria-hidden="true" />}
            <span>{verifying ? "Verifying code…" : "Verify Code"}</span>
          </button>

          <button
            type="button"
            className="btn btn--secondary btn--full"
            onClick={handleResendCode}
            disabled={resending || verifying || cooldown > 0}
          >
            {resending && <span className="auth-spinner" aria-hidden="true" />}
            <span>
              {resending
                ? "Resending code…"
                : cooldown > 0
                  ? `Resend Code (${cooldown}s)`
                  : "Resend Code"}
            </span>
          </button>

          <button
            type="button"
            className="btn btn--ghost btn--full"
            onClick={handleChangeEmail}
            disabled={verifying || resending}
          >
            Use a different email address
          </button>
        </form>
      )}
    </AuthCard>
  );
}
