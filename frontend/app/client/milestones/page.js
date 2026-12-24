"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listClientProjects, listProjectSubmissions, listSelections } from "@/lib/api";
import {
  checkDeliverableWithAI,
  createMilestone,
  decidePortfolioPermission,
  deleteMilestoneClient,
  getProjectTimeline,
  listClientPortfolioRequests,
  listDeliverableAIReviews,
  listProjectMilestones,
  reviewMilestoneClient,
} from "@/lib/collabApi";
import { compareSubmissions, verifyDeliverableComprehensive } from "@/lib/round3Api";

function MilestonesContent() {
  const { getAccessToken } = useAuth();
  const [projects, setProjects] = useState([]);
  const [selections, setSelections] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [milestones, setMilestones] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [aiReviews, setAiReviews] = useState([]);
  const [timeline, setTimeline] = useState([]);
  const [portReqs, setPortReqs] = useState([]);
  const [fbDraft, setFbDraft] = useState({});
  const [checking, setChecking] = useState(null);
  const [verifying, setVerifying] = useState(null);
  const [compareState, setCompareState] = useState({ prevId: "", latestId: "", busy: false, result: null });
  const [toast, setToast] = useState(null);
  const [form, setForm] = useState({ title: "", description: "", expectedText: "", start_date: "", due_date: "", client_instructions: "" });

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const loadProjects = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [pRes, sRes, prRes] = await Promise.all([
      listClientProjects(token),
      listSelections(token),
      listClientPortfolioRequests(token),
    ]);
    const list = pRes.ok ? pRes.data?.projects || [] : [];
    setProjects(list);
    setSelections(sRes.ok ? sRes.data?.selections || [] : []);
    setPortReqs(prRes.ok ? prRes.data?.requests || [] : []);
    setProjectId((prev) => prev || list[0]?.id || "");
  }, [getAccessToken]);

  const loadDetail = useCallback(async (pid) => {
    if (!pid) return;
    const token = await getAccessToken();
    if (!token) return;
    const [mRes, rRes, tRes] = await Promise.all([
      listProjectMilestones(pid, token),
      listDeliverableAIReviews(pid, token),
      getProjectTimeline(pid, token),
    ]);
    if (mRes.ok) setMilestones(mRes.data?.milestones || []);
    if (rRes.ok) setAiReviews(rRes.data?.reviews || []);
    if (tRes.ok) setTimeline(tRes.data?.events || []);
    const projSels = selections.filter((s) => s.project_id === pid);
    const subAll = [];
    for (const s of projSels) {
      const sr = await listProjectSubmissions(s.id, token);
      if (sr.ok && Array.isArray(sr.data?.submissions)) subAll.push(...sr.data.submissions);
    }
    setSubmissions(subAll);
  }, [getAccessToken, selections]);

  useEffect(() => { loadProjects(); }, [loadProjects]);
  useEffect(() => { if (projectId) loadDetail(projectId); }, [projectId, loadDetail]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!projectId) return;
    const token = await getAccessToken();
    if (!token) return;
    const activeSel = selections.find((s) => s.project_id === projectId && s.workflow_status !== "DECLINED");
    const res = await createMilestone(projectId, {
      title: form.title,
      description: form.description,
      expected_deliverables: form.expectedText.split("\n").map((x) => x.trim()).filter(Boolean),
      client_instructions: form.client_instructions,
      start_date: form.start_date || null,
      due_date: form.due_date || null,
      selection_id: activeSel?.id || null,
      assigned_freelancer_id: activeSel?.freelancer_user_id || null,
      sort_order: milestones.length,
    }, token);
    if (!res.ok) { notify("error", res.error || "Unable to create milestone."); return; }
    setForm({ title: "", description: "", expectedText: "", start_date: "", due_date: "", client_instructions: "" });
    notify("success", "Milestone created & logged to timeline.");
    loadDetail(projectId);
  };

  const handleReview = async (msId, decision) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await reviewMilestoneClient(msId, decision, fbDraft[msId] || "", token);
    if (!res.ok) { notify("error", res.error || "Review failed."); return; }
    notify("success", `Milestone updated to ${decision}.`);
    loadDetail(projectId);
  };

  const handleAICheck = async (sub) => {
    setChecking(sub.id);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await checkDeliverableWithAI({
        project_id: projectId,
        submission_id: sub.id,
        milestone_id: sub.milestone_id || null,
        submission_title: sub.title,
        submission_summary: sub.summary,
        submission_url: sub.deliverable_url || null,
      }, token);
      if (!res.ok) { notify("error", res.error || "AI deliverable check failed."); return; }
      notify("success", "AI deliverable review generated (manual approval still required).");
      loadDetail(projectId);
    } finally {
      setChecking(null);
    }
  };

  const handleComprehensiveVerify = async (sub) => {
    setVerifying(sub.id);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await verifyDeliverableComprehensive({
        project_id: projectId,
        submission_id: sub.id,
        milestone_id: sub.milestone_id || null,
        submission_title: sub.title,
        submission_summary: sub.summary,
        submission_url: sub.deliverable_url || null,
        attachment_ids: Array.isArray(sub.attachment_ids) ? sub.attachment_ids : [],
      }, token);
      if (!res.ok) { notify("error", res.error || "Comprehensive verification failed."); return; }
      notify("success", `Comprehensive verification finished (${res.data?.verification?.overall_status || "NEEDS_REVIEW"}). Manual client review required.`);
      loadDetail(projectId);
    } finally {
      setVerifying(null);
    }
  };

  const handleCompareRevisions = async () => {
    if (!compareState.prevId || !compareState.latestId || compareState.prevId === compareState.latestId) {
      notify("error", "Select two different submissions to compare.");
      return;
    }
    setCompareState((p) => ({ ...p, busy: true }));
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await compareSubmissions({
        project_id: projectId,
        previous_submission_id: compareState.prevId,
        latest_submission_id: compareState.latestId,
      }, token);
      if (!res.ok) { notify("error", res.error || "Comparison failed."); return; }
      setCompareState((p) => ({ ...p, result: res.data }));
    } finally {
      setCompareState((p) => ({ ...p, busy: false }));
    }
  };

  const handlePortfolioDecision = async (id, status) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await decidePortfolioPermission(id, status, status === "GRANTED" ? "Approved by client." : "Kept private.", token);
    if (!res.ok) { notify("error", res.error || "Update failed."); return; }
    notify("success", `Portfolio permission ${status}.`);
    loadProjects();
  };

  return (
    <div className="analysis-stack">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Milestones, AI Deliverable Checker &amp; Timeline</h2>
            <p className="card-subtitle">Overall project progress recalculates automatically from real milestone states.</p>
          </div>
          {projects.length > 0 && (
            <select id="ms-project-select" aria-label="Select project" className="select-input" style={{ maxWidth: "280px" }} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title} ({p.progress_percent ?? 0}%)</option>)}
            </select>
          )}
        </div>
      </section>

      {projectId && (
        <>
          <section className="card">
            <h2 className="card-title">Create Milestone</h2>
            <form onSubmit={handleCreate} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
              <div className="form-group"><label className="form-label" htmlFor="ms-title">Title *</label><input id="ms-title" className="text-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="ms-start-date">Start Date</label><input id="ms-start-date" className="text-input" type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="ms-due-date">Due Date</label><input id="ms-due-date" className="text-input" type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="ms-deliverables">Expected Deliverables (one per line)</label><textarea id="ms-deliverables" className="text-area" rows={2} value={form.expectedText} onChange={(e) => setForm({ ...form, expectedText: e.target.value })} /></div>
              <div className="form-group brief-span-full"><label className="form-label" htmlFor="ms-description">Description &amp; Instructions</label><textarea id="ms-description" className="text-area" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div className="brief-span-full"><button type="submit" className="btn btn--primary btn--sm">Add Milestone</button></div>
            </form>
          </section>

          <section className="card">
            <h2 className="card-title">Project Milestones ({milestones.length})</h2>
            {milestones.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No milestones created yet.</p> : (
              <div className="analysis-stack" style={{ marginTop: "0.75rem" }}>
                {milestones.map((m) => (
                  <article key={m.id} className="project-row-card analysis-stack">
                    <div className="card-header">
                      <div>
                        <div className="req-section__title-row">
                          <strong>{m.title}</strong>
                          <StatusBadge label={m.status} variant={m.status === "APPROVED" ? "confirmed" : m.status === "SUBMITTED_FOR_REVIEW" ? "connecting" : "neutral"} className="status-badge--compact" />
                        </div>
                        <p className="card-subtitle">Due: {m.due_date || "To Be Confirmed"} · Progress: {m.estimated_progress}%</p>
                      </div>
                      {m.status === "NOT_STARTED" && (
                        <button type="button" className="btn btn--ghost btn--sm" onClick={async () => { const t = await getAccessToken(); if (t) { await deleteMilestoneClient(m.id, t); loadDetail(projectId); } }}>Delete</button>
                      )}
                    </div>
                    {m.submission_summary && <p className="card-subtitle"><strong>Freelancer submission:</strong> {m.submission_summary}</p>}
                    {m.status === "SUBMITTED_FOR_REVIEW" && (
                      <div className="analysis-stack">
                        <input aria-label={`Review feedback for ${m.title}`} className="text-input" placeholder="Feedback (required if requesting revisions)…" value={fbDraft[m.id] || ""} onChange={(e) => setFbDraft((p) => ({ ...p, [m.id]: e.target.value }))} />
                        <div className="platform-inline-actions">
                          <button type="button" className="btn btn--secondary btn--sm" onClick={() => handleReview(m.id, "REVISION_REQUESTED")}>Request Revision</button>
                          <button type="button" className="btn btn--primary btn--sm" onClick={() => handleReview(m.id, "APPROVED")}>Approve Milestone</button>
                        </div>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2 className="card-title">AI Deliverable Checker ({submissions.length} submissions)</h2>
            <p className="card-subtitle">Compares submitted work against the approved brief. AI NEVER automatically approves or rejects deliverables.</p>
            {submissions.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No freelancer submissions yet.</p> : (
              <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
                {submissions.map((s) => (
                  <li key={s.id} className="brief-item-row">
                    <div><strong>{s.title}</strong><p className="card-subtitle">{s.summary}</p></div>
                    <div className="platform-inline-actions">
                      <button type="button" className="btn btn--primary btn--sm" disabled={verifying === s.id} onClick={() => handleComprehensiveVerify(s)}>
                        {verifying === s.id ? "Verifying…" : "Verify Deliverable"}
                      </button>
                      <button type="button" className="btn btn--secondary btn--sm" disabled={checking === s.id} onClick={() => handleAICheck(s)}>
                        {checking === s.id ? "Checking…" : "Quick Check"}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {submissions.length >= 2 && (
              <div className="project-subblock analysis-stack" style={{ marginTop: "0.85rem" }}>
                <strong>Compare Submission Revisions</strong>
                <div className="inline-add-form">
                  <select aria-label="Previous submission" className="select-input" value={compareState.prevId} onChange={(e) => setCompareState((p) => ({ ...p, prevId: e.target.value }))}>
                    <option value="">Previous revision…</option>
                    {submissions.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                  </select>
                  <select aria-label="Latest submission" className="select-input" value={compareState.latestId} onChange={(e) => setCompareState((p) => ({ ...p, latestId: e.target.value }))}>
                    <option value="">Latest revision…</option>
                    {submissions.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                  </select>
                  <button type="button" className="btn btn--secondary btn--sm" disabled={compareState.busy} onClick={handleCompareRevisions}>
                    {compareState.busy ? "Comparing…" : "Compare Revisions"}
                  </button>
                </div>
                {compareState.result?.comparison && (
                  <div className="report-panel analysis-stack">
                    <p className="card-subtitle">{compareState.result.comparison.summary}</p>
                    <p className="card-subtitle"><strong>Resolved:</strong> {(compareState.result.comparison.resolved_items || []).join("; ") || "None listed"}</p>
                    <p className="card-subtitle"><strong>Still Open / Missing:</strong> {(compareState.result.comparison.still_missing_or_open || []).join("; ") || "None listed"}</p>
                    <p className="card-subtitle"><strong>Inconsistencies:</strong> {(compareState.result.comparison.regressions_or_inconsistencies || []).join("; ") || "None detected"}</p>
                  </div>
                )}
              </div>
            )}
            {aiReviews.length > 0 && (
              <div className="analysis-stack" style={{ marginTop: "1rem" }}>
                {aiReviews.map((rev) => (
                  <div key={rev.id} className="report-panel analysis-stack">
                    <div className="req-section__title-row">
                      <strong>AI Review Report</strong>
                      {rev.verification_summary_status && (
                        <StatusBadge
                          label={rev.verification_summary_status}
                          variant={rev.verification_summary_status === "PASS" ? "confirmed" : rev.verification_summary_status === "MISSING" ? "unavailable" : "unclear"}
                          className="status-badge--compact"
                        />
                      )}
                      <StatusBadge label="Manual Approval Required" variant="unclear" className="status-badge--compact" />
                    </div>
                    <p className="card-subtitle">{rev.summary}</p>
                    {rev.inconsistencies?.length > 0 && <p className="card-subtitle"><strong>Inconsistencies:</strong> {rev.inconsistencies.join(" · ")}</p>}
                    {rev.recommendations?.length > 0 && <p className="card-subtitle"><strong>Recommendations:</strong> {rev.recommendations.join(" · ")}</p>}
                    {rev.requirement_checks?.length > 0 && (
                      <div className="compare-table-wrap">
                        <table className="compare-table">
                          <thead><tr><th>Requirement</th><th>Status</th><th>Expected</th><th>Evidence</th><th>AI Review</th><th>Issue</th><th>Suggested Action</th></tr></thead>
                          <tbody>
                            {rev.requirement_checks.map((r, i) => (
                              <tr key={i}><td>{r.requirement}</td><td><strong>{r.status || "NEEDS_REVIEW"}</strong></td><td>{r.expected_result}</td><td>{r.submitted_evidence}</td><td>{r.ai_review}</td><td>{r.potential_issue}</td><td>{r.suggested_action}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2 className="card-title">Project Timeline ({timeline.length})</h2>
            {timeline.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No recorded events yet.</p> : (
              <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
                {timeline.map((ev) => (
                  <li key={ev.id} className="brief-item-row">
                    <span><strong>{ev.summary}</strong> · <span className="card-subtitle">{ev.actor_role}</span></span>
                    <span className="card-subtitle">{new Date(ev.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {portReqs.length > 0 && (
        <section className="card">
          <h2 className="card-title">Portfolio Permission Requests ({portReqs.length})</h2>
          <p className="card-subtitle">Freelancers cannot publish client-owned project materials without your explicit approval.</p>
          <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
            {portReqs.map((req) => (
              <li key={req.id} className="brief-item-row">
                <div><strong>{req.title}</strong><p className="card-subtitle">Status: {req.client_permission_status}</p></div>
                {req.client_permission_status === "PENDING" && (
                  <div className="platform-inline-actions">
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => handlePortfolioDecision(req.id, "GRANTED")}>Approve Public Use</button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => handlePortfolioDecision(req.id, "DENIED")}>Keep Private</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function ClientMilestonesPage() {
  return (
    <WorkspaceShell
      title="Milestones, Reviews & Timeline"
      description="Track milestones, run AI deliverable checks, approve client-work portfolio permissions, and review project activity."
      breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Milestones" }]}
    >
      <RoleGuard requiredRole="client"><MilestonesContent /></RoleGuard>
    </WorkspaceShell>
  );
}
