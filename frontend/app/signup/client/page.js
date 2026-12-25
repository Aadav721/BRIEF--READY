"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import PasswordInput from "@/components/auth/PasswordInput";
import PasswordStrengthMeter from "@/components/auth/PasswordStrengthMeter";
import ConfirmationPendingPanel from "@/components/auth/ConfirmationPendingPanel";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import { selectAccountRole } from "@/lib/api";
import { useAuth } from "@/components/providers/AuthProvider";
import { mapSignupError, MIN_PASSWORD_LENGTH, validateSignupFields } from "@/lib/authErrors";

export default function ClientSignupPage() {
  const router = useRouter();
  const { refreshPlatformProfile } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [duplicateEmail, setDuplicateEmail] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [confirmedEmail, setConfirmedEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const validation = validateSignupFields({
      fullName,
      email,
      password,
      confirmPassword,
      minPasswordLength: MIN_PASSWORD_LENGTH,
    });
    if (!validation.ok) {
      setDuplicateEmail(false);
      setError(validation.message);
      return;
    }
    if (!isSupabaseClientConfigured()) {
      setDuplicateEmail(false);
      setError("Authentication is temporarily unavailable. Please try again later.");
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setDuplicateEmail(false);
      setError("Authentication is temporarily unavailable. Please try again later.");
      return;
    }

    setError("");
    setDuplicateEmail(false);
    setSubmitting(true);

    try {
      const nextAfterConfirm = "/onboarding?intent=client";
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextAfterConfirm)}`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: validation.email,
        password,
        options: {
          emailRedirectTo,
          data: { full_name: validation.fullName.slice(0, 120) },
        },
      });

      if (signUpError) {
        const mapped = mapSignupError(signUpError, "client");
        setDuplicateEmail(mapped.isDuplicate);
        setError(mapped.message);
        return;
      }
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setDuplicateEmail(true);
        setError("An account with this email already exists. Please use Client Sign In or Forgot Password.");
        return;
      }

      if (data?.session?.access_token) {
        const roleRes = await selectAccountRole("client", data.session.access_token);
        if (!roleRes.ok && roleRes.status !== 409) {
          setError("Your account was created, but role setup could not finish. Please sign in to complete onboarding.");
          return;
        }
        await refreshPlatformProfile();
        router.replace("/client/dashboard");
        router.refresh();
        return;
      }

      setConfirmedEmail(validation.email);
      setConfirmationSent(true);
    } catch (err) {
      const mapped = mapSignupError(err, "client");
      setDuplicateEmail(mapped.isDuplicate);
      setError(mapped.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Create Client Account"
      description="Register as a Client to publish projects, run AI requirement analysis, and discover freelancers."
      footer={
        <div className="auth-footer-stack">
          <p style={{ margin: 0 }}>
            Already have a client account?{" "}
            <Link href="/login/client" className="auth-link">
              Sign in
            </Link>
          </p>
          <p style={{ margin: "0.45rem 0 0" }}>
            <Link href="/login" className="auth-link auth-link--sm">
              ← Back to role selection
            </Link>
          </p>
        </div>
      }
    >
      {confirmationSent ? (
        <ConfirmationPendingPanel
          email={confirmedEmail}
          role="client"
          onChangeEmail={() => {
            setConfirmationSent(false);
            setError("");
          }}
        />
      ) : (
        <>
          <GoogleSignInButton next="/onboarding?intent=client" label="Continue with Google" onError={setError} />
          <div className="auth-divider" aria-hidden="true">
            <span>or create with email</span>
          </div>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="auth-alert auth-alert--error" role="alert">
                {error}
                {duplicateEmail && (
                  <div style={{ marginTop: "0.5rem" }}>
                    <Link href="/login/client" className="auth-link">Client Sign In</Link>
                    {" · "}
                    <Link href="/forgot-password" className="auth-link">Forgot Password</Link>
                  </div>
                )}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="cs-name" className="form-label">Full name</label>
              <input id="cs-name" type="text" className="text-input" placeholder="Your full name" value={fullName} onChange={(e) => setFullName(e.target.value)} disabled={submitting} required />
            </div>

            <div className="form-group">
              <label htmlFor="cs-email" className="form-label">Email address</label>
              <input id="cs-email" type="email" autoComplete="email" className="text-input" placeholder="you@organization.com" value={email} onChange={(e) => setEmail(e.target.value)} disabled={submitting} required />
            </div>

            <div className="form-group">
              <label htmlFor="cs-password" className="form-label">Password</label>
              <PasswordInput id="cs-password" autoComplete="new-password" className="text-input" placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} value={password} onChange={(e) => setPassword(e.target.value)} disabled={submitting} aria-describedby="cs-password-strength" required />
              <PasswordStrengthMeter id="cs-password-strength" password={password} />
            </div>

            <div className="form-group">
              <label htmlFor="cs-confirm" className="form-label">Confirm password</label>
              <PasswordInput id="cs-confirm" autoComplete="new-password" className="text-input" placeholder="Re-enter password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={submitting} required />
            </div>

            <button type="submit" className="btn btn--primary btn--full" disabled={submitting}>
              {submitting && <span className="auth-spinner" aria-hidden="true" />}
              <span>{submitting ? "Creating client account…" : "Create Client Account"}</span>
            </button>
          </form>
        </>
      )}
    </AuthCard>
  );
}
