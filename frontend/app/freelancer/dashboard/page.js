"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  Eye,
  FileText,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import BackendStatusCard from "@/components/dashboard/BackendStatusCard";
import ProjectHealthCard from "@/components/collaboration/ProjectHealthCard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import OrbitalSculpture3D from "@/components/workspace/OrbitalSculpture3D";
import {
  AnimatedCounter,
  MagneticWrap,
  OrbitalProgressRing,
  ParallaxFloat,
  SpotlightCard,
  StaggerGroup,
  StaggerItem,
} from "@/components/workspace/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  getFreelancerOnboardingStatus,
  getFreelancerProfile,
  listOpenOpportunities,
  listOwnCertificates,
  listSelections,
  saveFreelancerProfile,
} from "@/lib/api";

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
      if (!active) return;
      if (!token) {
        setLoading(false);
        return;
      }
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

  const onboardingPct = useMemo(() => {
    let done = 1; // Step 1 Account verified
    if (onboarding?.steps?.profile?.status === "COMPLETED") done += 1;
    if (onboarding?.steps?.certificate?.status === "COMPLETED") done += 1;
    if (onboarding?.steps?.verification?.status === "VERIFIED") done += 1;
    return Math.round((done / 4) * 100);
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
    "Specialist";

  const totalCerts = Math.max(1, certs.length);

  return (
    <div className="analysis-stack">
      {/* Executive Prism Hero + Floating 3D Nested Octahedron */}
      <section className="wsc-hero wsc-hero--prism" aria-label="Freelancer overview hero">
        <div>
          <span className="wsc-eyebrow">
            <span className="wsc-eyebrow__dot" aria-hidden="true" />
            Freelancer Lane · {profile?.is_public ? "Published Publicly" : "Private Draft"}
          </span>
          <h2 className="wsc-hero__title">
            Welcome back, <em>{greetingName}</em>
          </h2>
          <p className="wsc-hero__copy">
            Elevate your verified portfolio, monitor certificate checks transparently, and deliver
            cleanly on matched client assignments inside your isolated workspace.
          </p>
          <div className="wsc-hero__actions">
            <MagneticWrap>
              <Link href="/freelancer/projects" className="btn btn--primary">
                <Layers size={15} />
                <span>Active Projects</span>
              </Link>
            </MagneticWrap>
            {profile && (
              <button
                type="button"
                className="btn btn--secondary"
                onClick={toggleVisibility}
                disabled={toggling}
              >
                <Eye size={15} />
                <span>
                  {toggling
                    ? "Updating…"
                    : profile.is_public
                      ? "Set Private Draft"
                      : "Publish Profile"}
                </span>
              </button>
            )}
          </div>
          <div className="wsc-hero__meta">
            <span>IDENTITY · {idStatus}</span>
            <span>{certs.length} CERTIFICATE(S)</span>
            <span>{opportunities.length} OPEN OPPORTUNITIES</span>
          </div>
        </div>

        <ParallaxFloat offset={16} className="wsc-hero__visual">
          <OrbitalSculpture3D variant="prism" size={280} label="Credential Prism · 3D" />
        </ParallaxFloat>
      </section>

      {/* Floating Glass KPI Row */}
      <StaggerGroup className="wsc-kpi-grid" delay={0.04}>
        <StaggerItem>
          <SpotlightCard tilt tone="cyan" className="wsc-kpi-card">
            <div className="wsc-kpi-card__top">
              <span className="wsc-kpi-card__label">Open Opportunities</span>
              <span className="wsc-kpi-card__icon wsc-kpi-card__icon--cyan">
                <Compass size={16} />
              </span>
            </div>
            <span className="wsc-kpi-card__value">
              {loading ? <span className="ws-shimmer" style={{ width: 52, height: 36 }} /> : <AnimatedCounter value={opportunities.length} />}
            </span>
            <span className="wsc-kpi-card__hint">Sanitized client summaries</span>
            <div className="wsc-kpi-card__meter" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: opportunities.length > 0 ? `${Math.min(100, opportunities.length * 16)}%` : "8%" }}
                transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </SpotlightCard>
        </StaggerItem>

        <StaggerItem>
          <SpotlightCard tilt tone="violet" className="wsc-kpi-card">
            <div className="wsc-kpi-card__top">
              <span className="wsc-kpi-card__label">Assignments</span>
              <span className="wsc-kpi-card__icon">
                <Layers size={16} />
              </span>
            </div>
            <span className="wsc-kpi-card__value">
              {loading ? <span className="ws-shimmer" style={{ width: 52, height: 36 }} /> : <AnimatedCounter value={selections.length} />}
            </span>
            <span className="wsc-kpi-card__hint">Invitations &amp; active work</span>
            <div className="wsc-kpi-card__meter" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: selections.length > 0 ? `${Math.min(100, selections.length * 25)}%` : "8%" }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </SpotlightCard>
        </StaggerItem>

        <StaggerItem>
          <SpotlightCard tilt tone="blue" className="wsc-kpi-card">
            <div className="wsc-kpi-card__top">
              <span className="wsc-kpi-card__label">Certificates</span>
              <span className="wsc-kpi-card__icon wsc-kpi-card__icon--blue">
                <Award size={16} />
              </span>
            </div>
            <span className="wsc-kpi-card__value">
              {loading ? <span className="ws-shimmer" style={{ width: 52, height: 36 }} /> : <AnimatedCounter value={certs.length} />}
            </span>
            <span className="wsc-kpi-card__hint">Stored in private buckets</span>
            <div className="wsc-kpi-card__meter" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: certs.length > 0 ? `${Math.min(100, certs.length * 25)}%` : "8%" }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </SpotlightCard>
        </StaggerItem>

        <StaggerItem>
          <SpotlightCard tilt tone="amber" className="wsc-kpi-card">
            <div className="wsc-kpi-card__top">
              <span className="wsc-kpi-card__label">Verified Badges</span>
              <span className="wsc-kpi-card__icon wsc-kpi-card__icon--amber">
                <CheckCircle2 size={16} />
              </span>
            </div>
            <span className="wsc-kpi-card__value">
              {loading ? <span className="ws-shimmer" style={{ width: 52, height: 36 }} /> : <AnimatedCounter value={certCounts.verified} />}
            </span>
            <span className="wsc-kpi-card__hint">Confirmed issuer records</span>
            <div className="wsc-kpi-card__meter" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: certs.length > 0 ? `${Math.max(8, Math.round((certCounts.verified / totalCerts) * 100))}%` : "8%" }}
                transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </SpotlightCard>
        </StaggerItem>
      </StaggerGroup>

      {/* Orbital Stepper Timeline — Registration Progress */}
      <section className="card" aria-label="Freelancer registration progress">
        <div className="card-header">
          <div style={{ display: "flex", alignItems: "center", gap: "1.1rem", flexWrap: "wrap" }}>
            <OrbitalProgressRing percent={onboardingPct} size={80} stroke={6} sublabel="READY" />
            <div>
              <h2 className="card-title">Onboarding Mission Pipeline</h2>
              <p className="card-subtitle">
                Saved directly in PostgreSQL — persists across refreshes, logout, and login.
              </p>
            </div>
          </div>
          <Link
            href={`/signup/freelancer?step=${onboarding?.next_incomplete_step ?? 2}`}
            className="btn btn--primary btn--sm"
          >
            {onboarding?.all_submitted ? "Review Steps" : "Continue Setup"}
          </Link>
        </div>

        <div className="wsc-stepper">
          <div className="wsc-stepper__node is-done">
            <span className="wsc-stepper__idx">STAGE 01</span>
            <strong>Account</strong>
            <StatusBadge label="Completed" variant="connected" className="status-badge--compact" />
            <span className="card-subtitle">Verified email &amp; role locked</span>
          </div>

          <div className={`wsc-stepper__node ${onboarding?.steps?.profile?.status === "COMPLETED" ? "is-done" : ""}`}>
            <span className="wsc-stepper__idx">STAGE 02</span>
            <strong>Profile</strong>
            <StatusBadge
              label={
                onboarding?.steps?.profile?.status === "COMPLETED"
                  ? "Completed"
                  : onboarding?.steps?.profile?.status === "IN_PROGRESS"
                    ? "In Progress"
                    : "Not Started"
              }
              variant={onboarding?.steps?.profile?.status === "COMPLETED" ? "connected" : "connecting"}
              className="status-badge--compact"
            />
            <Link href="/signup/freelancer?step=2" className="inline-link" style={{ fontSize: "0.78rem", alignSelf: "flex-start" }}>
              {onboarding?.steps?.profile?.status === "COMPLETED" ? "Edit Profile →" : "Complete Step 2 →"}
            </Link>
          </div>

          <div className={`wsc-stepper__node ${onboarding?.steps?.certificate?.status === "COMPLETED" ? "is-done" : ""}`}>
            <span className="wsc-stepper__idx">STAGE 03</span>
            <strong>Certificate</strong>
            <StatusBadge
              label={onboarding?.steps?.certificate?.status === "COMPLETED" ? `Uploaded (${onboarding.steps.certificate.count})` : "Not Started"}
              variant={onboarding?.steps?.certificate?.status === "COMPLETED" ? "connected" : "connecting"}
              className="status-badge--compact"
            />
            <Link href="/signup/freelancer?step=3" className="inline-link" style={{ fontSize: "0.78rem", alignSelf: "flex-start" }}>
              {onboarding?.steps?.certificate?.status === "COMPLETED" ? "Upload Another →" : "Complete Step 3 →"}
            </Link>
          </div>

          <div className={`wsc-stepper__node ${onboarding?.steps?.verification?.status === "VERIFIED" ? "is-done" : ""}`}>
            <span className="wsc-stepper__idx">STAGE 04</span>
            <strong>Verification</strong>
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
            <Link href="/freelancer/certificates" className="inline-link" style={{ fontSize: "0.78rem", alignSelf: "flex-start" }}>
              View Details →
            </Link>
          </div>
        </div>
      </section>

      {/* Dual Verification Status Panels + Real Breakdown Bar */}
      <section className="verification-pair-grid" aria-label="Verification status overview">
        <div className="card verification-indicator-card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Identity Verification</h2>
              <p className="card-subtitle">Separate from certificate verification.</p>
            </div>
            <ShieldCheck size={18} style={{ color: "#6ef5eb" }} />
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
          {certs.length > 0 && (
            <div className="wsc-dist-bar" style={{ marginTop: "0.85rem" }} role="img" aria-label="Certificate status breakdown">
              {certCounts.verified > 0 && (
                <div className="wsc-dist-bar__seg" style={{ width: `${(certCounts.verified / totalCerts) * 100}%`, background: "#00d6c9" }} />
              )}
              {certCounts.pending > 0 && (
                <div className="wsc-dist-bar__seg" style={{ width: `${(certCounts.pending / totalCerts) * 100}%`, background: "#f59e0b" }} />
              )}
              {certCounts.unverified > 0 && (
                <div className="wsc-dist-bar__seg" style={{ width: `${(certCounts.unverified / totalCerts) * 100}%`, background: "#6f80a3" }} />
              )}
              {certCounts.rejected > 0 && (
                <div className="wsc-dist-bar__seg" style={{ width: `${(certCounts.rejected / totalCerts) * 100}%`, background: "#f43f5e" }} />
              )}
            </div>
          )}
        </div>
      </section>

      {/* Portal Quick Actions */}
      <StaggerGroup className="workflow-grid" delay={0.05}>
        <StaggerItem>
          <Link href="/freelancer/profile" className="workflow-card" style={{ height: "100%" }}>
            <div className="workflow-card__icon">
              <ShieldCheck size={18} />
            </div>
            <h2 className="workflow-card__title">Profile &amp; Skills</h2>
            <p className="workflow-card__desc">
              {profile
                ? `${(profile.skills || []).length} skills · ${(profile.education || []).length} education · ${(profile.experience || []).length} roles · ${(profile.portfolio_items || []).length} portfolio items`
                : "Set up your headline, skills, education, experience, and portfolio."}
            </p>
            <span className="workflow-card__link">
              Edit Profile <ArrowRight size={14} />
            </span>
          </Link>
        </StaggerItem>

        <StaggerItem>
          <Link href="/freelancer/certificates" className="workflow-card" style={{ height: "100%" }}>
            <div className="workflow-card__icon workflow-card__icon--blue">
              <FileText size={18} />
            </div>
            <h2 className="workflow-card__title">Certificates ({certs.length})</h2>
            <p className="workflow-card__desc">
              Upload PDF/PNG/JPEG certificates privately, inspect checks, and resubmit when needed.
            </p>
            <span className="workflow-card__link">
              Open Verification Center <ArrowRight size={14} />
            </span>
          </Link>
        </StaggerItem>

        <StaggerItem>
          <div className="workflow-card" style={{ height: "100%" }}>
            <div className="workflow-card__icon workflow-card__icon--green">
              <Sparkles size={18} />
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
        </StaggerItem>
      </StaggerGroup>

      {/* Open Opportunities */}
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
          <div className="ws-skeleton-stack">
            <span className="ws-shimmer" style={{ width: "100%", height: 56 }} />
            <span className="ws-shimmer" style={{ width: "100%", height: 56 }} />
          </div>
        ) : opportunities.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state__icon">
              <Compass size={22} />
            </div>
            <h3 className="empty-state__title">No open client projects yet</h3>
            <p className="empty-state__desc">
              Real client listings will appear here automatically when published.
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
        <MagneticWrap>
          <Link href="/freelancer/certificates" className="btn btn--primary">
            <Award size={16} />
            <span>Manage Certificates</span>
          </Link>
        </MagneticWrap>
      }
    >
      <RoleGuard requiredRole="freelancer">
        <FreelancerDashboardContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
