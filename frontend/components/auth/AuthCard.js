"use client";

import Link from "next/link";
import BrandLogo from "@/components/common/BrandLogo";

export default function AuthCard({ title, description, children, footer }) {
  return (
    <main className="auth-page">
      <div className="auth-shell">
        <div className="auth-brand">
          <BrandLogo href="/" />
        </div>

        <section className="card auth-card" aria-labelledby="auth-heading">
          <div className="auth-card__header">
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
