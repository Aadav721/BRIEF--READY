"use client";

import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";

export default function HeroSignInBar() {
  const { user, platformProfile } = useAuth();

  const dashboardHref =
    platformProfile?.account_role === "client"
      ? "/client/dashboard"
      : platformProfile?.account_role === "freelancer"
        ? "/freelancer/dashboard"
        : platformProfile?.account_role === "admin"
          ? "/admin"
          : "/dashboard";

  if (user) {
    return (
      <div className="ed-hero-signin" role="region" aria-label="Workspace access">
        <span className="ed-hero-signin__label">Workspace Ready</span>
        <Link href={dashboardHref} className="ed-btn ed-btn--accent ed-hero-signin__btn">
          <span>Open Dashboard</span>
          <span aria-hidden="true">↗</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="ed-hero-signin" role="region" aria-label="Sign in">
      <Link href="/login" className="ed-btn ed-btn--accent ed-hero-signin__btn">
        <span>Sign In</span>
        <span aria-hidden="true">↗</span>
      </Link>
      <nav className="ed-hero-signin__links" aria-label="Account portals">
        <Link href="/login/client" className="ed-hero-signin__link">
          Client
        </Link>
        <span className="ed-hero-signin__sep" aria-hidden="true">·</span>
        <Link href="/login/freelancer" className="ed-hero-signin__link">
          Freelancer
        </Link>
        <span className="ed-hero-signin__sep" aria-hidden="true">·</span>
        <Link href="/signup" className="ed-hero-signin__link">
          Create Account
        </Link>
      </nav>
    </div>
  );
}
