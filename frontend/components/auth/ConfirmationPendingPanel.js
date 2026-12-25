"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import { mapResendError } from "@/lib/authErrors";

const RESEND_COOLDOWN_SECONDS = 60;

export default function ConfirmationPendingPanel({
  email,
  role = "client",
  onChangeEmail = null,
}) {
  const isFreelancer = role === "freelancer";
  const loginHref = isFreelancer ? "/login/freelancer" : "/login/client";
  const loginLabel = isFreelancer ? "Return to Freelancer Sign In" : "Return to Client Sign In";
  const nextAfterConfirm = isFreelancer
    ? "/onboarding?intent=freelancer"
    : "/onboarding?intent=client";

  const [resending, setResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState("");
  const [resendError, setResendError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (resending || cooldown > 0 || !email) return;
    setResendSuccess("");
    setResendError("");

    if (!isSupabaseClientConfigured()) {
      setResendError("Authentication service is temporarily unavailable. Please try again later.");
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setResendError("Authentication service is temporarily unavailable. Please try again later.");
      return;
    }

    setResending(true);
    try {
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextAfterConfirm)}`;
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo },
      });

      if (error) {
        const mapped = mapResendError(error);
        setResendError(mapped.message);
        return;
      }

      setResendSuccess(
        "A fresh confirmation email has been sent. Check your inbox and Spam/Promotions folder."
      );
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      const mapped = mapResendError(err);
      setResendError(mapped.message);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="auth-form" role="status" aria-live="polite">
      <div className="auth-alert auth-alert--success">
        <p style={{ margin: 0 }}>
          <strong>Check your email to confirm your account.</strong>
        </p>
        <p style={{ margin: "0.45rem 0 0" }}>
          We sent a confirmation link to <strong>{email}</strong>. You must confirm your email
          address before signing in.
        </p>
        <p style={{ margin: "0.45rem 0 0" }}>
          {isFreelancer
            ? "After clicking the link, you will lock in the Freelancer role and resume right at Step 2 (Profile)."
            : "After clicking the link, you will lock in the Client role and continue to your Client Dashboard."}
        </p>
      </div>

      {resendSuccess && (
        <div className="auth-alert auth-alert--success" role="status">
          {resendSuccess}
        </div>
      )}

      {resendError && (
        <div className="auth-alert auth-alert--error" role="alert">
          {resendError}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
        <button
          type="button"
          className="btn btn--secondary btn--full"
          onClick={handleResend}
          disabled={resending || cooldown > 0}
        >
          {resending
            ? "Resending confirmation email…"
            : cooldown > 0
              ? `Resend confirmation email (${cooldown}s)`
              : "Resend confirmation email"}
        </button>

        <Link href={loginHref} className="btn btn--primary btn--full" style={{ textAlign: "center" }}>
          {loginLabel}
        </Link>

        {onChangeEmail && (
          <button
            type="button"
            className="btn btn--ghost btn--full"
            onClick={onChangeEmail}
            disabled={resending}
          >
            Use a different email address
          </button>
        )}
      </div>
    </div>
  );
}
