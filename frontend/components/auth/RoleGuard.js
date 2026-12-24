"use client";

import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import StatusBadge from "@/components/common/StatusBadge";

export default function RoleGuard({ requiredRole, children }) {
  const { loading, profileLoading, platformProfile } = useAuth();
  const actualRole = platformProfile?.account_role ?? null;
  const requiredLabel = requiredRole === "client" ? "Client" : "Freelancer";
  const actualLabel = actualRole === "client" ? "Client" : "Freelancer";
  const ownDashboard = actualRole === "client" ? "/client/dashboard" : "/freelancer/dashboard";

  if (loading || profileLoading) {
    return (
      <section className="card">
        <p className="card-subtitle">Verifying account permissions…</p>
      </section>
    );
  }

  if (!actualRole) {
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
