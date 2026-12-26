"use client";

import { useState } from "react";
import Link from "next/link";
import EditorialWordmark from "@/components/common/EditorialWordmark";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import CosmicScene3D from "@/components/visual/CosmicScene3D";
import { LayersIcon, ShieldCheckIcon, ArrowRightIcon } from "@/components/common/Icons";

export default function SignupSelectionPage() {
  const [oauthError, setOauthError] = useState("");

  return (
    <main className="auth-page">
      <CosmicScene3D variant="auth" />
      <div className="dual-auth-shell">
        <div className="auth-brand">
          <EditorialWordmark href="/" />
        </div>

        <header className="dual-auth-header">
          <span className="dual-auth-header__eyebrow">[ REGISTER ] // CREATE ACCOUNT</span>
          <h1>Create your <em>BriefReady</em> account</h1>
          <p>
            Select the account type you need. For security, roles are stored in PostgreSQL and
            locked once assigned.
          </p>
        </header>

        {oauthError && (
          <div className="auth-alert auth-alert--error" role="alert">
            {oauthError}
          </div>
        )}

        <section className="dual-auth-grid" aria-label="Choose account type">
          <article className="dual-role-card">
            <span className="dual-role-card__num">[ 01 ] // PROJECT OWNER</span>
            <div className="dual-role-card__icon">
              <LayersIcon size={24} />
            </div>
            <h2>Client Account</h2>
            <p>
              Submit structured project briefs, attach private reference documents, browse
              published freelancer profiles, and shortlist candidates.
            </p>
            <Link href="/signup/client" className="btn btn--primary btn--full">
              <span>Create Client Account</span>
              <ArrowRightIcon size={16} />
            </Link>
            <p className="dual-role-card__signup">
              Already registered?{" "}
              <Link href="/login/client" className="auth-link">
                Client Sign In
              </Link>
            </p>
          </article>

          <article className="dual-role-card">
            <span className="dual-role-card__num">[ 02 ] // PROJECT EXECUTOR</span>
            <div className="dual-role-card__icon dual-role-card__icon--blue">
              <ShieldCheckIcon size={24} />
            </div>
            <h2>Freelancer Account</h2>
            <p>
              Complete our 4-step setup: account creation, professional profile, certificate
              submission, and transparent verification tracking.
            </p>
            <Link href="/signup/freelancer" className="btn btn--primary btn--full">
              <span>Create Freelancer Account</span>
              <ArrowRightIcon size={16} />
            </Link>
            <p className="dual-role-card__signup">
              Already registered?{" "}
              <Link href="/login/freelancer" className="auth-link">
                Freelancer Sign In
              </Link>
            </p>
          </article>
        </section>

        <section className="dual-auth-oauth" aria-label="Single sign-on">
          <div className="auth-divider" aria-hidden="true">
            <span>or continue with Google</span>
          </div>
          <div className="dual-auth-oauth__btn">
            <GoogleSignInButton next="/onboarding" label="Continue with Google" onError={setOauthError} />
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
