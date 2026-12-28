"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Compass, DollarSign, Edit3, Layers, MessageSquare, ShieldCheck, Users } from "lucide-react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import BackendStatusCard from "@/components/dashboard/BackendStatusCard";
import ProjectHealthCard from "@/components/collaboration/ProjectHealthCard";
import StatusBadge from "@/components/common/StatusBadge";
import { AnimatedCounter } from "@/components/workspace/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  discoverFreelancers,
  getClientProfile,
  listClientProjects,
  listSelections,
} from "@/lib/api";
import { canEditProjectBrief } from "@/lib/projectBriefEdit";
import { findActiveSelectionForProject } from "@/lib/projectChat";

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
    "Client";

  const totalP = Math.max(1, projects.length);

  const clientModules = [
    {
      href: "/client/profile",
      code: "MOD 01",
      badge: "IDENTITY",
      title: "Client Profile",
      desc:
        clientProfile?.organization_name ||
        platformProfile?.display_name ||
        user?.email ||
        "Manage your organization and private contact details.",
      meta: "EDIT PROFILE",
      icon: ShieldCheck,
    },
    {
      href: "/client/estimator",
      code: "MOD 02",
      badge: "PLANNING",
      title: "Cost Estimator",
      desc: "Generate editable advisory planning ranges for effort, cost, and timeline based on scope.",
      meta: "OPEN ESTIMATOR",
      icon: DollarSign,
    },
    {
      href: "/freelancers",
      code: "MOD 03",
      badge: "DISCOVERY",
      title: `Discover Talent (${freelancers.length})`,
      desc: "Filter published freelancer profiles by skill or specialization and compare up to 3 side by side.",
      meta: "BROWSE FREELANCERS",
      icon: Users,
    },
  ];

  return (
    <div className="pd-shell">
      {/* 01 // Editorial Cosmic Hero Lockup */}
      <section className="pd-hero" aria-label="Client overview hero">
        <div className="pd-eyebrow">
          <span className="pd-eyebrow__dot" aria-hidden="true" />
          <span className="pd-eyebrow__rule" aria-hidden="true" />
          <span>01 // Client Workspace · Verified Scope</span>
        </div>

        <h1 className="pd-title">
          <span className="pd-title__light">Welcome back,</span>
          <span className="pd-title__bold">
            <span className="pd-accent">{greetingName}.</span>
          </span>
        </h1>

        <p className="pd-copy">
          Turn incoming requests into clear, quote-verified project briefs, monitor active delivery,
          and coordinate with matched freelancers inside your isolated workspace.
        </p>

        <div className="cx-hero__actions" style={{ marginBottom: "1.4rem" }}>
          <Link href="/create" className="cx-btn cx-btn--primary">
            <span>New Project</span>
            <span aria-hidden="true">↗</span>
          </Link>
          <Link href="/client/projects" className="cx-btn cx-btn--ghost-light">
            <span>My Projects</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="pd-meta">
          <span>RLS ISOLATION · ACTIVE</span>
          <span>·</span>
          <span>GEMINI AI · VERBATIM CHECK</span>
          <span>·</span>
          <span>{loading ? "SYNCING…" : `${projects.length} PROJECTS TRACKED`}</span>
        </div>

        {hasSessionDraft && (
          <div className="pd-inline-note">
            Active draft: <strong>{projectTitle || "Untitled"}</strong> (
            {hasLiveAnalysis ? "AI analysed" : "draft"}
            {submittedAt ? ` · ${new Date(submittedAt).toLocaleString()}` : ""})
          </div>
        )}
      </section>

      {/* 02 // Telemetry KPI Strip */}
      <section className="pd-section" aria-label="Client telemetry metrics">
        <div className="pd-section-head">
          <div className="pd-eyebrow" style={{ marginBottom: 0 }}>
            <span className="pd-eyebrow__dot" aria-hidden="true" />
            <span className="pd-eyebrow__rule" aria-hidden="true" />
            <span>02 // Telemetry</span>
          </div>
          <Link href="/client/projects" className="cx-text-link">
            <span>View Pipeline</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="pd-kpi-grid pd-kpi-grid--4">
          <div className="pd-stat-card cx-spotlight">
            <div className="pd-stat-card__top">
              <span>STAT 01</span>
              <Layers size={15} />
            </div>
            <div className="pd-stat-card__value">
              {loading ? "—" : <AnimatedCounter value={projects.length} />}
            </div>
            <div className="pd-stat-card__label">Total Projects</div>
            <div className="pd-stat-card__hint">Saved under your RLS account</div>
          </div>

          <div className="pd-stat-card cx-spotlight">
            <div className="pd-stat-card__top">
              <span>STAT 02</span>
              <Compass size={15} />
            </div>
            <div className="pd-stat-card__value">
              {loading ? "—" : <AnimatedCounter value={activeProjectsCount} />}
            </div>
            <div className="pd-stat-card__label">Open / Active</div>
            <div className="pd-stat-card__hint">Selection, progress, or review</div>
          </div>

          <div className="pd-stat-card cx-spotlight">
            <div className="pd-stat-card__top">
              <span>STAT 03</span>
              <ShieldCheck size={15} />
            </div>
            <div className="pd-stat-card__value">
              {loading ? "—" : <AnimatedCounter value={selections.length} />}
            </div>
            <div className="pd-stat-card__label">Selections</div>
            <div className="pd-stat-card__hint">Shortlisted or assigned talent</div>
          </div>

          <div className="pd-stat-card cx-spotlight">
            <div className="pd-stat-card__top">
              <span>STAT 04</span>
              <Users size={15} />
            </div>
            <div className="pd-stat-card__value">
              {loading ? "—" : <AnimatedCounter value={freelancers.length} />}
            </div>
            <div className="pd-stat-card__label">Discover Talent</div>
            <div className="pd-stat-card__hint">Published profiles to compare</div>
          </div>
        </div>

        {!loading && projects.length > 0 && (
          <div className="pd-panel">
            <div className="pd-panel__head">
              <div>
                <h2 className="pd-panel__title">Live Pipeline Distribution</h2>
                <p className="pd-panel__sub">Computed directly from your {projects.length} saved Supabase project(s).</p>
              </div>
              <StatusBadge label={`${statusBreakdown.completed} Completed`} variant="confirmed" className="status-badge--compact" />
            </div>
            <div className="pd-dist-bar" role="img" aria-label="Project pipeline status chart">
              {statusBreakdown.open > 0 && (
                <span style={{ width: `${(statusBreakdown.open / totalP) * 100}%`, background: "rgba(255,255,255,0.68)" }} />
              )}
              {statusBreakdown.progress > 0 && (
                <span style={{ width: `${(statusBreakdown.progress / totalP) * 100}%`, background: "#fbbf24" }} />
              )}
              {statusBreakdown.review > 0 && (
                <span style={{ width: `${(statusBreakdown.review / totalP) * 100}%`, background: "#fde68a" }} />
              )}
              {statusBreakdown.completed > 0 && (
                <span style={{ width: `${(statusBreakdown.completed / totalP) * 100}%`, background: "#67e8f9" }} />
              )}
            </div>
            <div className="pd-dist-legend">
              <span><i style={{ background: "rgba(255,255,255,0.68)" }} />Open ({statusBreakdown.open})</span>
              <span><i style={{ background: "#fbbf24" }} />In Progress ({statusBreakdown.progress})</span>
              <span><i style={{ background: "#fde68a" }} />In Review ({statusBreakdown.review})</span>
              <span><i style={{ background: "#67e8f9" }} />Completed ({statusBreakdown.completed})</span>
            </div>
          </div>
        )}
      </section>

      {/* 03 // Active Records */}
      <section className="pd-section" aria-label="Recent projects and profile">
        <div className="pd-section-head">
          <div className="pd-eyebrow" style={{ marginBottom: 0 }}>
            <span className="pd-eyebrow__dot" aria-hidden="true" />
            <span className="pd-eyebrow__rule" aria-hidden="true" />
            <span>03 // Active Records</span>
          </div>
          <Link href="/client/projects" className="cx-text-link">
            <span>Manage All Projects</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="pd-split">
          <div className="pd-panel">
            <div className="pd-panel__head">
              <div>
                <h2 className="pd-panel__title">Recent Projects</h2>
                <p className="pd-panel__sub">Saved securely in Supabase under your Client account RLS.</p>
              </div>
              <Link href="/client/projects" className="cx-text-link">
                <span>All</span>
                <span aria-hidden="true">↗</span>
              </Link>
            </div>

            {loading ? (
              <div className="ws-skeleton-stack">
                <span className="ws-shimmer" style={{ width: "100%", height: 54 }} />
                <span className="ws-shimmer" style={{ width: "100%", height: 54 }} />
              </div>
            ) : projects.length === 0 ? (
              <div className="pd-empty">
                <p>No projects created yet.</p>
                <Link href="/create" className="cx-btn cx-btn--primary" style={{ marginTop: "0.75rem" }}>
                  <span>Start New Project</span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </div>
            ) : (
              <ul className="pd-list">
                {projects.slice(0, 5).map((p) => {
                  const projectSelections = selections.filter((s) => s.project_id === p.id);
                  const editable = canEditProjectBrief(p, projectSelections);
                  const activeSel = findActiveSelectionForProject(p.id, projectSelections);
                  return (
                    <li key={p.id} className="pd-list__row">
                      <div style={{ minWidth: 0 }}>
                        <strong>{p.title}</strong>
                        <span>
                          {p.deadline ? `Deadline: ${p.deadline}` : "Deadline: To Be Confirmed"} ·{" "}
                          {(p.required_skills || []).length} skill(s)
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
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
                        {activeSel && (
                          <Link
                            href={`/client/projects?chat=${encodeURIComponent(activeSel.id)}`}
                            className="btn btn--primary btn--sm ws-chat-launch-btn"
                          >
                            <MessageSquare size={13} aria-hidden="true" />
                            <span>Chat</span>
                          </Link>
                        )}
                        {editable ? (
                          <Link
                            href={`/create?projectId=${encodeURIComponent(p.id)}`}
                            className="btn btn--secondary btn--sm"
                          >
                            <Edit3 size={13} />
                            <span>Edit</span>
                          </Link>
                        ) : (
                          <Link href="/client/projects" className="btn btn--ghost btn--sm">
                            View
                          </Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="pd-panel">
            <div className="pd-panel__head">
              <div>
                <h2 className="pd-panel__title">Client Profile Snapshot</h2>
                <p className="pd-panel__sub">Private details — never exposed publicly.</p>
              </div>
              <Link href="/client/profile" className="cx-text-link">
                <span>Edit</span>
                <span aria-hidden="true">↗</span>
              </Link>
            </div>

            <div className="pd-snapshot">
              <div className="pd-snapshot__row">
                <span className="pd-snapshot__k">CONTACT</span>
                <strong>{clientProfile?.contact_name || platformProfile?.display_name || "Not set yet"}</strong>
                <span className="pd-snapshot__sub">{user?.email || "—"}</span>
              </div>
              <div className="pd-snapshot__row">
                <span className="pd-snapshot__k">ORGANIZATION</span>
                <strong>{clientProfile?.organization_name || "Personal account"}</strong>
                <span className="pd-snapshot__sub">{clientProfile?.industry || "No industry set"}</span>
              </div>
              <div className="pd-snapshot__row">
                <span className="pd-snapshot__k">SELECTIONS</span>
                <strong>{selections.length} freelancer(s)</strong>
                <span className="pd-snapshot__sub">Shortlisted or selected across your projects.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 04 // Quick Access Modules */}
      <section className="pd-section" aria-label="Client quick modules">
        <div className="pd-section-head">
          <div className="pd-eyebrow" style={{ marginBottom: 0 }}>
            <span className="pd-eyebrow__dot" aria-hidden="true" />
            <span className="pd-eyebrow__rule" aria-hidden="true" />
            <span>04 // Workspace Modules</span>
          </div>
          <Link href="/create" className="cx-text-link">
            <span>Open Brief Builder</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="cx-portals-grid">
          {clientModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link key={mod.code} href={mod.href} className="cx-portal-card cx-spotlight pd-module-card">
                <div className="cx-portal-card__top">
                  <span>{mod.code}</span>
                  <span className="pd-role-pill">{mod.badge}</span>
                </div>
                <div>
                  <h3 className="cx-portal-card__heading" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Icon size={17} style={{ color: "var(--pd-accent)" }} />
                    <span>{mod.title}</span>
                  </h3>
                  <p className="cx-portal-card__desc">{mod.desc}</p>
                </div>
                <div className="cx-portal-card__bottom">
                  <span>{mod.meta}</span>
                  <span aria-hidden="true">↗</span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 05 // Health & Connectivity */}
      <section className="pd-section" aria-label="Project health and system status">
        <div className="pd-eyebrow" style={{ marginBottom: "0.25rem" }}>
          <span className="pd-eyebrow__dot" aria-hidden="true" />
          <span className="pd-eyebrow__rule" aria-hidden="true" />
          <span>05 // Health &amp; Connectivity</span>
        </div>
        <ProjectHealthCard role="client" projects={projects} selections={selections} />
        <BackendStatusCard />
      </section>
    </div>
  );
}

export default function ClientDashboardPage() {
  return (
    <WorkspaceShell
      title="Client Dashboard"
      description="Create structured project specs, use BriefReady AI to eliminate vague requirements, and discover verified freelancers."
      breadcrumbs={[{ label: "Client Dashboard" }]}
      hidePageHeader
    >
      <RoleGuard requiredRole="client">
        <ClientDashboardContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
