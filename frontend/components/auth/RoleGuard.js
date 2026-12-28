"use client";

import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import StatusBadge from "@/components/common/StatusBadge";
import { SkeletonLine } from "@/components/common/Skeleton";
import { getDashboardPathForRole } from "@/lib/navigation";

export default function RoleGuard({ requiredRole, children }) {
  const { loading, profileLoading, profileError, platformProfile, refreshPlatformProfile } = useAuth();
  const actualRole = platformProfile?.account_role ?? null;
  const labelFor = (r) => (r === "client" ? "Client" : r === "freelancer" ? "Freelancer" : r === "admin" ? "Administrator" : "User");
  const requiredLabel = labelFor(requiredRole);
  const actualLabel = labelFor(actualRole);
  const ownDashboard = getDashboardPathForRole(actualRole);

  // Only show loading skeleton when we do NOT yet have a verified role for the current user.
  // Background token refreshes keep the active route mounted with zero flicker or state loss.
  if (loading || (profileLoading && !platformProfile)) {
    return (
      <section className="card" role="status" aria-live="polite" aria-label="Loading workspace content">
        <div className="dash-skeleton-stack">
          <SkeletonLine width="38%" height={22} />
          <SkeletonLine width="100%" height={16} />
          <SkeletonLine width="82%" height={16} />
        </div>
        <p className="card-subtitle" style={{ marginTop: "0.75rem" }}>Verifying account permissions…</p>
      </section>
    );
  }

  // Transient backend/network error must NEVER masquerade as "Complete Role Setup First".
  if (!actualRole && profileError) {
    return (
      <section className="card" role="alert">
        <div className="card-header">
          <div>
            <h2 className="card-title">Unable to Verify Workspace Permissions</h2>
            <p className="card-subtitle">{profileError}</p>
          </div>
          <StatusBadge label="Connection Issue" variant="connecting" />
        </div>
        <div className="platform-inline-actions" style={{ marginTop: "0.75rem" }}>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => refreshPlatformProfile()}
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!actualRole) {
    if (requiredRole === "admin") {
      return (
        <section className="card" role="alert">
          <h2 className="card-title">Administrator Access Required</h2>
          <p className="card-subtitle">
            This console is restricted to authorized BriefReady administrators. Admin roles cannot be self-assigned.
          </p>
        </section>
      );
    }
    return (
      <section className="card" role="alert">
        <div className="card-header">
          <div>
            <h2 className="card-title">Complete Role Setup First</h2>
            <p className="card-subtitle">
              This portal requires a <strong>{requiredLabel}</strong> account. Please select your
              account role on onboarding before continuing.
            </p>
          </div>
          <StatusBadge label="Role Unset" variant="connecting" />
        </div>
        <div className="platform-inline-actions" style={{ marginTop: "0.75rem" }}>
          <Link href={`/onboarding?intent=${requiredRole}`} className="btn btn--primary btn--sm">
            Go to Role Setup
          </Link>
        </div>
      </section>
    );
  }

  if (actualRole !== requiredRole) {
    return (
      <section className="card" role="alert">
        <div className="card-header">
          <div>
            <h2 className="card-title">Access Restricted — Account Type Mismatch</h2>
            <p className="card-subtitle">
              You are signed in with a <strong>{actualLabel}</strong> account. {actualLabel}{" "}
              accounts cannot access {requiredLabel}-only pages or data.
            </p>
          </div>
          <StatusBadge label={`${actualLabel} Account`} variant="unavailable" />
        </div>
        <div className="platform-inline-actions" style={{ marginTop: "0.75rem" }}>
          <Link href={ownDashboard} className="btn btn--primary btn--sm">
            Go to {actualLabel} Dashboard
          </Link>
        </div>
      </section>
    );
  }

  return children;
}
