"use client";

import { useState } from "react";
import Link from "next/link";
import EditorialWordmark from "@/components/common/EditorialWordmark";
import CosmicScene3D from "@/components/visual/CosmicScene3D";
import { ArrowRightIcon, LayersIcon, ShieldCheckIcon } from "@/components/common/Icons";

/**
 * Temporary Public Demo Access login view.
 * Displayed strictly when DEMO_LOGIN_MODE=true.
 * Contains ONLY one-click Client and Freelancer demo access — zero email/password
 * forms, zero Google OAuth button, zero registration links, and zero exposed credentials.
 */
export default function PublicDemoLoginView() {
  const [busyRole, setBusyRole] = useState(null);
  const [error, setError] = useState("");

  const handleEnterDemo = async (role) => {
    if (busyRole) return;
    setBusyRole(role);
    setError("");
    try {
      const resp = await fetch("/api/demo-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ role }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok || !data?.redirectPath) {
        setError(data?.error || "Unable to open the public demo workspace right now. Please try again.");
        setBusyRole(null);
        return;
      }
      // Full navigation ensures fresh Supabase SSR cookies issued by /api/demo-auth load immediately.
      window.location.assign(data.redirectPath);
    } catch {
      setError("Network error while starting the demo session. Please try again.");
      setBusyRole(null);
    }
  };

  return (
    <main className="auth-page">
      <CosmicScene3D variant="auth" />
      <div className="dual-auth-shell">
        <div className="auth-brand">
          <EditorialWordmark href="/" />
        </div>

        <header className="dual-auth-header">
          <span className="dual-auth-header__eyebrow">PUBLIC DEMO ACCESS</span>
          <h1>Sign in to <em>BriefReady</em></h1>
          <p>Choose your workspace portal.</p>
        </header>

        {error && (
          <div className="auth-alert auth-alert--error" role="alert">
            {error}
          </div>
        )}

        <section className="dual-auth-grid" aria-label="Choose public demo portal">
          <article className="dual-role-card">
            <span className="dual-role-card__num">[ 01 ] // CLIENT</span>
            <div className="dual-role-card__icon">
              <LayersIcon size={24} />
            </div>
            <h2>Welcome, Client</h2>
            <p>
              Explore the Client workspace and experience project creation, freelancer discovery,
              and collaboration.
            </p>
            <button
              type="button"
              className="btn btn--primary btn--full"
              disabled={Boolean(busyRole)}
              onClick={() => handleEnterDemo("client")}
            >
              <span>{busyRole === "client" ? "Opening Client Demo…" : "Continue as Client"}</span>
              <ArrowRightIcon size={16} />
            </button>
          </article>

          <article className="dual-role-card">
            <span className="dual-role-card__num">[ 02 ] // FREELANCER</span>
            <div className="dual-role-card__icon dual-role-card__icon--blue">
              <ShieldCheckIcon size={24} />
            </div>
            <h2>Welcome, Freelancer</h2>
            <p>
              Explore the Freelancer workspace, discover projects, and experience project
              collaboration.
            </p>
            <button
              type="button"
              className="btn btn--primary btn--full"
              disabled={Boolean(busyRole)}
              onClick={() => handleEnterDemo("freelancer")}
            >
              <span>{busyRole === "freelancer" ? "Opening Freelancer Demo…" : "Continue as Freelancer"}</span>
              <ArrowRightIcon size={16} />
            </button>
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
