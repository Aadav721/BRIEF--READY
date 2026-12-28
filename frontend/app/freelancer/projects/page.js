"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import ApprovedBriefViewer from "@/components/project/ApprovedBriefViewer";
import ProjectMessageThread from "@/components/project/ProjectMessageThread";
import TechnicalProposalsPanel from "@/components/project/TechnicalProposalsPanel";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  createProjectSubmission,
  getOpenOpportunityDetail,
  listOpenOpportunities,
  listProjectMessages,
  listProjectSubmissions,
  listSelections,
  respondToProjectInvitation,
  updateFreelancerProjectProgress,
} from "@/lib/api";
import { listProjectMilestones, updateMilestoneFreelancer } from "@/lib/collabApi";

const WORKFLOW_STEPS = [
  "Available Projects",
  "View Approved Brief",
  "Accept / Decline",
  "Work In Progress",
  "Submit Deliverables",
  "Client Review",
  "Revision or Approved",
  "Project Completed",
];

function statusVariant(status) {
  if (status === "COMPLETED") return "confirmed";
  if (status === "ACCEPTED" || status === "WORK_IN_PROGRESS") return "connected";
  if (status === "SUBMITTED_FOR_REVIEW") return "connecting";
  if (status === "REVISION_REQUESTED" || status === "DECLINED") return "unclear";
  return "accent";
}

function FreelancerProjectsContent() {
  const { getAccessToken } = useAuth();
  const [opportunities, setOpportunities] = useState([]);
  const [expandedOpp, setExpandedOpp] = useState({});
  const [selections, setSelections] = useState([]);
  const [subsBySelection, setSubsBySelection] = useState({});
  const [msgsBySelection, setMsgsBySelection] = useState({});
  const [milestonesByProject, setMilestonesByProject] = useState({});
  const [msDraft, setMsDraft] = useState({});
  const [responseNote, setResponseNote] = useState({});
  const [progressDraft, setProgressDraft] = useState({});
  const [subDraft, setSubDraft] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshData = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [oppRes, selRes] = await Promise.all([
      listOpenOpportunities(token),
      listSelections(token),
    ]);
    if (oppRes.ok && Array.isArray(oppRes.data?.opportunities)) {
      setOpportunities(oppRes.data.opportunities);
    } else if (!oppRes.ok) {
      setError(oppRes.error || "Unable to load available projects.");
    }
    if (selRes.ok && Array.isArray(selRes.data?.selections)) {
      const sels = selRes.data.selections;
      setSelections(sels);
      const nextProgress = {};
      sels.forEach((s) => {
        nextProgress[s.id] = Math.min(99, s.progress_percent ?? 0);
      });
      setProgressDraft((prev) => ({ ...nextProgress, ...prev }));

      const [subEntries, msgEntries, msEntries] = await Promise.all([
        Promise.all(
          sels.map(async (s) => {
            const sr = await listProjectSubmissions(s.id, token);
            return [s.id, sr.ok && Array.isArray(sr.data?.submissions) ? sr.data.submissions : []];
          })
        ),
        Promise.all(
          sels.map(async (s) => {
            const mr = await listProjectMessages(s.id, token);
            return [s.id, mr.ok && Array.isArray(mr.data?.messages) ? mr.data.messages : []];
          })
        ),
        Promise.all(
          sels.map(async (s) => {
            const msr = await listProjectMilestones(s.project_id, token);
            return [s.project_id, msr.ok && Array.isArray(msr.data?.milestones) ? msr.data.milestones : []];
          })
        ),
      ]);
      setSubsBySelection(Object.fromEntries(subEntries));
      setMsgsBySelection(Object.fromEntries(msgEntries));
      setMilestonesByProject(Object.fromEntries(msEntries));
    }
    setLoading(false);
  }, [getAccessToken]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleToggleOpportunity = async (projectId) => {
    if (expandedOpp[projectId]) {
      setExpandedOpp((prev) => {
        const next = { ...prev };
        delete next[projectId];
        return next;
      });
      return;
    }
    const token = await getAccessToken();
    if (!token) return;
    const res = await getOpenOpportunityDetail(projectId, token);
    if (!res.ok || !res.data?.opportunity) {
      notify("error", res.error || "Unable to load project details.");
      return;
    }
    setExpandedOpp((prev) => ({ ...prev, [projectId]: res.data.opportunity }));
  };

  const handleRespond = async (selectionId, decision) => {
    setBusyId(selectionId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await respondToProjectInvitation(selectionId, decision, responseNote[selectionId] || "", token);
      if (!res.ok) {
        notify("error", res.error || "Unable to update invitation response.");
        return;
      }
      notify("success", decision === "ACCEPTED" ? "Project accepted! You can now start work." : "Project invitation declined.");
      await refreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateProgress = async (selectionId) => {
    setBusyId(selectionId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const pct = Math.max(0, Math.min(99, Number(progressDraft[selectionId] ?? 0)));
      const res = await updateFreelancerProjectProgress(selectionId, pct, token);
      if (!res.ok) {
        notify("error", res.error || "Unable to update progress.");
        return;
      }
      notify("success", `Project progress updated to ${pct}% (WORK_IN_PROGRESS).`);
      await refreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitMilestone = async (event, milestone, targetStatus = "SUBMITTED_FOR_REVIEW") => {
    event?.preventDefault?.();
    const draft = msDraft[milestone.id] || { estimated_progress: milestone.estimated_progress ?? 50, submission_summary: milestone.submission_summary || "", submission_url: milestone.submission_url || "" };
    setBusyId(milestone.id);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await updateMilestoneFreelancer(milestone.id, {
        status: targetStatus,
        estimated_progress: targetStatus === "SUBMITTED_FOR_REVIEW" ? 100 : Math.min(99, Number(draft.estimated_progress ?? 0)),
        submission_summary: draft.submission_summary || "",
        submission_url: draft.submission_url?.trim() || null,
      }, token);
      if (!res.ok) { notify("error", res.error || "Unable to update milestone."); return; }
      notify("success", targetStatus === "SUBMITTED_FOR_REVIEW" ? "Milestone submitted for client review." : "Milestone progress saved.");
      await refreshData();
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitDeliverable = async (event, selectionId) => {
    event.preventDefault();
    const draft = subDraft[selectionId] || { title: "", summary: "", deliverable_url: "" };
    if (!draft.title?.trim() || !draft.summary?.trim()) {
      notify("error", "Please enter a submission title and summary.");
      return;
    }
    setBusyId(selectionId);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await createProjectSubmission(
        selectionId,
        {
          title: draft.title.trim(),
          summary: draft.summary.trim(),
          deliverable_url: draft.deliverable_url?.trim() || null,
        },
        token
      );
      if (!res.ok) {
        notify("error", res.error || "Deliverable submission failed.");
        return;
      }
      setSubDraft((prev) => ({ ...prev, [selectionId]: { title: "", summary: "", deliverable_url: "" } }));
      notify("success", "Deliverable submitted for Client Review.");
      await refreshData();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="analysis-stack">
      <section className="card" aria-label="Freelancer project workflow">
        <h2 className="card-title">Execution Workflow</h2>
        <p className="card-subtitle">
          Projects are marked <strong>COMPLETED</strong> strictly after you submit deliverables and the client approves your submission.
        </p>
        <div className="badge-row" style={{ marginTop: "0.75rem" }}>
          {WORKFLOW_STEPS.map((label, idx) => (
            <span key={label} className="skill-chip">
              {idx + 1}. {label}
            </span>
          ))}
        </div>
      </section>

      {error && (
        <div className="notice-box notice-box--error" role="alert">
          <p>{error}</p>
        </div>
      )}

      <section className="card">
        <h2 className="card-title">Invitations &amp; Assigned Projects ({selections.length})</h2>
        {loading ? (
          <p className="card-subtitle">Loading assignments…</p>
        ) : selections.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            No client invitations or assigned projects yet. Keep your profile and verified certificates up to date so clients can invite you.
          </p>
        ) : (
          <div className="analysis-stack" style={{ marginTop: "1rem" }}>
            {selections.map((sel) => {
              const wf = sel.workflow_status || "INVITED";
              const subs = subsBySelection[sel.id] || [];
              const msgs = msgsBySelection[sel.id] || [];
              const draft = subDraft[sel.id] || { title: "", summary: "", deliverable_url: "" };
              const canWorkOrSubmit = wf === "ACCEPTED" || wf === "WORK_IN_PROGRESS" || wf === "REVISION_REQUESTED";
              const latestSub = subs[0] || null;

              return (
                <article key={sel.id} className="project-row-card analysis-stack">
                  <div className="card-header">
                    <div>
                      <div className="req-section__title-row">
                        <h3 className="card-title">{sel.shared_project_title}</h3>
                        <StatusBadge label={wf} variant={statusVariant(wf)} className="status-badge--compact" />
                      </div>
                      <p className="card-subtitle">
                        {sel.shared_organization_name ? `${sel.shared_organization_name} · ` : ""}
                        {sel.shared_deadline ? `Deadline: ${sel.shared_deadline} · ` : "Deadline: To Be Confirmed · "}
                        Progress: {sel.progress_percent ?? 0}%
                      </p>
                    </div>
                  </div>

                  <p className="project-row-card__desc">{sel.shared_project_summary}</p>

                  {Array.isArray(sel.shared_required_skills) && sel.shared_required_skills.length > 0 && (
                    <div className="badge-row">
                      {sel.shared_required_skills.map((s) => (
                        <span key={s} className="skill-chip">{s}</span>
                      ))}
                    </div>
                  )}

                  <div className="progress-bar-track">
                    <div className="progress-bar-fill" style={{ width: `${sel.progress_percent ?? 0}%` }} />
                  </div>

                  <ApprovedBriefViewer brief={sel.shared_approved_brief} />

                  {wf === "INVITED" && (
                    <div className="project-subblock analysis-stack">
                      <strong>Respond to Client Invitation</strong>
                      <input
                        type="text"
                        className="text-input"
                        maxLength={1000}
                        placeholder="Optional message to the client…"
                        value={responseNote[sel.id] || ""}
                        onChange={(e) => setResponseNote((prev) => ({ ...prev, [sel.id]: e.target.value }))}
                      />
                      <div className="platform-inline-actions">
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          disabled={busyId === sel.id}
                          onClick={() => handleRespond(sel.id, "ACCEPTED")}
                        >
                          Accept Project
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          disabled={busyId === sel.id}
                          onClick={() => handleRespond(sel.id, "DECLINED")}
                        >
                          Decline Invitation
                        </button>
                      </div>
                    </div>
                  )}

                  {wf === "REVISION_REQUESTED" && latestSub?.client_feedback && (
                    <div className="notice-box notice-box--error" role="status">
                      <p>
                        <strong>Client Requested Revisions:</strong> {latestSub.client_feedback}
                      </p>
                    </div>
                  )}

                  {wf === "SUBMITTED_FOR_REVIEW" && (
                    <div className="notice-box notice-box--info" role="status">
                      <p>
                        Your deliverable is awaiting <strong>Client Review</strong>. Only the client can request revisions or approve completion.
                      </p>
                    </div>
                  )}

                  {wf === "COMPLETED" && (
                    <div className="notice-box notice-box--info" role="status">
                      <p>
                        <strong>Project Approved &amp; Completed</strong>
                        {sel.completed_at ? ` on ${new Date(sel.completed_at).toLocaleString()}` : ""}.
                      </p>
                    </div>
                  )}

                  {canWorkOrSubmit && (
                    <>
                      <div className="project-subblock">
                        <div className="project-subblock__head">
                          <strong>Work Progress (0–99%)</strong>
                          <span className="card-subtitle">{progressDraft[sel.id] ?? 0}%</span>
                        </div>
                        <div className="inline-add-form" style={{ marginTop: "0.5rem" }}>
                          <input
                            type="range"
                            min={0}
                            max={99}
                            value={progressDraft[sel.id] ?? 0}
                            onChange={(e) => setProgressDraft((prev) => ({ ...prev, [sel.id]: Number(e.target.value) }))}
                            aria-label="Project completion percentage"
                          />
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            disabled={busyId === sel.id}
                            onClick={() => handleUpdateProgress(sel.id)}
                          >
                            {wf === "ACCEPTED" ? "Start Work & Save Progress" : "Update Progress"}
                          </button>
                        </div>
                      </div>

                      <form className="project-subblock analysis-stack" onSubmit={(e) => handleSubmitDeliverable(e, sel.id)}>
                        <strong>Submit Deliverables for Client Review</strong>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={200}
                          className="text-input"
                          placeholder="Deliverable title (e.g., Completed Milestone v1)"
                          value={draft.title}
                          onChange={(e) => setSubDraft((prev) => ({ ...prev, [sel.id]: { ...draft, title: e.target.value } }))}
                        />
                        <textarea
                          required
                          minLength={10}
                          maxLength={5000}
                          rows={3}
                          className="text-area"
                          placeholder="Summarize what you completed and how the client should verify it…"
                          value={draft.summary}
                          onChange={(e) => setSubDraft((prev) => ({ ...prev, [sel.id]: { ...draft, summary: e.target.value } }))}
                        />
                        <input
                          type="url"
                          className="text-input"
                          placeholder="https://... deliverable link (optional, HTTPS only)"
                          value={draft.deliverable_url}
                          onChange={(e) => setSubDraft((prev) => ({ ...prev, [sel.id]: { ...draft, deliverable_url: e.target.value } }))}
                        />
                        <div>
                          <button type="submit" className="btn btn--primary btn--sm" disabled={busyId === sel.id}>
                            {busyId === sel.id ? "Submitting…" : "Submit for Client Review"}
                          </button>
                        </div>
                      </form>
                    </>
                  )}

                  {subs.length > 0 && (
                    <div className="project-subblock">
                      <strong>Submission History ({subs.length})</strong>
                      <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
                        {subs.map((sub) => (
                          <li key={sub.id} className="brief-item-row">
                            <div>
                              <strong>{sub.title}</strong>
                              <p className="card-subtitle">{sub.summary}</p>
                              {sub.client_feedback && (
                                <p className="card-subtitle">Client feedback: {sub.client_feedback}</p>
                              )}
                            </div>
                            <StatusBadge label={sub.status} variant={statusVariant(sub.status)} className="status-badge--compact" />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {(milestonesByProject[sel.project_id] || []).length > 0 && (
                    <div className="project-subblock analysis-stack">
                      <strong>Assigned Milestones ({milestonesByProject[sel.project_id].length})</strong>
                      {milestonesByProject[sel.project_id].map((ms) => {
                        const md = msDraft[ms.id] || {
                          estimated_progress: Math.min(99, ms.estimated_progress ?? 0),
                          submission_summary: ms.submission_summary || "",
                          submission_url: ms.submission_url || "",
                        };
                        const editable = ms.status !== "APPROVED" && canWorkOrSubmit;
                        return (
                          <div key={ms.id} className="report-panel analysis-stack">
                            <div className="card-header">
                              <div>
                                <div className="req-section__title-row">
                                  <strong>{ms.title}</strong>
                                  <StatusBadge label={ms.status} variant={ms.status === "APPROVED" ? "confirmed" : ms.status === "REVISION_REQUESTED" ? "unclear" : "connecting"} className="status-badge--compact" />
                                </div>
                                <p className="card-subtitle">Due: {ms.due_date || "To Be Confirmed"} · Progress: {ms.estimated_progress ?? 0}%</p>
                              </div>
                            </div>
                            {ms.description && <p className="card-subtitle">{ms.description}</p>}
                            {Array.isArray(ms.expected_deliverables) && ms.expected_deliverables.length > 0 && (
                              <p className="card-subtitle"><strong>Expected:</strong> {ms.expected_deliverables.join(" · ")}</p>
                            )}
                            {ms.client_feedback && (
                              <div className="notice-box notice-box--error"><p><strong>Client Feedback:</strong> {ms.client_feedback}</p></div>
                            )}
                            {editable && (
                              <form className="analysis-stack" onSubmit={(e) => handleSubmitMilestone(e, ms, "SUBMITTED_FOR_REVIEW")}>
                                <textarea className="text-area" rows={2} placeholder="Milestone submission summary & evidence notes…" value={md.submission_summary} onChange={(e) => setMsDraft((p) => ({ ...p, [ms.id]: { ...md, submission_summary: e.target.value } }))} />
                                <div className="inline-add-form">
                                  <input type="url" className="text-input" placeholder="https://... deliverable link (optional)" value={md.submission_url} onChange={(e) => setMsDraft((p) => ({ ...p, [ms.id]: { ...md, submission_url: e.target.value } }))} />
                                  <button type="button" className="btn btn--secondary btn--sm" disabled={busyId === ms.id} onClick={() => handleSubmitMilestone(null, ms, "IN_PROGRESS")}>Save Progress</button>
                                  <button type="submit" className="btn btn--primary btn--sm" disabled={busyId === ms.id}>Submit Milestone</button>
                                </div>
                              </form>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <TechnicalProposalsPanel
                    selectionId={sel.id}
                    role="freelancer"
                    canPropose={canWorkOrSubmit}
                    getAccessToken={getAccessToken}
                    onAgreed={refreshData}
                    notify={notify}
                  />

                  <ProjectMessageThread
                    selectionId={sel.id}
                    messages={msgs}
                    getAccessToken={getAccessToken}
                    onSent={refreshData}
                    notify={notify}
                  />
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Available Client Projects ({opportunities.length})</h2>
        <p className="card-subtitle">
          Read-only sanitized listings published by clients. Private client drafts, budgets, and reference documents remain protected.
        </p>
        {loading ? (
          <p className="card-subtitle">Loading available projects…</p>
        ) : opportunities.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
            No open client projects published yet.
          </p>
        ) : (
          <div className="analysis-stack" style={{ marginTop: "1rem" }}>
            {opportunities.map((op) => {
              const detail = expandedOpp[op.project_id];
              return (
                <article key={op.project_id} className="project-row-card analysis-stack">
                  <div className="card-header">
                    <div>
                      <div className="req-section__title-row">
                        <h3 className="card-title">{op.title}</h3>
                        <StatusBadge label={op.status} variant="accent" className="status-badge--compact" />
                        {op.brief_approved && (
                          <StatusBadge label="Approved Brief Available" variant="confirmed" className="status-badge--compact" />
                        )}
                      </div>
                      <p className="card-subtitle">
                        {op.organization_name ? `${op.organization_name} · ` : ""}
                        {op.deadline ? `Deadline: ${op.deadline}` : "Deadline: To Be Confirmed"}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => handleToggleOpportunity(op.project_id)}
                    >
                      {detail ? "Hide Details" : "View Details & Approved Brief"}
                    </button>
                  </div>
                  <p className="project-row-card__desc">{op.summary}</p>
                  {Array.isArray(op.required_skills) && op.required_skills.length > 0 && (
                    <div className="badge-row">
                      {op.required_skills.map((s) => (
                        <span key={s} className="skill-chip">{s}</span>
                      ))}
                    </div>
                  )}
                  {detail && (
                    <>
                      {Array.isArray(detail.deliverable_titles) && detail.deliverable_titles.length > 0 && (
                        <div className="project-subblock">
                          <strong>Requested Deliverables</strong>
                          <ul className="plain-list">
                            {detail.deliverable_titles.map((t, i) => <li key={i}>{t}</li>)}
                          </ul>
                        </div>
                      )}
                      <ApprovedBriefViewer brief={detail.approved_brief_snapshot} />
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerProjectsPage() {
  return (
    <WorkspaceShell
      title="Freelancer Projects"
      description="Browse available client projects, view approved project briefs, respond to invitations, track progress, submit deliverables, and communicate with clients."
      breadcrumbs={[
        { label: "Freelancer Dashboard", href: "/freelancer/dashboard" },
        { label: "Projects" },
      ]}
    >
      <RoleGuard requiredRole="freelancer">
        <FreelancerProjectsContent />
      </RoleGuard>
    </WorkspaceShell>
  );
}
