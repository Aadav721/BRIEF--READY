"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import { selectAccountRole } from "@/lib/api";
import { useAuth } from "@/components/providers/AuthProvider";

const MIN_PASSWORD_LENGTH = 8;

export default function ClientSignupPage() {
  const router = useRouter();
  const { refreshPlatformProfile } = useAuth();
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true";

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    if (!fullName.trim() || !trimmedEmail || !password || !confirmPassword) {
      setError("Please complete all required fields.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and confirm password do not match.");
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
      const nextAfterConfirm = "/onboarding?intent=client";
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextAfterConfirm)}`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo,
          data: { full_name: fullName.trim().slice(0, 120) },
        },
      });

      if (signUpError) {
        const msg = (signUpError.message || "").toLowerCase();
        if (msg.includes("already registered") || msg.includes("already exists")) {
          setError("An account with this email already exists. Please use Client Sign In or Forgot Password.");
        } else {
          setError("Unable to create your account right now. Please verify your email and password.");
        }
        return;
      }
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError("An account with this email already exists. Please sign in through Client Sign In.");
        return;
      }

      if (data?.session?.access_token) {
        await selectAccountRole("client", data.session.access_token);
        await refreshPlatformProfile();
        router.replace("/client/dashboard");
        router.refresh();
        return;
      }

      setConfirmationSent(true);
    } catch {
      setError("Unable to create your client account right now. Please try again.");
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
        <div className="auth-alert auth-alert--success" role="status">
          <strong>Check your email</strong> to confirm your Client account. Once confirmed, you will
          lock in the <strong>Client</strong> role and enter <code>/client/dashboard</code>.
        </div>
      ) : (
        <>
          {googleEnabled && (
            <>
              <GoogleSignInButton next="/onboarding?intent=client" label="Sign up with Google" onError={setError} />
              <div className="auth-divider" aria-hidden="true">
                <span>or create with email</span>
              </div>
            </>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="auth-alert auth-alert--error" role="alert">
                {error}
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
              <input id="cs-password" type="password" autoComplete="new-password" className="text-input" placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} value={password} onChange={(e) => setPassword(e.target.value)} disabled={submitting} required />
            </div>

            <div className="form-group">
              <label htmlFor="cs-confirm" className="form-label">Confirm password</label>
              <input id="cs-confirm" type="password" autoComplete="new-password" className="text-input" placeholder="Re-enter password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={submitting} required />
            </div>

            <button type="submit" className="btn btn--primary btn--full" disabled={submitting}>
              {submitting ? "Creating client account…" : "Create Client Account"}
            </button>
          </form>
        </>
      )}
    </AuthCard>
  );
}
