"use client";

import Link from "next/link";
import EditorialWordmark from "@/components/common/EditorialWordmark";
import CosmicScene3D from "@/components/visual/CosmicScene3D";

export default function AuthCard({ title, description, eyebrow = "[ ACCESS ] // BRIEFREADY", children, footer }) {
  return (
    <main className="auth-page">
      <CosmicScene3D variant="auth" />
      <div className="auth-shell">
        <div className="auth-brand">
          <EditorialWordmark href="/" />
        </div>

        <section className="card auth-card" aria-labelledby="auth-heading">
          <div className="auth-card__header">
            <span className="dual-auth-header__eyebrow" style={{ marginBottom: "0.45rem" }}>
              {eyebrow}
            </span>
            <h1 id="auth-heading" className="auth-card__title">
              {title}
            </h1>
            {description && <p className="auth-card__subtitle">{description}</p>}
          </div>

          {children}

          {footer && <div className="auth-card__footer">{footer}</div>}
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
