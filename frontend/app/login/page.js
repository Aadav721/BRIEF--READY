"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import EditorialWordmark from "@/components/common/EditorialWordmark";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import CosmicScene3D from "@/components/visual/CosmicScene3D";
import { AUTH_QUERY_ERRORS } from "@/lib/authErrors";
import { LayersIcon, ShieldCheckIcon, ArrowRightIcon } from "@/components/common/Icons";

const QUERY_ERRORS = {
  ...AUTH_QUERY_ERRORS,
  session_expired: "Your session has expired. Please sign in again to continue.",
  auth_link_expired: "That confirmation or reset link is invalid or has expired. Please try again.",
};

function LoginSelectionContent() {
  const searchParams = useSearchParams();
  const [oauthError, setOauthError] = useState("");
  const queryError = QUERY_ERRORS[searchParams.get("error")] || "";
  const activeError = oauthError || queryError;

  return (
    <main className="auth-page">
      <CosmicScene3D variant="auth" />
      <div className="dual-auth-shell">
        <div className="auth-brand">
          <EditorialWordmark href="/" />
        </div>

        <header className="dual-auth-header">
          <span className="dual-auth-header__eyebrow">[ ACCESS ] // CHOOSE YOUR PORTAL</span>
          <h1>Sign in to <em>BriefReady</em></h1>
          <p>
            Choose your workspace portal. Both portals share one secure authentication system with
            separate role-based permissions.
          </p>
        </header>

        {activeError && (
          <div className="auth-alert auth-alert--error" role="alert">
            {activeError}
          </div>
        )}

        <section className="dual-auth-grid" aria-label="Choose login portal">
          <article className="dual-role-card">
            <span className="dual-role-card__num">[ 01 ] // PROJECT OWNER</span>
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
            <div
              style={{
                marginTop: "0.9rem",
                padding: "0.65rem 0.85rem",
                borderRadius: "10px",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                background: "rgba(10, 14, 28, 0.65)",
                textAlign: "left",
                fontFamily: "var(--ws-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
                fontSize: "0.74rem",
                lineHeight: 1.55,
                color: "rgba(226, 232, 240, 0.9)",
                wordBreak: "break-all",
              }}
              aria-label="Client demo test credentials"
            >
              <span style={{ display: "block", fontSize: "0.64rem", letterSpacing: "0.1em", color: "#fbbf24", marginBottom: "0.2rem" }}>
                TEST ACCOUNT (DEMO ONLY)
              </span>
              <div><strong>E-Mail:</strong> example.clientt.001@gmail.com</div>
              <div><strong>Pass:</strong> CLIENT001</div>
            </div>
          </article>

          <article className="dual-role-card">
            <span className="dual-role-card__num">[ 02 ] // PROJECT EXECUTOR</span>
            <div className="dual-role-card__icon dual-role-card__icon--blue">
              <ShieldCheckIcon size={24} />
            </div>
            <h2>Welcome, Freelancer</h2>
            <p>
              Access your freelancer workspace to manage your professional profile and explore
              project opportunities.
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
            <div
              style={{
                marginTop: "0.9rem",
                padding: "0.65rem 0.85rem",
                borderRadius: "10px",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                background: "rgba(10, 14, 28, 0.65)",
                textAlign: "left",
                fontFamily: "var(--ws-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
                fontSize: "0.74rem",
                lineHeight: 1.55,
                color: "rgba(226, 232, 240, 0.9)",
                wordBreak: "break-all",
              }}
              aria-label="Freelancer demo test credentials"
            >
              <span style={{ display: "block", fontSize: "0.64rem", letterSpacing: "0.1em", color: "#6ef5eb", marginBottom: "0.2rem" }}>
                TEST ACCOUNT (DEMO ONLY)
              </span>
              <div><strong>E-Mail:</strong> example.freelancer.001@gmail.com</div>
              <div><strong>Pass:</strong> FREELANCER001</div>
            </div>
          </article>
        </section>

        <section className="dual-auth-oauth" aria-label="Single sign-on">
          <div className="auth-divider" aria-hidden="true">
            <span>or continue with Google</span>
          </div>
          <div className="dual-auth-oauth__btn">
            <GoogleSignInButton next="/dashboard" label="Continue with Google" onError={setOauthError} />
          </div>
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
