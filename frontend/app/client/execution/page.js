"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import OrbitalSculpture3D from "@/components/workspace/OrbitalSculpture3D";
import { useAuth } from "@/components/providers/AuthProvider";
import { listClientProjects } from "@/lib/api";
import {
  analyzeProjectRisk,
  approveExecutionPlan,
  createExecutionTask,
  generateExecutionPlan,
  getProjectExecutionPlan,
  updateExecutionTask,
} from "@/lib/round3Api";

function riskVariant(status) {
  if (status === "ON_TRACK") return "confirmed";
  if (status === "DELAYED") return "unavailable";
  return "unclear";
}

function taskVariant(status) {
  if (status === "COMPLETED") return "confirmed";
  if (status === "BLOCKED") return "unavailable";
  if (status === "IN_PROGRESS") return "connected";
  return "neutral";
}

function ClientExecutionContent() {
  const { getAccessToken } = useAuth();
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [notes, setNotes] = useState("");
  const [planState, setPlanState] = useState(null);
  const [draftPlan, setDraftPlan] = useState(null);
  const [riskReport, setRiskReport] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [taskForm, setTaskForm] = useState({ task_key: "", title: "", priority: "MEDIUM", estimated_hours: "", suggested_due_date: "", dependenciesText: "", criteriaText: "" });

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  const loadProjects = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await listClientProjects(token);
    const list = res.ok ? res.data?.projects || [] : [];
    setProjects(list);
    setProjectId((prev) => prev || list[0]?.id || "");
  }, [getAccessToken]);

  const loadPlan = useCallback(async (pid) => {
    if (!pid) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await getProjectExecutionPlan(pid, token);
    if (res.ok) {
      setPlanState(res.data);
      setError("");
    } else if (res.status === 404) {
      // No execution plan has been generated yet for this project — show clean empty state.
      setPlanState(null);
      setError("");
    } else {
      setError(res.error || "Unable to load execution plan.");
    }
  }, [getAccessToken]);

  useEffect(() => { loadProjects(); }, [loadProjects]);
  useEffect(() => { if (projectId) { setDraftPlan(null); setRiskReport(null); loadPlan(projectId); } }, [projectId, loadPlan]);

  const handleGenerate = async () => {
    if (!projectId) return;
    setBusy("generate");
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await generateExecutionPlan(projectId, notes, token);
      if (!res.ok) { setError(res.error || "AI execution plan generation failed."); return; }
      if (res.data?.persisted) {
        notify("success", "Execution plan generated & saved for review. Existing deadlines unchanged.");
        await loadPlan(projectId);
      } else {
        setDraftPlan(res.data);
        notify("info", "Draft preview generated. Apply Round 3 migration to persist plans & tasks.");
      }
    } finally {
      setBusy("");
    }
  };

  const handleApprove = async (planId) => {
    setBusy("approve");
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await approveExecutionPlan(planId, { import_milestones: true }, token);
      if (!res.ok) { notify("error", res.error || "Approval failed."); return; }
      notify("success", `Execution plan approved (${res.data?.imported_milestones?.length || 0} milestone(s) imported).`);
      await loadPlan(projectId);
    } finally {
      setBusy("");
    }
  };

  const handleAnalyzeRisk = async () => {
    if (!projectId) return;
    setBusy("risk");
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await analyzeProjectRisk(projectId, token);
      if (!res.ok) { notify("error", res.error || "Risk analysis failed."); return; }
      setRiskReport(res.data);
      notify("success", "Evidence-based risk analysis refreshed.");
    } finally {
      setBusy("");
    }
  };

  const handleAddTask = async (e) => {
    e.preventDefault();
    if (!projectId) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await createExecutionTask(projectId, {
      task_key: taskForm.task_key.trim(),
      title: taskForm.title.trim(),
      priority: taskForm.priority,
      estimated_hours: taskForm.estimated_hours ? Number(taskForm.estimated_hours) : null,
      suggested_due_date: taskForm.suggested_due_date || null,
      dependencies: taskForm.dependenciesText.split(",").map((x) => x.trim()).filter(Boolean),
      acceptance_criteria: taskForm.criteriaText.split("\n").map((x) => x.trim()).filter(Boolean),
    }, token);
    if (!res.ok) { notify("error", res.error || "Unable to create task."); return; }
    setTaskForm({ task_key: "", title: "", priority: "MEDIUM", estimated_hours: "", suggested_due_date: "", dependenciesText: "", criteriaText: "" });
    notify("success", "Execution task added.");
    await loadPlan(projectId);
  };

  const handleTaskStatus = async (taskId, status) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await updateExecutionTask(taskId, { status }, token);
    if (!res.ok) { notify("error", res.error || "Status update failed."); return; }
    await loadPlan(projectId);
  };

  const activePlan = planState?.latest_plan || draftPlan?.plan || null;
  const activeTasks = (planState?.tasks?.length ? planState.tasks : draftPlan?.tasks) || [];
  const progress = planState?.progress || { total: activeTasks.length, percent_completed: 0, counts: {} };

  return (
    <div className="analysis-stack">
      <section className="wsc-hero wsc-hero--compact" aria-label="Execution timeline overview">
        <div>
          <span className="wsc-eyebrow">
            <span className="wsc-eyebrow__dot" aria-hidden="true" />
            Execution Helix · Milestones &amp; Risk
          </span>
          <h2 className="wsc-hero__title">
            Orchestrate <em>{activeTasks.length}</em> execution task{activeTasks.length === 1 ? "" : "s"}
          </h2>
          <p className="wsc-hero__copy">
            Convert approved briefs into sequenced milestones, task dependencies, acceptance
            criteria, and evidence-based risk recommendations.
          </p>
        </div>
        <OrbitalSculpture3D variant="helix" size={190} label="Workflow Helix" />
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">AI Project Execution Intelligence</h2>
            <p className="card-subtitle">Convert approved briefs into milestones, task dependencies, acceptance criteria, and evidence-based risk recommendations. AI never invents completed work or modifies deadlines.</p>
          </div>
          {projects.length > 0 && (
            <select aria-label="Select project" className="select-input" style={{ maxWidth: "280px" }} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          )}
        </div>
        {error && <div className="notice-box notice-box--error" style={{ marginTop: "0.75rem" }}><p>{error}</p></div>}
        {planState?.migration_required && (
          <div className="notice-box notice-box--info" style={{ marginTop: "0.75rem" }}>
            <p><strong>Database Migration Pending:</strong> {planState.notice} You can still preview live AI plans and risk analysis below.</p>
          </div>
        )}
        {projectId && (
          <div className="inline-add-form" style={{ marginTop: "0.9rem" }}>
            <input className="text-input" placeholder="Optional planning priorities or team notes…" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button type="button" className="btn btn--primary btn--sm" disabled={busy === "generate"} onClick={handleGenerate}>
              {busy === "generate" ? "Generating Plan…" : "Generate AI Execution Plan"}
            </button>
            <button type="button" className="btn btn--secondary btn--sm" disabled={busy === "risk"} onClick={handleAnalyzeRisk}>
              {busy === "risk" ? "Analyzing…" : "Run AI Risk Analysis"}
            </button>
          </div>
        )}
      </section>

      {riskReport?.risk_analysis && (
        <section className="card analysis-stack">
          <div className="card-header">
            <div>
              <h2 className="card-title">Evidence-Based Risk Assessment</h2>
              <p className="card-subtitle">{riskReport.risk_analysis.risk_explanation}</p>
            </div>
            <StatusBadge label={riskReport.risk_analysis.risk_status} variant={riskVariant(riskReport.risk_analysis.risk_status)} />
          </div>
          {riskReport.risk_analysis.delay_indicators?.length > 0 && (
            <div className="project-subblock"><strong>Delay Indicators</strong><ul className="plain-list">{riskReport.risk_analysis.delay_indicators.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          )}
          <div className="analysis-report-grid">
            <div className="report-panel"><h3>Client Recommendations</h3><ul className="plain-list">{(riskReport.risk_analysis.client_recommendations || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            <div className="report-panel"><h3>Freelancer Recommendations</h3><ul className="plain-list">{(riskReport.risk_analysis.freelancer_recommendations || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          </div>
          <p className="card-subtitle">{riskReport.disclaimer}</p>
        </section>
      )}

      {activePlan && (
        <section className="card analysis-stack">
          <div className="card-header">
            <div>
              <div className="req-section__title-row">
                <h2 className="card-title">Execution Plan v{activePlan.version || 1}</h2>
                <StatusBadge label={activePlan.risk_status || "ON_TRACK"} variant={riskVariant(activePlan.risk_status)} className="status-badge--compact" />
                <StatusBadge label={activePlan.client_approved ? "Approved" : "Pending Client Approval"} variant={activePlan.client_approved ? "confirmed" : "connecting"} className="status-badge--compact" />
              </div>
              <p className="card-subtitle">{activePlan.summary}</p>
            </div>
            {activePlan.id && !activePlan.client_approved && (
              <button type="button" className="btn btn--primary btn--sm" disabled={busy === "approve"} onClick={() => handleApprove(activePlan.id)}>
                {busy === "approve" ? "Approving…" : "Approve & Import Milestones"}
              </button>
            )}
          </div>

          <div className="progress-bar-track"><div className="progress-bar-fill" style={{ width: `${progress.percent_completed || 0}%` }} /></div>
          <p className="card-subtitle">Execution Progress: <strong>{progress.percent_completed || 0}%</strong> ({progress.total || 0} task(s)) · Risk note: {activePlan.risk_explanation}</p>

          {activePlan.missing_tasks?.length > 0 && (
            <div className="notice-box notice-box--info">
              <p><strong>Potential Missing Tasks / Gaps:</strong> {activePlan.missing_tasks.join(" · ")}</p>
            </div>
          )}

          {planState?.dependency_warnings?.length > 0 && (
            <div className="notice-box notice-box--error">
              <p><strong>Dependency Warnings:</strong> {planState.dependency_warnings.join(" · ")}</p>
            </div>
          )}

          {activePlan.suggested_milestones?.length > 0 && (
            <div className="project-subblock">
              <strong>Planned Milestones ({activePlan.suggested_milestones.length})</strong>
              <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
                {activePlan.suggested_milestones.map((m, idx) => (
                  <li key={idx} className="brief-item-row">
                    <div>
                      <strong>{m.title}</strong>
                      <p className="card-subtitle">{m.description}</p>
                      <p className="card-subtitle">Suggested due: {m.suggested_due_date || "TBC"}{m.acceptance_criteria?.length ? ` · Criteria: ${m.acceptance_criteria.join("; ")}` : ""}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {projectId && (
        <section className="card analysis-stack">
          <h2 className="card-title">Execution Tasks ({activeTasks.length})</h2>
          {activeTasks.length === 0 ? <p className="tbc-line">No execution tasks generated or created yet.</p> : (
            <ul className="brief-item-list">
              {activeTasks.map((t, idx) => (
                <li key={t.id || `${t.task_key}-${idx}`} className="brief-item-row">
                  <div>
                    <div className="req-section__title-row">
                      <strong>[{t.task_key}] {t.title}</strong>
                      <StatusBadge label={t.status || "NOT_STARTED"} variant={taskVariant(t.status)} className="status-badge--compact" />
                      <StatusBadge label={t.priority || "MEDIUM"} variant="neutral" className="status-badge--compact" />
                      {t.ai_generated && <span className="origin-tag origin-tag--ai">AI Plan</span>}
                    </div>
                    <p className="card-subtitle">
                      {t.estimated_hours ? `~${t.estimated_hours}h · ` : ""}
                      Due: {t.suggested_due_date || "TBC"}
                      {t.dependencies?.length ? ` · Depends on: ${t.dependencies.join(", ")}` : ""}
                    </p>
                    {t.acceptance_criteria?.length > 0 && <p className="card-subtitle">Acceptance: {t.acceptance_criteria.join(" · ")}</p>}
                    {t.blocked_reason && <p className="card-subtitle"><strong>Blocked reason:</strong> {t.blocked_reason}</p>}
                  </div>
                  {t.id && (
                    <select aria-label={`Status for ${t.title}`} className="select-input" style={{ maxWidth: "155px" }} value={t.status} onChange={(e) => handleTaskStatus(t.id, e.target.value)}>
                      <option value="NOT_STARTED">NOT_STARTED</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="BLOCKED">BLOCKED</option>
                      <option value="COMPLETED">COMPLETED</option>
                    </select>
                  )}
                </li>
              ))}
            </ul>
          )}

          {!planState?.migration_required && (
            <form onSubmit={handleAddTask} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
              <div className="form-group"><label className="form-label" htmlFor="et-key">Task Key *</label><input id="et-key" className="text-input" required placeholder="T-10" value={taskForm.task_key} onChange={(e) => setTaskForm({ ...taskForm, task_key: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="et-title">Task Title *</label><input id="et-title" className="text-input" required value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="et-prio">Priority</label><select id="et-prio" className="select-input" value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}><option value="HIGH">HIGH</option><option value="MEDIUM">MEDIUM</option><option value="LOW">LOW</option></select></div>
              <div className="form-group"><label className="form-label" htmlFor="et-due">Suggested Due Date</label><input id="et-due" type="date" className="text-input" value={taskForm.suggested_due_date} onChange={(e) => setTaskForm({ ...taskForm, suggested_due_date: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="et-deps">Dependencies (comma keys)</label><input id="et-deps" className="text-input" placeholder="T-01, T-02" value={taskForm.dependenciesText} onChange={(e) => setTaskForm({ ...taskForm, dependenciesText: e.target.value })} /></div>
              <div className="form-group"><label className="form-label" htmlFor="et-hours">Est. Hours</label><input id="et-hours" type="number" step="0.5" min="0.5" className="text-input" value={taskForm.estimated_hours} onChange={(e) => setTaskForm({ ...taskForm, estimated_hours: e.target.value })} /></div>
              <div className="form-group brief-span-full"><label className="form-label" htmlFor="et-crit">Acceptance Criteria (one per line)</label><textarea id="et-crit" className="text-area" rows={2} value={taskForm.criteriaText} onChange={(e) => setTaskForm({ ...taskForm, criteriaText: e.target.value })} /></div>
              <div className="brief-span-full"><button type="submit" className="btn btn--secondary btn--sm">Add Execution Task</button></div>
            </form>
          )}
        </section>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function ClientExecutionPage() {
  return (
    <WorkspaceShell
      title="Execution Plans & Intelligence"
      description="Convert approved briefs into milestones, task dependencies, acceptance criteria, and evidence-based project risk analysis."
      breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Execution Plans" }]}
    >
      <RoleGuard requiredRole="client"><ClientExecutionContent /></RoleGuard>
    </WorkspaceShell>
  );
}
