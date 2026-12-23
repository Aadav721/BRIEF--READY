"use client";

import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import BackendStatusCard from "@/components/dashboard/BackendStatusCard";
import StatusBadge from "@/components/common/StatusBadge";
import { useWorkspace } from "@/components/providers/WorkspaceProvider";
import {
  PlusCircleIcon,
  SearchCheckIcon,
  FileTextIcon,
  ArrowRightIcon,
  LayersIcon,
} from "@/components/common/Icons";

function formatUpdatedAt(isoString) {
  if (!isoString) return "Not submitted yet";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Current session";
  return date.toLocaleString();
}

export default function DashboardPage() {
  const { hasSessionDraft, hasLiveAnalysis, projectTitle, rawRequest, submittedAt, briefDraft } =
    useWorkspace();

  return (
    <WorkspaceShell
      title="Welcome to BriefReady"
      description="Organise raw client project requests, inspect requirement clarity, and structure actionable project briefs."
      breadcrumbs={[{ label: "Dashboard" }]}
      actions={
        <Link href="/create" className="btn btn--primary">
          <PlusCircleIcon size={17} />
          <span>Create New Brief</span>
        </Link>
      }
    >
      <section className="workflow-grid" aria-label="Workspace actions">
        <Link href="/create" className="workflow-card">
          <div className="workflow-card__icon">
            <PlusCircleIcon size={20} />
          </div>
          <h2 className="workflow-card__title">1. Paste Project Request</h2>
          <p className="workflow-card__desc">
            Start with an email, chat message, or rough project description from your client.
          </p>
          <span className="workflow-card__link">
            Open Input Page <ArrowRightIcon size={14} />
          </span>
        </Link>

        <Link href="/analysis" className="workflow-card">
          <div className="workflow-card__icon workflow-card__icon--blue">
            <SearchCheckIcon size={20} />
          </div>
          <h2 className="workflow-card__title">2. Review Classification</h2>
          <p className="workflow-card__desc">
            Inspect CONFIRMED, UNCLEAR, and MISSING buckets plus prioritised client questions.
          </p>
          <span className="workflow-card__link">
            Open Analysis Workspace <ArrowRightIcon size={14} />
          </span>
        </Link>

        <Link href="/brief" className="workflow-card">
          <div className="workflow-card__icon workflow-card__icon--green">
            <FileTextIcon size={20} />
          </div>
          <h2 className="workflow-card__title">3. Edit Project Brief</h2>
          <p className="workflow-card__desc">
            Update brief fields, manage your deliverables checklist, and copy a clean summary.
          </p>
          <span className="workflow-card__link">
            Open Brief Editor <ArrowRightIcon size={14} />
          </span>
        </Link>
      </section>

      <section className="card" aria-labelledby="recent-projects-heading">
        <div className="card-header">
          <div>
            <h2 id="recent-projects-heading" className="card-title">
              Recent Projects
            </h2>
            <p className="card-subtitle">
              Saved project history requires Supabase database integration (Phase 4).
            </p>
          </div>
          <StatusBadge label="No Database Connected" variant="neutral" />
        </div>

        <div className="empty-state">
          <div className="empty-state__icon" aria-hidden="true">
            <LayersIcon size={26} />
          </div>
          <h3 className="empty-state__title">No project briefs yet.</h3>
          <p className="empty-state__desc">
            Create your first brief to get started. No sample records or fake project history
            are invented here.
          </p>
          <Link href="/create" className="btn btn--primary">
            <PlusCircleIcon size={16} />
            <span>Create New Brief</span>
          </Link>
        </div>

        {hasSessionDraft && (
          <div className="session-draft-banner">
            <div className="session-draft-banner__info">
              <div className="session-draft-banner__top">
                <span className="session-draft-banner__title">
                  {projectTitle || "Untitled Session Draft"}
                </span>
                <StatusBadge
                  label={hasLiveAnalysis ? "AI Analysed · Unsaved Draft" : "Unsaved Session Draft"}
                  variant={hasLiveAnalysis ? "confirmed" : "unclear"}
                  className="status-badge--compact"
                />
              </div>
              <p className="session-draft-banner__meta">
                Last updated: {formatUpdatedAt(submittedAt)} · Deliverables:{" "}
                {briefDraft.deliverables.length} · Kept in this browser tab only
              </p>
              <p className="session-draft-banner__excerpt">
                &ldquo;{rawRequest.slice(0, 140)}
                {rawRequest.length > 140 ? "..." : ""}&rdquo;
              </p>
            </div>
            <div className="session-draft-banner__actions">
              <Link href="/analysis" className="btn btn--secondary btn--sm">
                View Analysis
              </Link>
              <Link href="/brief" className="btn btn--primary btn--sm">
                Edit Brief
              </Link>
            </div>
          </div>
        )}
      </section>

      <BackendStatusCard />
    </WorkspaceShell>
  );
}
