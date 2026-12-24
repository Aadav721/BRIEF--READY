"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { selectAccountRole } from "@/lib/api";
import { LayersIcon, ShieldCheckIcon, ArrowRightIcon } from "@/components/common/Icons";

function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const intentParam = searchParams.get("intent");

  const { platformProfile, getAccessToken, refreshPlatformProfile } = useAuth();
  const [selectedRole, setSelectedRole] = useState(
    intentParam === "freelancer" ? "freelancer" : "client"
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (intentParam === "client" || intentParam === "freelancer") {
      setSelectedRole(intentParam);
    }
  }, [intentParam]);

  const existingRole = platformProfile?.account_role ?? null;

  const handleConfirm = async () => {
    setSubmitting(true);
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) {
        router.replace("/login?error=session_expired&next=%2Fonboarding");
        return;
      }
      const res = await selectAccountRole(selectedRole, token);
      if (!res.ok) {
        setError(res.error || "Unable to save your role right now.");
        return;
      }
      await refreshPlatformProfile();
      router.push(
        selectedRole === "client" ? "/client/dashboard" : "/signup/freelancer?step=2"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WorkspaceShell
      title="Choose Your Platform Role"
      description="Select how you will use BriefReady. For security, your role is stored in PostgreSQL and locked once assigned."
      breadcrumbs={[{ label: "Onboarding" }]}
    >
      {existingRole ? (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Role Already Assigned</h2>
              <p className="card-subtitle">
                Your account is registered as <strong>{existingRole}</strong>. Roles cannot be flipped after assignment.
              </p>
            </div>
            <StatusBadge label={existingRole.toUpperCase()} variant="connected" />
          </div>
          <div className="platform-inline-actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() =>
                router.push(
                  existingRole === "client"
                    ? "/client/dashboard"
                    : existingRole === "freelancer"
                      ? "/freelancer/dashboard"
                      : "/admin"
                )
              }
            >
              <span>
                Go to{" "}
                {existingRole === "client"
                  ? "Client"
                  : existingRole === "freelancer"
                    ? "Freelancer"
                    : "Admin"}{" "}
                Dashboard
              </span>
              <ArrowRightIcon size={16} />
            </button>
          </div>
        </section>
      ) : (
        <section className="card">
          {error && (
            <div className="notice-box notice-box--error" role="alert">
              <p>{error}</p>
            </div>
          )}

          <div className="role-grid">
            <button
              type="button"
              className={`role-card ${selectedRole === "client" ? "is-selected" : ""}`}
              onClick={() => setSelectedRole("client")}
              aria-pressed={selectedRole === "client"}
            >
              <div className="role-card__icon">
                <LayersIcon size={22} />
              </div>
              <h2>Client Account</h2>
              <p>
                Create your organization or personal profile, submit structured project briefs,
                upload private reference docs, discover &amp; compare freelancers, and shortlist candidates.
              </p>
              <StatusBadge
                label={selectedRole === "client" ? "Selected" : "Choose Client"}
                variant={selectedRole === "client" ? "connected" : "neutral"}
                className="status-badge--compact"
              />
            </button>

            <button
              type="button"
              className={`role-card ${selectedRole === "freelancer" ? "is-selected" : ""}`}
              onClick={() => setSelectedRole("freelancer")}
              aria-pressed={selectedRole === "freelancer"}
            >
              <div className="role-card__icon">
                <ShieldCheckIcon size={22} />
              </div>
              <h2>Freelancer Account</h2>
              <p>
                Build your professional profile with skills, education, experience, and portfolio links.
                Upload certificates for private storage and transparent verification review.
              </p>
              <StatusBadge
                label={selectedRole === "freelancer" ? "Selected" : "Choose Freelancer"}
                variant={selectedRole === "freelancer" ? "connected" : "neutral"}
                className="status-badge--compact"
              />
            </button>
          </div>

          <div className="platform-inline-actions" style={{ marginTop: "1.5rem" }}>
            <button
              type="button"
              className="btn btn--primary btn--lg"
              onClick={handleConfirm}
              disabled={submitting}
            >
              <span>{submitting ? "Saving Role…" : `Continue as ${selectedRole === "client" ? "Client" : "Freelancer"}`}</span>
              <ArrowRightIcon size={16} />
            </button>
          </div>
        </section>
      )}
    </WorkspaceShell>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={null}>
      <OnboardingContent />
    </Suspense>
  );
}
