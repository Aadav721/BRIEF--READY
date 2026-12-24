"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import BrandLogo from "@/components/common/BrandLogo";
import { LayersIcon, ShieldCheckIcon, ArrowRightIcon } from "@/components/common/Icons";

const QUERY_ERRORS = {
  session_expired: "Your session has expired. Please sign in again to continue.",
  auth_link_expired: "That confirmation or reset link is invalid or has expired. Please try again.",
  auth_unconfigured:
    "Supabase Auth is not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in frontend/.env.local.",
};

function LoginSelectionContent() {
  const searchParams = useSearchParams();
  const queryError = QUERY_ERRORS[searchParams.get("error")] || "";

  return (
    <main className="auth-page">
      <div className="dual-auth-shell">
        <div className="auth-brand">
          <BrandLogo href="/" />
        </div>

        <header className="dual-auth-header">
          <h1>Sign in to BriefReady</h1>
          <p>
            Choose your workspace portal. Both portals share one secure authentication system with
            separate role-based permissions.
          </p>
        </header>

        {queryError && (
          <div className="auth-alert auth-alert--error" role="alert">
            {queryError}
          </div>
        )}

        <section className="dual-auth-grid" aria-label="Choose login portal">
          <article className="dual-role-card">
            <div className="dual-role-card__icon">
              <LayersIcon size={24} />
            </div>
            <h2>Welcome, Client</h2>
            <p>
              Access your client workspace to create projects, discover talented freelancers and
              manage collaborations.
            </p>
            <Link href="/login/client" className="btn btn--primary btn--full">
              <span>Continue as Client</span>
              <ArrowRightIcon size={16} />
            </Link>
            <p className="dual-role-card__signup">
              New client?{" "}
              <Link href="/signup/client" className="auth-link">
                Create Client Account
              </Link>
            </p>
          </article>

          <article className="dual-role-card">
            <div className="dual-role-card__icon dual-role-card__icon--blue">
              <ShieldCheckIcon size={24} />
            </div>
            <h2>Welcome, Freelancer</h2>
            <p>
              Access your freelancer workspace to manage your professional profile, verify
              certificates and explore project opportunities.
            </p>
            <Link href="/login/freelancer" className="btn btn--primary btn--full">
              <span>Continue as Freelancer</span>
              <ArrowRightIcon size={16} />
            </Link>
            <p className="dual-role-card__signup">
              New freelancer?{" "}
              <Link href="/signup/freelancer" className="auth-link">
                Create Freelancer Account
              </Link>
            </p>
          </article>
        </section>

        <p className="auth-back">
          <Link href="/" className="auth-link">
            ← Back to BriefReady Home
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function LoginSelectionPage() {
  return (
    <Suspense fallback={null}>
      <LoginSelectionContent />
    </Suspense>
  );
}
