"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import { getPlatformIdentity } from "@/lib/api";
import { useAuth } from "@/components/providers/AuthProvider";

const ROLE_QUERY_ERRORS = {
  session_expired: "Your session has expired. Please sign in again to continue.",
  auth_link_expired: "That confirmation or reset link is invalid or has expired. Please try again.",
};

function RoleLoginFormInner({ expectedRole }) {
  const isClient = expectedRole === "client";
  const label = isClient ? "Client" : "Freelancer";
  const otherLabel = isClient ? "Freelancer" : "Client";
  const otherLoginHref = isClient ? "/login/freelancer" : "/login/client";
  const targetDashboard = isClient ? "/client/dashboard" : "/freelancer/dashboard";
  const signupHref = isClient ? "/signup/client" : "/signup/freelancer";
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true";

  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshPlatformProfile } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(ROLE_QUERY_ERRORS[searchParams.get("error")] || "");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    if (!isSupabaseClientConfigured()) {
      setError("Authentication is temporarily unavailable. Please try again later.");
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    setError("");
    setSubmitting(true);

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (signInError) {
        const msg = (signInError.message || "").toLowerCase();
        if (msg.includes("email not confirmed")) {
          setError("Please confirm your email address from the link we sent before signing in.");
        } else {
          setError("Invalid email or password. Please check your credentials and try again.");
        }
        return;
      }

      const accessToken = data?.session?.access_token;
      if (!accessToken) {
        setError("Unable to establish a valid session. Please try again.");
        return;
      }

      // Authoritative role check against backend + PostgreSQL profiles (NEVER user_metadata).
      const idRes = await getPlatformIdentity(accessToken);
      if (!idRes.ok || !idRes.data) {
        await supabase.auth.signOut();
        setError(idRes.error || "Unable to verify your account role right now. Please try again.");
        return;
      }

      const actualRole = idRes.data.account_role;
      if (actualRole === "admin") {
        await refreshPlatformProfile();
        router.replace("/admin");
        router.refresh();
        return;
      }
      if (actualRole && actualRole !== expectedRole) {
        await supabase.auth.signOut();
        setError(
          `Account-type mismatch: this email is registered as a ${otherLabel} account. ` +
            `Please sign in through the ${otherLabel} Login portal.`
        );
        return;
      }

      await refreshPlatformProfile();

      if (!actualRole) {
        router.replace(`/onboarding?intent=${expectedRole}`);
      } else {
        router.replace(targetDashboard);
      }
      router.refresh();
    } catch {
      setError("Unable to sign in right now. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCard
      title={`${label} Sign In`}
      description={
        isClient
          ? "Access your client workspace to create projects, discover freelancers and manage collaborations."
          : "Access your freelancer workspace to manage your profile, verify certificates and explore opportunities."
      }
      footer={
        <div className="auth-footer-stack">
          <p style={{ margin: 0 }}>
            New {label.toLowerCase()}?{" "}
            <Link href={signupHref} className="auth-link">
              Create {label} Account
            </Link>
          </p>
          <p style={{ margin: "0.45rem 0 0" }}>
            <Link href="/login" className="auth-link auth-link--sm">
              ← Back to role selection
            </Link>
            {" · "}
            <Link href={otherLoginHref} className="auth-link auth-link--sm">
              Switch to {otherLabel} Login
            </Link>
          </p>
        </div>
      }
    >
      {googleEnabled && (
        <>
          <GoogleSignInButton next={`/onboarding?intent=${expectedRole}`} onError={setError} />
          <div className="auth-divider" aria-hidden="true">
            <span>or continue with email</span>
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
          <label htmlFor={`${expectedRole}-login-email`} className="form-label">
            Email address
          </label>
          <input
            id={`${expectedRole}-login-email`}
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

        <div className="form-group">
          <div className="form-label-row">
            <label htmlFor={`${expectedRole}-login-password`} className="form-label">
              Password
            </label>
            <Link href="/forgot-password" className="auth-link auth-link--sm">
              Forgot password?
            </Link>
          </div>
          <input
            id={`${expectedRole}-login-password`}
            type="password"
            autoComplete="current-password"
            className="text-input"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <button type="submit" className="btn btn--primary btn--full" disabled={submitting}>
          {submitting ? `Signing in as ${label}…` : `Sign In as ${label}`}
        </button>
      </form>
    </AuthCard>
  );
}

export default function RoleLoginForm({ expectedRole }) {
  return (
    <Suspense fallback={null}>
      <RoleLoginFormInner expectedRole={expectedRole} />
    </Suspense>
  );
}
