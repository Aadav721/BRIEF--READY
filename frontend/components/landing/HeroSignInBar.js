"use client";

import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import { ArrowRightIcon } from "@/components/common/Icons";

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
      <div className="br-portal-strip" role="region" aria-label="Workspace access">
        <span className="br-live-dot" aria-hidden="true" />
        <span className="br-portal-strip__label">Signed in</span>
        <Link href={dashboardHref} className="br-portal-strip__link">
          <span>Open Dashboard</span>
          <ArrowRightIcon size={13} />
        </Link>
      </div>
    );
  }

  return (
    <div className="br-portal-strip" role="region" aria-label="Account portal shortcuts">
      <span className="br-portal-strip__label">Portals</span>
      <Link href="/login/client" className="br-portal-strip__link">
        Client
      </Link>
      <span className="br-portal-strip__sep" aria-hidden="true">/</span>
      <Link href="/login/freelancer" className="br-portal-strip__link">
        Freelancer
      </Link>
      <span className="br-portal-strip__sep" aria-hidden="true">/</span>
      <Link href="/signup" className="br-portal-strip__link br-c-accent">
        Create Account
      </Link>
    </div>
  );
}
