"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Compass,
  DollarSign,
  FileText,
  Layers,
  Plus,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import BackendStatusCard from "@/components/dashboard/BackendStatusCard";
import ProjectHealthCard from "@/components/collaboration/ProjectHealthCard";
import StatusBadge from "@/components/common/StatusBadge";
import OrbitalSculpture3D from "@/components/workspace/OrbitalSculpture3D";
import {
  AnimatedCounter,
  MagneticWrap,
  ParallaxFloat,
  SpotlightCard,
  StaggerGroup,
  StaggerItem,
} from "@/components/workspace/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  discoverFreelancers,
  getClientProfile,
  listClientProjects,
  listSelections,
} from "@/lib/api";

function ClientDashboardContent() {
  const { user, platformProfile, getAccessToken } = useAuth();
  const { hasSessionDraft, hasLiveAnalysis, projectTitle, submittedAt } = useWorkspace();

  const [clientProfile, setClientProfile] = useState(null);
  const [projects, setProjects] = useState([]);
  const [selections, setSelections] = useState([]);
  const [freelancers, setFreelancers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!active) return;
      if (!token) {
        setLoading(false);
        return;
      }
      const [cpRes, prRes, selRes, frRes] = await Promise.all([
        getClientProfile(token),
        listClientProjects(token),
        listSelections(token),
        discoverFreelancers({}, token),
      ]);
      if (!active) return;
      if (cpRes.ok) setClientProfile(cpRes.data?.profile || null);
      if (prRes.ok && Array.isArray(prRes.data?.projects)) setProjects(prRes.data.projects);
      if (selRes.ok && Array.isArray(selRes.data?.selections)) setSelections(selRes.data.selections);
      if (frRes.ok && Array.isArray(frRes.data?.freelancers)) setFreelancers(frRes.data.freelancers);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [getAccessToken]);

  const activeProjectsCount = projects.filter(
    (p) =>
      p.status === "OPEN" ||
      p.status === "ASSIGNED" ||
      p.status === "WORK_IN_PROGRESS" ||
      p.status === "SUBMITTED_FOR_REVIEW"
  ).length;

  const statusBreakdown = useMemo(() => {
    const counts = { open: 0, progress: 0, review: 0, completed: 0 };
    for (const p of projects) {
      if (p.status === "COMPLETED") counts.completed += 1;
      else if (p.status === "SUBMITTED_FOR_REVIEW") counts.review += 1;
      else if (p.status === "ASSIGNED" || p.status === "WORK_IN_PROGRESS") counts.progress += 1;
      else counts.open += 1;
    }
    return counts;
  }, [projects]);

  const greetingName =
    clientProfile?.contact_name ||
    platformProfile?.display_name ||
    user?.user_metadata?.full_name ||
    "Commander";

  const totalP = Math.max(1, projects.length);

  return (
    <div className="analysis-stack">
      {/* Immersive Cosmic Command Hero + Interactive Floating 3D Icosahedron */}
      <section className="wsc-hero" aria-label="Client overview hero">
        <div>
          <span className="wsc-eyebrow">
            <span className="wsc-eyebrow__dot" aria-hidden="true" />
            Client Command · Verified Scope
          </span>
          <h2 className="wsc-hero__title">
            Welcome back, <em>{greetingName}</em>
          </h2>
          <p className="wsc-hero__copy">
            Transform ambiguous incoming requests into crystal-clear, quote-verified project
            briefs and coordinate delivery with matched freelancers across your isolated workspace.
          </p>
          <div className="wsc-hero__actions">
            <MagneticWrap>
              <Link href="/create" className="btn btn--primary">
                <Plus size={16} />
                <span>New AI Request</span>
              </Link>
            </MagneticWrap>
            <Link href="/client/projects" className="btn btn--secondary">
              <Layers size={15} />
              <span>Create Project</span>
            </Link>
          </div>
          <div className="wsc-hero__meta">
            <span>RLS ISOLATION · ACTIVE</span>
            <span>GEMINI AI · VERBATIM CHECK</span>
            <span>{loading ? "SYNCING…" : `${projects.length} PROJECTS TRACKED`}</span>
          </div>
        </div>

        <ParallaxFloat offset={16} className="wsc-hero__visual">
          <OrbitalSculpture3D
            variant="icosahedron"
            size={280}
            label="Scope Core · 3D"
          />
        </ParallaxFloat>
      </section>

      {/* Floating Glass KPI Telemetry Row (strictly real backend counts) */}
      <StaggerGroup className="wsc-kpi-grid" delay={0.04}>
        <StaggerItem>
          <SpotlightCard tilt tone="violet" className="wsc-kpi-card">
            <div className="wsc-kpi-card__top">
              <span className="wsc-kpi-card__label">Total Projects</span>
              <span className="wsc-kpi-card__icon">
                <Layers size={16} />
              </span>
            </div>
            <span className="wsc-kpi-card__value">
              {loading ? <span className="ws-shimmer" style={{ width: 52, height: 36 }} /> : <AnimatedCounter value={projects.length} />}
            </span>
            <span className="wsc-kpi-card__hint">Saved under your RLS account</span>
            <div className="wsc-kpi-card__meter" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: projects.length > 0 ? "100%" : "8%" }}
                transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </SpotlightCard>
        </StaggerItem>

        <StaggerItem>
          <SpotlightCard tilt tone="cyan" className="wsc-kpi-card">
            <div className="wsc-kpi-card__top">
              <span className="wsc-kpi-card__label">Open / Active</span>
              <span className="wsc-kpi-card__icon wsc-kpi-card__icon--cyan">
                <Compass size={16} />
              </span>
            </div>
            <span className="wsc-kpi-card__value">
              {loading ? <span className="ws-shimmer" style={{ width: 52, height: 36 }} /> : <AnimatedCounter value={activeProjectsCount} />}
            </span>
            <span className="wsc-kpi-card__hint">In selection, progress, or review</span>
            <div className="wsc-kpi-card__meter" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: `${projects.length > 0 ? Math.max(10, Math.round((activeProjectsCount / totalP) * 100)) : 8}%` }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </SpotlightCard>
        </StaggerItem>

        <StaggerItem>
          <SpotlightCard tilt tone="blue" className="wsc-kpi-card">
            <div className="wsc-kpi-card__top">
              <span className="wsc-kpi-card__label">Selections</span>
              <span className="wsc-kpi-card__icon wsc-kpi-card__icon--blue">
                <ShieldCheck size={16} />
              </span>
            </div>
            <span className="wsc-kpi-card__value">
              {loading ? <span className="ws-shimmer" style={{ width: 52, height: 36 }} /> : <AnimatedCounter value={selections.length} />}
            </span>
            <span className="wsc-kpi-card__hint">Shortlisted or assigned talent</span>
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
          <SpotlightCard tilt tone="amber" className="wsc-kpi-card">
            <div className="wsc-kpi-card__top">
              <span className="wsc-kpi-card__label">Discover Talent</span>
              <span className="wsc-kpi-card__icon wsc-kpi-card__icon--amber">
                <Users size={16} />
              </span>
            </div>
            <span className="wsc-kpi-card__value">
              {loading ? <span className="ws-shimmer" style={{ width: 52, height: 36 }} /> : <AnimatedCounter value={freelancers.length} />}
            </span>
            <span className="wsc-kpi-card__hint">Published profiles to compare</span>
            <div className="wsc-kpi-card__meter" aria-hidden="true">
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: freelancers.length > 0 ? `${Math.min(100, freelancers.length * 14)}%` : "8%" }}
                transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </SpotlightCard>
        </StaggerItem>
      </StaggerGroup>

      {/* Real-Data Project Pipeline Visualization */}
      {!loading && projects.length > 0 && (
        <section className="card" aria-label="Project status distribution">
          <div className="card-header" style={{ marginBottom: "0.75rem" }}>
            <div>
              <h2 className="card-title">Live Pipeline Distribution</h2>
              <p className="card-subtitle">Computed directly from your {projects.length} saved Supabase project(s).</p>
            </div>
            <StatusBadge label={`${statusBreakdown.completed} Completed`} variant="confirmed" className="status-badge--compact" />
          </div>
          <div className="wsc-dist-bar" role="img" aria-label="Project pipeline status chart">
            {statusBreakdown.open > 0 && (
              <div className="wsc-dist-bar__seg" style={{ width: `${(statusBreakdown.open / totalP) * 100}%`, background: "#7657ff" }} />
            )}
            {statusBreakdown.progress > 0 && (
              <div className="wsc-dist-bar__seg" style={{ width: `${(statusBreakdown.progress / totalP) * 100}%`, background: "#398bff" }} />
            )}
            {statusBreakdown.review > 0 && (
              <div className="wsc-dist-bar__seg" style={{ width: `${(statusBreakdown.review / totalP) * 100}%`, background: "#f59e0b" }} />
            )}
            {statusBreakdown.completed > 0 && (
              <div className="wsc-dist-bar__seg" style={{ width: `${(statusBreakdown.completed / totalP) * 100}%`, background: "#00d6c9" }} />
            )}
          </div>
          <div className="wsc-dist-legend">
            <span className="wsc-dist-legend__item"><span className="wsc-dist-legend__dot" style={{ background: "#7657ff" }} />Open ({statusBreakdown.open})</span>
            <span className="wsc-dist-legend__item"><span className="wsc-dist-legend__dot" style={{ background: "#398bff" }} />In Progress ({statusBreakdown.progress})</span>
            <span className="wsc-dist-legend__item"><span className="wsc-dist-legend__dot" style={{ background: "#f59e0b" }} />In Review ({statusBreakdown.review})</span>
            <span className="wsc-dist-legend__item"><span className="wsc-dist-legend__dot" style={{ background: "#00d6c9" }} />Completed ({statusBreakdown.completed})</span>
          </div>
        </section>
      )}

      {/* Asymmetric 2-Column Projects & Private Profile Snapshot */}
      <div className="ws-split-grid">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Recent Projects</h2>
              <p className="card-subtitle">Saved securely in Supabase under your Client account RLS.</p>
            </div>
            <Link href="/client/projects" className="btn btn--secondary btn--sm">
              Manage All
            </Link>
          </div>
          {loading ? (
            <div className="ws-skeleton-stack">
              <span className="ws-shimmer" style={{ width: "100%", height: 56 }} />
              <span className="ws-shimmer" style={{ width: "100%", height: 56 }} />
            </div>
          ) : projects.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state__icon">
                <Layers size={22} />
              </div>
              <h3 className="empty-state__title">No projects created yet</h3>
              <p className="empty-state__desc">
                Create a project directly or analyze a raw client request with BriefReady AI first.
              </p>
              <Link href="/create" className="btn btn--primary btn--sm">
                Analyse First Request
              </Link>
            </div>
          ) : (
            <ul className="brief-item-list">
              {projects.slice(0, 5).map((p) => (
                <li key={p.id} className="brief-item-row">
                  <div>
                    <strong>{p.title}</strong>
                    <p className="card-subtitle">
                      {p.deadline ? `Deadline: ${p.deadline}` : "Deadline: To Be Confirmed"} ·{" "}
                      {(p.required_skills || []).length} skill(s)
                    </p>
                  </div>
                  <StatusBadge
                    label={p.status}
                    variant={
                      p.status === "COMPLETED"
                        ? "confirmed"
                        : p.status === "ASSIGNED" || p.status === "WORK_IN_PROGRESS"
                          ? "connected"
                          : "accent"
                    }
                    className="status-badge--compact"
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Client Profile Snapshot</h2>
              <p className="card-subtitle">Private details — never exposed publicly.</p>
            </div>
            <Link href="/client/profile" className="inline-link" style={{ fontSize: "0.82rem" }}>
              Edit →
            </Link>
          </div>
          <div className="ws-snapshot-rows">
            <div className="ws-snapshot-row">
              <span className="ws-snapshot-row__label">Contact</span>
              <span className="ws-snapshot-row__value">
                {clientProfile?.contact_name || platformProfile?.display_name || "Not set yet"}
              </span>
              <span className="ws-snapshot-row__meta">{user?.email || "—"}</span>
            </div>
            <div className="ws-snapshot-row">
              <span className="ws-snapshot-row__label">Organization</span>
              <span className="ws-snapshot-row__value">
                {clientProfile?.organization_name || "Personal account"}
              </span>
              <span className="ws-snapshot-row__meta">
                {clientProfile?.industry || "No industry set"}
              </span>
            </div>
            <div className="ws-snapshot-row">
              <span className="ws-snapshot-row__label">Project Selections</span>
              <span className="ws-snapshot-row__value">{selections.length} freelancer(s)</span>
              <span className="ws-snapshot-row__meta">Shortlisted or selected across your projects.</span>
            </div>
          </div>
        </section>
      </div>

      {/* Luminous AI Requirement Studio Band with Interactive 3D Neural Sphere */}
      <section className="ws-studio-band" aria-label="BriefReady AI Requirement Studio">
        <div>
          <span className="wsc-eyebrow">
            <Sparkles size={12} />
            BriefReady AI · Neural Analysis Engine
          </span>
          <h2 className="ws-studio-band__title">Separate Facts From Ambiguity Instantly</h2>
          <p className="ws-studio-band__desc">
            Every explicit requirement is backed by a verbatim quote from your input. Vague terms
            and missing scope stay transparently flagged before importing into a Client Project.
          </p>
          <div className="platform-inline-actions">
            <MagneticWrap>
              <Link href="/create" className="btn btn--primary btn--sm">
                <Plus size={14} />
                <span>Analyse Request</span>
              </Link>
            </MagneticWrap>
            <Link href="/analysis" className="btn btn--secondary btn--sm">
              <ScanSearch size={14} />
              <span>View Analysis</span>
            </Link>
            <Link href="/brief" className="btn btn--secondary btn--sm">
              <FileText size={14} />
              <span>Brief Editor</span>
            </Link>
          </div>
          {hasSessionDraft && (
            <div className="ws-draft-notice">
              Active draft: <strong>{projectTitle || "Untitled"}</strong> (
              {hasLiveAnalysis ? "AI analysed" : "draft"}
              {submittedAt ? ` · ${new Date(submittedAt).toLocaleString()}` : ""})
            </div>
          )}
        </div>

        <OrbitalSculpture3D variant="neural" size={230} label="Neural Node Graph" />
      </section>

      {/* Interactive 3D-Tilt Portal Shortcuts */}
      <StaggerGroup className="workflow-grid" delay={0.05}>
        <StaggerItem>
          <Link href="/client/profile" className="workflow-card" style={{ height: "100%" }}>
            <div className="workflow-card__icon">
              <ShieldCheck size={18} />
            </div>
            <h2 className="workflow-card__title">Client Profile</h2>
            <p className="workflow-card__desc">
              {clientProfile?.organization_name || platformProfile?.display_name || user?.email || "Manage your organization & contact details."}
            </p>
            <span className="workflow-card__link">
              Edit Profile <ArrowRight size={14} />
            </span>
          </Link>
        </StaggerItem>

        <StaggerItem>
          <Link href="/client/estimator" className="workflow-card" style={{ height: "100%" }}>
            <div className="workflow-card__icon workflow-card__icon--blue">
              <DollarSign size={18} />
            </div>
            <h2 className="workflow-card__title">Cost Estimator</h2>
            <p className="workflow-card__desc">
              Generate editable advisory planning ranges for effort, cost, and timeline based on scope.
            </p>
            <span className="workflow-card__link">
              Open Estimator <ArrowRight size={14} />
            </span>
          </Link>
        </StaggerItem>

        <StaggerItem>
          <Link href="/freelancers" className="workflow-card" style={{ height: "100%" }}>
            <div className="workflow-card__icon workflow-card__icon--green">
              <Users size={18} />
            </div>
            <h2 className="workflow-card__title">Discover Talent ({freelancers.length})</h2>
            <p className="workflow-card__desc">
              Filter by skill or specialization, inspect certificate status, and compare up to 3 profiles.
            </p>
            <span className="workflow-card__link">
              Browse Freelancers <ArrowRight size={14} />
            </span>
          </Link>
        </StaggerItem>
      </StaggerGroup>

      <ProjectHealthCard role="client" />
      <BackendStatusCard />
    </div>
  );
}

export default function ClientDashboardPage() {
  return (
    <WorkspaceShell
      title="Client Dashboard"
      description="Create structured project specs, use BriefReady AI to eliminate vague requirements, and discover verified freelancers."
      breadcrumbs={[{ label: "Client Dashboard" }]}
      actions={
        <MagneticWrap>
          <Link href="/client/projects" className="btn btn--primary">
            <Plus size={16} />
            <span>Create Project</span>
          </Link>
        </MagneticWrap>
      }
    >
      <RoleGuard requiredRole="client">
        <ClientDashboardContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
