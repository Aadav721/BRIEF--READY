"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import BackendStatusCard from "@/components/dashboard/BackendStatusCard";
import ProjectHealthCard from "@/components/collaboration/ProjectHealthCard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { SkeletonLine } from "@/components/common/Skeleton";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  getFreelancerOnboardingStatus,
  getFreelancerProfile,
  listOpenOpportunities,
  listOwnCertificates,
  listSelections,
  saveFreelancerProfile,
} from "@/lib/api";
import {
  ShieldCheckIcon,
  FileTextIcon,
  SearchCheckIcon,
  ArrowRightIcon,
  AwardIcon,
  LayersIcon,
  SparklesIcon,
} from "@/components/common/Icons";

function FreelancerDashboardContent() {
  const { user, platformProfile, getAccessToken } = useAuth();
  const idStatus = platformProfile?.identity_verification_status ?? "UNVERIFIED";

  const [profile, setProfile] = useState(null);
  const [certs, setCerts] = useState([]);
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
      if (!token || !active) return;
      const [pRes, cRes, oRes, sRes, obRes] = await Promise.all([
        getFreelancerProfile(token),
        listOwnCertificates(token),
        listOpenOpportunities(token),
        listSelections(token),
        getFreelancerOnboardingStatus(token),
      ]);
      if (!active) return;
      if (pRes.ok) setProfile(pRes.data?.profile || null);
      if (cRes.ok && Array.isArray(cRes.data?.certificates)) setCerts(cRes.data.certificates);
      if (oRes.ok && Array.isArray(oRes.data?.opportunities)) setOpportunities(oRes.data.opportunities);
      if (sRes.ok && Array.isArray(sRes.data?.selections)) setSelections(sRes.data.selections);
      if (obRes.ok && obRes.data?.steps) setOnboarding(obRes.data);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [getAccessToken]);

  const certCounts = certs.reduce(
    (acc, c) => {
      const st = String(c.verification_status || "PENDING").toLowerCase();
      if (st in acc) acc[st] += 1;
      return acc;
    },
    { verified: 0, pending: 0, rejected: 0, unverified: 0 }
  );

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
    "there";

  return (
    <div className="analysis-stack">
      {/* Personalized Welcome Banner */}
      <section className="dash-hero dash-hero--freelancer" aria-label="Freelancer welcome overview">
        <div className="dash-hero__glow" aria-hidden="true" />
        <div className="dash-hero__copy">
          <span className="dash-hero__eyebrow">
            <span className="br-live-dot" aria-hidden="true" />
            FREELANCER WORKSPACE · VERIFIED LANE
          </span>
          <h2 className="dash-hero__title">Welcome back, {greetingName}</h2>
          <p className="dash-hero__subtitle">
            Keep your profile and certificates sharp, monitor invitations, and review open
            client project summaries safely.
          </p>
        </div>
        <div className="dash-hero__actions">
          <Link href="/freelancer/projects" className="btn btn--primary">
            <LayersIcon size={15} />
            <span>Active Projects</span>
          </Link>
          {profile && (
            <button type="button" className="btn btn--secondary" onClick={toggleVisibility} disabled={toggling}>
              {toggling ? "Updating…" : profile.is_public ? "Public · Hide Draft" : "Private · Publish"}
            </button>
          )}
        </div>
      </section>

      {/* Dynamic Real-Data KPI Strip */}
      <section className="kpi-grid" aria-label="Real-time freelancer statistics">
        <article className="kpi-card">
          <div className="kpi-card__head">
            <span className="kpi-card__label">Open Projects</span>
            <span className="kpi-card__icon kpi-card__icon--blue"><SparklesIcon size={17} /></span>
          </div>
          <div className="kpi-card__value">
            {loading ? <SkeletonLine width="48px" height={30} /> : opportunities.length}
          </div>
          <span className="kpi-card__hint">Published client summaries</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-card__head">
            <span className="kpi-card__label">Assignments</span>
            <span className="kpi-card__icon kpi-card__icon--violet"><LayersIcon size={17} /></span>
          </div>
          <div className="kpi-card__value">
            {loading ? <SkeletonLine width="48px" height={30} /> : selections.length}
          </div>
          <span className="kpi-card__hint">Invitations &amp; active selections</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-card__head">
            <span className="kpi-card__label">Certificates</span>
            <span className="kpi-card__icon kpi-card__icon--cyan"><FileTextIcon size={17} /></span>
          </div>
          <div className="kpi-card__value">
            {loading ? <SkeletonLine width="48px" height={30} /> : certs.length}
          </div>
          <span className="kpi-card__hint">Stored privately via RLS</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-card__head">
            <span className="kpi-card__label">Verified Certs</span>
            <span className="kpi-card__icon kpi-card__icon--cyan"><AwardIcon size={17} /></span>
          </div>
          <div className="kpi-card__value">
            {loading ? <SkeletonLine width="48px" height={30} /> : certCounts.verified}
          </div>
          <span className="kpi-card__hint">Confirmed issuer badges</span>
        </article>
      </section>

      <section className="card" aria-label="Freelancer registration progress">
        <div className="card-header">
          <div>
            <h2 className="card-title">Registration Progress</h2>
            <p className="card-subtitle">
              Saved directly in PostgreSQL — persists across refreshes, logout, and login.
            </p>
          </div>
          <Link
            href={`/signup/freelancer?step=${onboarding?.next_incomplete_step ?? 2}`}
            className="btn btn--primary btn--sm"
          >
            {onboarding?.all_submitted ? "Review Steps" : "Continue Setup"}
          </Link>
        </div>
        <div className="compare-table-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th>Step</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>1. Account</td>
                <td><StatusBadge label="Completed" variant="connected" className="status-badge--compact" /></td>
                <td><span className="card-subtitle">Verified email &amp; Freelancer role locked</span></td>
              </tr>
              <tr>
                <td>2. Profile</td>
                <td>
                  <StatusBadge
                    label={onboarding?.steps?.profile?.status === "COMPLETED" ? "Completed" : onboarding?.steps?.profile?.status === "IN_PROGRESS" ? "In Progress" : "Not Started"}
                    variant={onboarding?.steps?.profile?.status === "COMPLETED" ? "connected" : "connecting"}
                    className="status-badge--compact"
                  />
                </td>
                <td>
                  <Link href="/signup/freelancer?step=2" className="inline-link">
                    {onboarding?.steps?.profile?.status === "COMPLETED" ? "Edit Profile →" : "Complete Step 2 →"}
                  </Link>
                </td>
              </tr>
              <tr>
                <td>3. Certificate</td>
                <td>
                  <StatusBadge
                    label={onboarding?.steps?.certificate?.status === "COMPLETED" ? `Completed (${onboarding.steps.certificate.count})` : "Not Started"}
                    variant={onboarding?.steps?.certificate?.status === "COMPLETED" ? "connected" : "connecting"}
                    className="status-badge--compact"
                  />
                </td>
                <td>
                  <Link href="/signup/freelancer?step=3" className="inline-link">
                    {onboarding?.steps?.certificate?.status === "COMPLETED" ? "Upload Another →" : "Complete Step 3 →"}
                  </Link>
                </td>
              </tr>
              <tr>
                <td>4. Verification</td>
                <td>
                  <StatusBadge
                    label={onboarding?.steps?.verification?.status || "NOT_STARTED"}
                    variant={
                      onboarding?.steps?.verification?.status === "VERIFIED"
                        ? "connected"
                        : onboarding?.steps?.verification?.status === "PENDING"
                          ? "connecting"
                          : onboarding?.steps?.verification?.status === "REJECTED"
                            ? "unavailable"
                            : "neutral"
                    }
                    className="status-badge--compact"
                  />
                </td>
                <td>
                  <Link href="/freelancer/certificates" className="inline-link">
                    View Verification Details →
                  </Link>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="verification-pair-grid" aria-label="Verification status overview">
        <div className="card verification-indicator-card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Identity Verification</h2>
              <p className="card-subtitle">Separate from certificate verification.</p>
            </div>
            <ShieldCheckIcon size={20} />
          </div>
          <StatusBadge
            label={idStatus}
            variant={idStatus === "VERIFIED" ? "connected" : idStatus === "PENDING" ? "connecting" : "neutral"}
          />
        </div>

        <div className="card verification-indicator-card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Certificate Verification</h2>
              <p className="card-subtitle">Only Verified certificates display a Verified badge.</p>
            </div>
            <Link href="/freelancer/certificates" className="btn btn--secondary btn--sm">
              Manage
            </Link>
          </div>
          <div className="badge-row">
            <StatusBadge label={`Verified: ${certCounts.verified}`} variant={certCounts.verified > 0 ? "connected" : "neutral"} className="status-badge--compact" />
            <StatusBadge label={`Pending: ${certCounts.pending}`} variant="connecting" className="status-badge--compact" />
            <StatusBadge label={`Unverified: ${certCounts.unverified}`} variant="neutral" className="status-badge--compact" />
            {certCounts.rejected > 0 && (
              <StatusBadge label={`Rejected: ${certCounts.rejected}`} variant="unavailable" className="status-badge--compact" />
            )}
          </div>
        </div>
      </section>

      <section className="workflow-grid" aria-label="Freelancer quick actions">
        <Link href="/freelancer/profile" className="workflow-card">
          <div className="workflow-card__icon">
            <ShieldCheckIcon size={20} />
          </div>
          <h2 className="workflow-card__title">Profile &amp; Skills</h2>
          <p className="workflow-card__desc">
            {profile
              ? `${(profile.skills || []).length} skills · ${(profile.education || []).length} education · ${(profile.experience || []).length} roles · ${(profile.portfolio_items || []).length} portfolio items`
              : "Set up your headline, skills, education, experience, and portfolio."}
          </p>
          <span className="workflow-card__link">
            Edit Profile <ArrowRightIcon size={14} />
          </span>
        </Link>

        <Link href="/freelancer/certificates" className="workflow-card">
          <div className="workflow-card__icon workflow-card__icon--blue">
            <FileTextIcon size={20} />
          </div>
          <h2 className="workflow-card__title">Certificates ({certs.length})</h2>
          <p className="workflow-card__desc">
            Upload PDF/PNG/JPEG certificates privately, inspect checks, and resubmit when needed.
          </p>
          <span className="workflow-card__link">
            Open Verification Center <ArrowRightIcon size={14} />
          </span>
        </Link>

        <div className="workflow-card">
          <div className="workflow-card__icon workflow-card__icon--green">
            <SearchCheckIcon size={20} />
          </div>
          <h2 className="workflow-card__title">Profile Visibility</h2>
          <p className="workflow-card__desc">
            {profile
              ? profile.is_public
                ? "Your published profile and non-rejected certificate badges appear to clients."
                : "Your profile is currently hidden as a private draft."
              : "Create your profile first to control client visibility."}
          </p>
          {profile && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={toggleVisibility} disabled={toggling}>
              {toggling ? "Updating…" : profile.is_public ? "Switch to Private Draft" : "Publish to Clients"}
            </button>
          )}
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Available Client Projects ({opportunities.length})</h2>
            <p className="card-subtitle">
              Sanitized OPEN / IN_SELECTION project summaries shared with authenticated freelancers (private drafts, docs &amp; budgets excluded).
            </p>
          </div>
          <Link href="/freelancer/projects" className="btn btn--secondary btn--sm">
            Open Projects Workspace →
          </Link>
        </div>
        {loading ? (
          <div className="dash-skeleton-stack">
            <SkeletonLine height={64} />
            <SkeletonLine height={64} />
          </div>
        ) : opportunities.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state__icon">
              <SearchCheckIcon size={24} />
            </div>
            <h3 className="empty-state__title">No open projects published yet</h3>
            <p className="empty-state__desc">
              Real client listings will appear here automatically as soon as they are published.
            </p>
          </div>
        ) : (
          <div className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {opportunities.map((op) => (
              <article key={op.project_id} className="project-row-card">
                <div className="card-header">
                  <div>
                    <h3 className="card-title">{op.title}</h3>
                    <p className="card-subtitle">
                      {op.organization_name ? `${op.organization_name} · ` : ""}
                      {op.deadline ? `Deadline: ${op.deadline}` : "Deadline: To Be Confirmed"}
                    </p>
                  </div>
                  <StatusBadge label={op.status} variant="accent" className="status-badge--compact" />
                </div>
                <p className="project-row-card__desc">{op.summary}</p>
                {Array.isArray(op.required_skills) && op.required_skills.length > 0 && (
                  <div className="badge-row">
                    {op.required_skills.map((s) => (
                      <span key={s} className="skill-chip">{s}</span>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {selections.length > 0 && (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Project Invitations &amp; Assignments ({selections.length})</h2>
            <Link href="/freelancer/projects" className="inline-link">Manage Projects →</Link>
          </div>
          <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
            {selections.map((inv) => {
              const wf = inv.workflow_status || inv.selection_status;
              return (
                <li key={inv.id} className="brief-item-row">
                  <div>
                    <strong>{inv.shared_project_title}</strong>
                    <p className="card-subtitle">
                      {inv.shared_organization_name ? `${inv.shared_organization_name} · ` : ""}
                      {inv.shared_deadline ? `Deadline: ${inv.shared_deadline}` : "Deadline: To Be Confirmed"}
                    </p>
                  </div>
                  <StatusBadge
                    label={wf}
                    variant={wf === "COMPLETED" ? "confirmed" : wf === "ACCEPTED" || wf === "WORK_IN_PROGRESS" ? "connected" : "accent"}
                    className="status-badge--compact"
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <ProjectHealthCard role="freelancer" />
      <BackendStatusCard />
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerDashboardPage() {
  return (
    <WorkspaceShell
      title="Freelancer Dashboard"
      description="Manage your professional profile, verify certificates, control visibility, and explore client opportunities."
      breadcrumbs={[{ label: "Freelancer Dashboard" }]}
      actions={
        <Link href="/freelancer/certificates" className="btn btn--primary">
          <FileTextIcon size={17} />
          <span>Manage Certificates</span>
        </Link>
      }
    >
      <RoleGuard requiredRole="freelancer">
        <FreelancerDashboardContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
