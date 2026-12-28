"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Compass, Layers, MessageSquare, ScanSearch, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import BackendStatusCard from "@/components/dashboard/BackendStatusCard";
import ProjectHealthCard from "@/components/collaboration/ProjectHealthCard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { AnimatedCounter } from "@/components/workspace/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  getFreelancerOnboardingStatus,
  getFreelancerProfile,
  listOpenOpportunities,
  listSelections,
  saveFreelancerProfile,
} from "@/lib/api";
import { canOpenProjectChat } from "@/lib/projectChat";

function FreelancerDashboardContent() {
  const { user, platformProfile, getAccessToken } = useAuth();
  const idStatus = platformProfile?.identity_verification_status ?? "UNVERIFIED";

  const [profile, setProfile] = useState(null);
  const [opportunities, setOpportunities] = useState([]);
  const [selections, setSelections] = useState([]);
  const [onboarding, setOnboarding] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!active) return;
      if (!token) {
        setLoading(false);
        return;
      }
      const [pRes, oRes, sRes, obRes] = await Promise.all([
        getFreelancerProfile(token),
        listOpenOpportunities(token),
        listSelections(token),
        getFreelancerOnboardingStatus(token),
      ]);
      if (!active) return;
      if (pRes.ok) setProfile(pRes.data?.profile || null);
      if (oRes.ok && Array.isArray(oRes.data?.opportunities)) setOpportunities(oRes.data.opportunities);
      if (sRes.ok && Array.isArray(sRes.data?.selections)) setSelections(sRes.data.selections);
      if (obRes.ok && obRes.data?.steps) setOnboarding(obRes.data);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [getAccessToken]);

  const onboardingPct = useMemo(() => {
    let done = 1; // Stage 01 Account verified
    if (onboarding?.steps?.profile?.status === "COMPLETED") done += 1;
    return Math.round((done / 2) * 100);
  }, [onboarding]);

  const toggleVisibility = async () => {
    if (!profile || toggling) return;
    setToggling(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const nextPublic = !profile.is_public;
      const res = await saveFreelancerProfile(
        {
          display_name: profile.display_name,
          headline: profile.headline || "",
          specialization: profile.specialization || "",
          bio: profile.bio || "",
          years_experience: profile.years_experience ?? 0,
          skills: Array.isArray(profile.skills) ? profile.skills : [],
          education: Array.isArray(profile.education) ? profile.education : [],
          experience: Array.isArray(profile.experience) ? profile.experience : [],
          portfolio_items: Array.isArray(profile.portfolio_items) ? profile.portfolio_items : [],
          hourly_rate_note: profile.hourly_rate_note || "",
          availability_status: profile.availability_status || "AVAILABLE",
          location: profile.location || "",
          is_public: nextPublic,
        },
        token
      );
      if (res.ok && res.data?.profile) {
        setProfile(res.data.profile);
        setToast({
          type: "success",
          message: nextPublic ? "Profile is now visible to clients." : "Profile set to private draft.",
        });
        window.setTimeout(() => setToast(null), 2600);
      }
    } finally {
      setToggling(false);
    }
  };

  const greetingName =
    profile?.display_name ||
    platformProfile?.display_name ||
    user?.user_metadata?.full_name ||
    "Freelancer";

  const profileStageDone = onboarding?.steps?.profile?.status === "COMPLETED";

  return (
    <div className="pd-shell">
      {/* 01 // Editorial Cosmic Hero Lockup */}
      <section className="pd-hero" aria-label="Freelancer overview hero">
        <div className="pd-eyebrow">
          <span className="pd-eyebrow__dot" aria-hidden="true" />
          <span className="pd-eyebrow__rule" aria-hidden="true" />
          <span>01 // Freelancer Workspace · {profile?.is_public ? "Published Publicly" : "Private Draft"}</span>
        </div>

        <h1 className="pd-title">
          <span className="pd-title__light">Welcome back,</span>
          <span className="pd-title__bold">
            <span className="pd-accent">{greetingName}.</span>
          </span>
        </h1>

        <p className="pd-copy">
          Build your professional profile, explore matched client opportunities, accept projects
          directly, and collaborate cleanly inside your isolated workspace.
        </p>

        <div className="cx-hero__actions" style={{ marginBottom: "1.4rem" }}>
          <Link href="/freelancer/projects" className="cx-btn cx-btn--primary">
            <span>Active Projects</span>
            <span aria-hidden="true">↗</span>
          </Link>
          {profile ? (
            <button
              type="button"
              className="cx-btn cx-btn--ghost-light"
              onClick={toggleVisibility}
              disabled={toggling}
            >
              <span>
                {toggling
                  ? "Updating…"
                  : profile.is_public
                    ? "Set Private Draft"
                    : "Publish Profile"}
              </span>
              <span aria-hidden="true">→</span>
            </button>
          ) : (
            <Link href="/freelancer/profile" className="cx-btn cx-btn--ghost-light">
              <span>My Profile</span>
              <span aria-hidden="true">→</span>
            </Link>
          )}
        </div>

        <div className="pd-meta">
          <span>IDENTITY · {idStatus}</span>
          <span>·</span>
          <span>{loading ? "SYNCING…" : `${opportunities.length} OPEN OPPORTUNITIES`}</span>
          <span>·</span>
          <span>{loading ? "—" : `${selections.length} ASSIGNMENTS`}</span>
        </div>
      </section>

      {/* 02 // Telemetry KPI Strip */}
      <section className="pd-section" aria-label="Freelancer telemetry metrics">
        <div className="pd-section-head">
          <div className="pd-eyebrow" style={{ marginBottom: 0 }}>
            <span className="pd-eyebrow__dot" aria-hidden="true" />
            <span className="pd-eyebrow__rule" aria-hidden="true" />
            <span>02 // Telemetry</span>
          </div>
          <Link href="/freelancer/projects" className="cx-text-link">
            <span>Browse Opportunities</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="pd-kpi-grid pd-kpi-grid--3">
          <div className="pd-stat-card cx-spotlight">
            <div className="pd-stat-card__top">
              <span>STAT 01</span>
              <Compass size={15} />
            </div>
            <div className="pd-stat-card__value">
              {loading ? "—" : <AnimatedCounter value={opportunities.length} />}
            </div>
            <div className="pd-stat-card__label">Open Opportunities</div>
            <div className="pd-stat-card__hint">Sanitized client summaries</div>
          </div>

          <div className="pd-stat-card cx-spotlight">
            <div className="pd-stat-card__top">
              <span>STAT 02</span>
              <Layers size={15} />
            </div>
            <div className="pd-stat-card__value">
              {loading ? "—" : <AnimatedCounter value={selections.length} />}
            </div>
            <div className="pd-stat-card__label">Assignments</div>
            <div className="pd-stat-card__hint">Invitations &amp; active work</div>
          </div>

          <div className="pd-stat-card cx-spotlight">
            <div className="pd-stat-card__top">
              <span>STAT 03</span>
              <TrendingUp size={15} />
            </div>
            <div className="pd-stat-card__value">
              {loading ? "—" : `${onboardingPct}%`}
            </div>
            <div className="pd-stat-card__label">Onboarding Ready</div>
            <div className="pd-stat-card__hint">Account &amp; profile pipeline</div>
          </div>
        </div>
      </section>

      {/* 03 // Active Records */}
      <section className="pd-section" aria-label="Open projects and onboarding status">
        <div className="pd-section-head">
          <div className="pd-eyebrow" style={{ marginBottom: 0 }}>
            <span className="pd-eyebrow__dot" aria-hidden="true" />
            <span className="pd-eyebrow__rule" aria-hidden="true" />
            <span>03 // Active Records</span>
          </div>
          <Link href="/freelancer/projects" className="cx-text-link">
            <span>Open Projects Workspace</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="pd-split">
          <div className="pd-panel">
            <div className="pd-panel__head">
              <div>
                <h2 className="pd-panel__title">Available Client Projects ({opportunities.length})</h2>
                <p className="pd-panel__sub">Sanitized open summaries — private drafts and internal budgets excluded.</p>
              </div>
              <Link href="/freelancer/projects" className="cx-text-link">
                <span>All</span>
                <span aria-hidden="true">↗</span>
              </Link>
            </div>

            {loading ? (
              <div className="ws-skeleton-stack">
                <span className="ws-shimmer" style={{ width: "100%", height: 54 }} />
                <span className="ws-shimmer" style={{ width: "100%", height: 54 }} />
              </div>
            ) : opportunities.length === 0 ? (
              <div className="pd-empty">
                <p>No open client projects yet. New listings appear here when published.</p>
                <Link href="/freelancer/projects" className="cx-btn cx-btn--ghost-light" style={{ marginTop: "0.75rem" }}>
                  <span>Open Active Projects</span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>
            ) : (
              <ul className="pd-list">
                {opportunities.slice(0, 5).map((op) => (
                  <li key={op.project_id} className="pd-list__row">
                    <div>
                      <strong>{op.title}</strong>
                      <span>
                        {op.organization_name ? `${op.organization_name} · ` : ""}
                        {op.deadline ? `Deadline: ${op.deadline}` : "Deadline: To Be Confirmed"}
                      </span>
                    </div>
                    <StatusBadge label={op.status} variant="accent" className="status-badge--compact" />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pd-panel">
            <div className="pd-panel__head">
              <div>
                <h2 className="pd-panel__title">Onboarding &amp; Identity</h2>
                <p className="pd-panel__sub">Saved directly in PostgreSQL — persists across sessions.</p>
              </div>
              <Link href="/signup/freelancer?step=2" className="cx-text-link">
                <span>{profileStageDone ? "Review" : "Continue"}</span>
                <span aria-hidden="true">↗</span>
              </Link>
            </div>

            <div className="pd-snapshot">
              <div className="pd-snapshot__row">
                <span className="pd-snapshot__k">STAGE 01 · ACCOUNT</span>
                <strong>Verified &amp; Role Locked</strong>
                <span className="pd-snapshot__sub">Completed</span>
              </div>
              <div className="pd-snapshot__row">
                <span className="pd-snapshot__k">STAGE 02 · PROFILE</span>
                <strong>{profileStageDone ? "Completed" : onboarding?.steps?.profile?.status === "IN_PROGRESS" ? "In Progress" : "Not Started"}</strong>
                <span className="pd-snapshot__sub">
                  {profile
                    ? `${(profile.skills || []).length} skills · ${(profile.portfolio_items || []).length} portfolio items`
                    : "Set up headline, skills, and portfolio."}
                </span>
              </div>
              <div className="pd-snapshot__row">
                <span className="pd-snapshot__k">IDENTITY VERIFICATION</span>
                <div style={{ marginTop: "0.25rem" }}>
                  <StatusBadge
                    label={idStatus}
                    variant={idStatus === "VERIFIED" ? "connected" : idStatus === "PENDING" ? "connecting" : "neutral"}
                    className="status-badge--compact"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {selections.length > 0 && (
          <div className="pd-panel">
            <div className="pd-panel__head">
              <div>
                <h2 className="pd-panel__title">Project Invitations &amp; Assignments ({selections.length})</h2>
                <p className="pd-panel__sub">Active collaborations linked to your account.</p>
              </div>
              <Link href="/freelancer/projects" className="cx-text-link">
                <span>Manage Projects</span>
                <span aria-hidden="true">↗</span>
              </Link>
            </div>
            <ul className="pd-list">
              {selections.map((inv) => {
                const wf = inv.workflow_status || inv.selection_status;
                const chatReady = canOpenProjectChat(inv);
                return (
                  <li key={inv.id} className="pd-list__row">
                    <div>
                      <strong>{inv.shared_project_title}</strong>
                      <span>
                        {inv.shared_organization_name ? `${inv.shared_organization_name} · ` : ""}
                        {inv.shared_deadline ? `Deadline: ${inv.shared_deadline}` : "Deadline: To Be Confirmed"}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <StatusBadge
                        label={wf}
                        variant={wf === "COMPLETED" ? "confirmed" : wf === "ACCEPTED" || wf === "WORK_IN_PROGRESS" ? "connected" : "accent"}
                        className="status-badge--compact"
                      />
                      {chatReady && (
                        <Link
                          href={`/freelancer/projects?chat=${encodeURIComponent(inv.id)}`}
                          className="btn btn--primary btn--sm ws-chat-launch-btn"
                        >
                          <MessageSquare size={13} aria-hidden="true" />
                          <span>Chat</span>
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* 04 // Quick Access Modules */}
      <section className="pd-section" aria-label="Freelancer quick modules">
        <div className="pd-section-head">
          <div className="pd-eyebrow" style={{ marginBottom: 0 }}>
            <span className="pd-eyebrow__dot" aria-hidden="true" />
            <span className="pd-eyebrow__rule" aria-hidden="true" />
            <span>04 // Workspace Modules</span>
          </div>
          <Link href="/freelancer/profile" className="cx-text-link">
            <span>Open Profile</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="cx-portals-grid">
          <Link href="/freelancer/profile" className="cx-portal-card cx-spotlight pd-module-card">
            <div className="cx-portal-card__top">
              <span>MOD 01</span>
              <span className="pd-role-pill">IDENTITY</span>
            </div>
            <div>
              <h3 className="cx-portal-card__heading" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <ShieldCheck size={17} style={{ color: "var(--pd-accent)" }} />
                <span>Profile &amp; Skills</span>
              </h3>
              <p className="cx-portal-card__desc">
                {profile
                  ? `${(profile.skills || []).length} skills · ${(profile.education || []).length} education · ${(profile.experience || []).length} roles · ${(profile.portfolio_items || []).length} portfolio items`
                  : "Set up your headline, skills, education, experience, and portfolio."}
              </p>
            </div>
            <div className="cx-portal-card__bottom">
              <span>EDIT PROFILE</span>
              <span aria-hidden="true">↗</span>
            </div>
          </Link>

          <div className="cx-portal-card cx-spotlight pd-module-card">
            <div className="cx-portal-card__top">
              <span>MOD 02</span>
              <span className="pd-role-pill">{profile?.is_public ? "PUBLIC" : "PRIVATE"}</span>
            </div>
            <div>
              <h3 className="cx-portal-card__heading" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Sparkles size={17} style={{ color: "var(--pd-accent)" }} />
                <span>Profile Visibility</span>
              </h3>
              <p className="cx-portal-card__desc">
                {profile
                  ? profile.is_public
                    ? "Your published profile is visible to clients in Freelancer Discovery."
                    : "Your profile is currently hidden as a private draft."
                  : "Create your profile first to control client visibility."}
              </p>
            </div>
            <div className="cx-portal-card__bottom">
              {profile ? (
                <button
                  type="button"
                  className="pd-inline-btn"
                  onClick={toggleVisibility}
                  disabled={toggling}
                >
                  {toggling ? "UPDATING…" : profile.is_public ? "SWITCH TO PRIVATE DRAFT" : "PUBLISH TO CLIENTS"}
                </button>
              ) : (
                <span>CREATE PROFILE FIRST</span>
              )}
              <span aria-hidden="true">→</span>
            </div>
          </div>

          <Link href="/freelancer/assistant" className="cx-portal-card cx-spotlight pd-module-card">
            <div className="cx-portal-card__top">
              <span>MOD 03</span>
              <span className="pd-role-pill">ASSIST</span>
            </div>
            <div>
              <h3 className="cx-portal-card__heading" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <ScanSearch size={17} style={{ color: "var(--pd-accent)" }} />
                <span>Project Assistant</span>
              </h3>
              <p className="cx-portal-card__desc">
                Ask focused clarifying questions against read-only approved briefs before starting work.
              </p>
            </div>
            <div className="cx-portal-card__bottom">
              <span>OPEN ASSISTANT</span>
              <span aria-hidden="true">↗</span>
            </div>
          </Link>
        </div>
      </section>

      {/* 05 // Health & Connectivity */}
      <section className="pd-section" aria-label="Project health and system status">
        <div className="pd-eyebrow" style={{ marginBottom: "0.25rem" }}>
          <span className="pd-eyebrow__dot" aria-hidden="true" />
          <span className="pd-eyebrow__rule" aria-hidden="true" />
          <span>05 // Health &amp; Connectivity</span>
        </div>
        <ProjectHealthCard role="freelancer" />
        <BackendStatusCard />
      </section>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerDashboardPage() {
  return (
    <WorkspaceShell
      title="Freelancer Dashboard"
      description="Manage your professional profile, control visibility, and explore client opportunities."
      breadcrumbs={[{ label: "Freelancer Dashboard" }]}
      hidePageHeader
    >
      <RoleGuard requiredRole="freelancer">
        <FreelancerDashboardContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
