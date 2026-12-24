"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import BackendStatusCard from "@/components/dashboard/BackendStatusCard";
import ProjectHealthCard from "@/components/collaboration/ProjectHealthCard";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  discoverFreelancers,
  getClientProfile,
  listClientProjects,
  listSelections,
} from "@/lib/api";
import {
  PlusCircleIcon,
  SearchCheckIcon,
  LayersIcon,
  FileTextIcon,
  ArrowRightIcon,
  ShieldCheckIcon,
} from "@/components/common/Icons";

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
      if (!token || !active) return;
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

  return (
    <div className="analysis-stack">
      <section className="workflow-grid" aria-label="Client quick actions">
        <Link href="/client/profile" className="workflow-card">
          <div className="workflow-card__icon">
            <ShieldCheckIcon size={20} />
          </div>
          <h2 className="workflow-card__title">Client Profile</h2>
          <p className="workflow-card__desc">
            {clientProfile?.organization_name || platformProfile?.display_name || user?.email || "Manage your organization & contact details."}
          </p>
          <span className="workflow-card__link">
            Edit Profile <ArrowRightIcon size={14} />
          </span>
        </Link>

        <Link href="/client/projects" className="workflow-card">
          <div className="workflow-card__icon workflow-card__icon--blue">
            <LayersIcon size={20} />
          </div>
          <h2 className="workflow-card__title">Projects ({projects.length})</h2>
          <p className="workflow-card__desc">
            Create projects with required skills, deliverables, deadlines, budgets, and private reference docs.
          </p>
          <span className="workflow-card__link">
            Manage Projects <ArrowRightIcon size={14} />
          </span>
        </Link>

        <Link href="/freelancers" className="workflow-card">
          <div className="workflow-card__icon workflow-card__icon--green">
            <SearchCheckIcon size={20} />
          </div>
          <h2 className="workflow-card__title">Discover Talent ({freelancers.length})</h2>
          <p className="workflow-card__desc">
            Search by skill, filter by specialization, inspect verified certificates, and compare up to 3 profiles.
          </p>
          <span className="workflow-card__link">
            Browse Freelancers <ArrowRightIcon size={14} />
          </span>
        </Link>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Client Profile Snapshot</h2>
            <p className="card-subtitle">Private account details — never exposed publicly.</p>
          </div>
          <Link href="/client/profile" className="btn btn--secondary btn--sm">Edit Profile</Link>
        </div>
        <div className="analysis-report-grid">
          <div className="report-panel">
            <h3>Name &amp; Email</h3>
            <p><strong>{clientProfile?.contact_name || platformProfile?.display_name || "Not set yet"}</strong></p>
            <p className="card-subtitle">{user?.email || "—"}</p>
          </div>
          <div className="report-panel">
            <h3>Organization</h3>
            <p><strong>{clientProfile?.organization_name || "Personal account"}</strong></p>
            <p className="card-subtitle">{clientProfile?.industry || "No industry set"}</p>
          </div>
          <div className="report-panel">
            <h3>Project Selections</h3>
            <p><strong>{selections.length} freelancer(s)</strong></p>
            <p className="card-subtitle">Shortlisted or selected across your projects.</p>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Recent Projects</h2>
            <p className="card-subtitle">Saved securely in Supabase under your Client account RLS.</p>
          </div>
          <Link href="/client/projects" className="btn btn--primary btn--sm">
            <PlusCircleIcon size={15} /> Create Project
          </Link>
        </div>
        {loading ? (
          <p className="card-subtitle">Loading projects…</p>
        ) : projects.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            No projects created yet. Create a project directly or analyze a request with BriefReady AI first.
          </p>
        ) : (
          <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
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
                  variant={p.status === "COMPLETED" ? "confirmed" : p.status === "ASSIGNED" || p.status === "WORK_IN_PROGRESS" ? "connected" : "accent"}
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
            <h2 className="card-title">BriefReady AI Requirement Studio</h2>
            <p className="card-subtitle">
              Turn vague ideas into verified CONFIRMED / UNCLEAR / MISSING project briefs, then import into a Client Project.
            </p>
          </div>
          <StatusBadge label="Live AI Active" variant="connected" />
        </div>
        <div className="platform-inline-actions">
          <Link href="/create" className="btn btn--primary btn--sm">
            <PlusCircleIcon size={15} /> Analyse New Request
          </Link>
          <Link href="/analysis" className="btn btn--secondary btn--sm">
            <SearchCheckIcon size={15} /> View Analysis
          </Link>
          <Link href="/brief" className="btn btn--secondary btn--sm">
            <FileTextIcon size={15} /> Open Brief Editor
          </Link>
        </div>
        {hasSessionDraft && (
          <p className="card-subtitle" style={{ marginTop: "0.75rem" }}>
            Active session draft: <strong>{projectTitle || "Untitled"}</strong>{" "}
            ({hasLiveAnalysis ? "AI analysed" : "draft"}{submittedAt ? ` · ${new Date(submittedAt).toLocaleString()}` : ""})
          </p>
        )}
      </section>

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
        <Link href="/client/projects" className="btn btn--primary">
          <PlusCircleIcon size={17} />
          <span>Create Project</span>
        </Link>
      }
    >
      <RoleGuard requiredRole="client">
        <ClientDashboardContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
