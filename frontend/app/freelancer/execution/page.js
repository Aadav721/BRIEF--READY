"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import OrbitalSculpture3D from "@/components/workspace/OrbitalSculpture3D";
import { OrbitalProgressRing } from "@/components/workspace/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import { analyzeProjectRisk, getMyExecutionTasks, updateExecutionTask } from "@/lib/round3Api";

function taskVariant(st) {
  if (st === "COMPLETED") return "confirmed";
  if (st === "BLOCKED") return "unavailable";
  if (st === "IN_PROGRESS") return "connected";
  return "neutral";
}

function FreelancerExecutionContent() {
  const { getAccessToken } = useAuth();
  const [data, setData] = useState(null);
  const [selections, setSelections] = useState([]);
  const [selectedProjId, setSelectedProjId] = useState("");
  const [riskReport, setRiskReport] = useState(null);
  const [blockedDraft, setBlockedDraft] = useState({});
  const [busyRisk, setBusyRisk] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [tRes, sRes] = await Promise.all([getMyExecutionTasks(token), listSelections(token)]);
    if (tRes.ok) setData(tRes.data);
    if (sRes.ok) {
      const list = (sRes.data?.selections || []).filter((s) => s.workflow_status !== "DECLINED");
      setSelections(list);
      setSelectedProjId((p) => p || list[0]?.project_id || "");
    }
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const handleStatus = async (taskId, status) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await updateExecutionTask(taskId, { status, blocked_reason: status === "BLOCKED" ? (blockedDraft[taskId] || "") : "" }, token);
    if (!res.ok) { notify("error", res.error || "Unable to update task."); return; }
    notify("success", `Task updated to ${status}.`);
    refresh();
  };

  const handleRisk = async () => {
    if (!selectedProjId) return;
    setBusyRisk(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await analyzeProjectRisk(selectedProjId, token);
      if (!res.ok) { notify("error", res.error || "Risk analysis failed."); return; }
      setRiskReport(res.data);
      notify("success", "Delay-resolution recommendations ready.");
    } finally {
      setBusyRisk(false);
    }
  };

  const tasks = data?.tasks || [];
  const prog = data?.progress || { total: 0, percent_completed: 0, counts: {} };

  return (
    <div className="analysis-stack">
      <section className="wsc-hero wsc-hero--compact wsc-hero--prism" aria-label="Task execution overview">
        <div style={{ display: "flex", alignItems: "center", gap: "1.25rem", flexWrap: "wrap" }}>
          <OrbitalProgressRing percent={prog.percent_completed} size={86} stroke={7} sublabel="DONE" />
          <div>
            <span className="wsc-eyebrow">
              <span className="wsc-eyebrow__dot" aria-hidden="true" />
              Execution Helix · Assigned Work
            </span>
            <h2 className="wsc-hero__title">
              <em>{prog.total}</em> active task{prog.total === 1 ? "" : "s"} in orbit
            </h2>
            <p className="wsc-hero__copy">
              Track dependencies, deadlines, and blockers with transparent client-defined criteria.
            </p>
          </div>
        </div>
        <OrbitalSculpture3D variant="helix" size={184} label="Task Helix" />
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">My Execution Tasks ({prog.total})</h2>
            <p className="card-subtitle">Track assigned tasks, dependencies, deadlines, and blockers. Client-defined criteria and deadlines stay read-only.</p>
          </div>
          <Link href="/freelancer/planner" className="btn btn--secondary btn--sm">Open Personal Planner →</Link>
        </div>
        <div className="progress-bar-track" style={{ marginTop: "0.75rem" }}><div className="progress-bar-fill" style={{ width: `${prog.percent_completed}%` }} /></div>
        <p className="card-subtitle" style={{ marginTop: "0.4rem" }}>Completed: <strong>{prog.percent_completed}%</strong></p>
        {data?.migration_required && (
          <div className="notice-box notice-box--info" style={{ marginTop: "0.75rem" }}>
            <p><strong>Database Migration Pending:</strong> {data.notice}</p>
          </div>
        )}
        {data?.dependency_warnings?.length > 0 && (
          <div className="notice-box notice-box--error" style={{ marginTop: "0.75rem" }}>
            <p><strong>Dependency Warnings:</strong> {data.dependency_warnings.join(" · ")}</p>
          </div>
        )}
      </section>

      {selections.length > 0 && (
        <section className="card analysis-stack">
          <h2 className="card-title">AI Delay-Resolution Recommendations</h2>
          <div className="inline-add-form">
            <select aria-label="Select assigned project" className="select-input" value={selectedProjId} onChange={(e) => setSelectedProjId(e.target.value)}>
              {selections.map((s) => <option key={s.id} value={s.project_id}>{s.shared_project_title}</option>)}
            </select>
            <button type="button" className="btn btn--primary btn--sm" disabled={busyRisk} onClick={handleRisk}>
              {busyRisk ? "Analyzing…" : "Analyze Schedule & Blockers"}
            </button>
          </div>
          {riskReport?.risk_analysis && (
            <div className="report-panel analysis-stack">
              <div className="req-section__title-row">
                <strong>{riskReport.risk_analysis.risk_status}</strong>
                <StatusBadge label="Advisory Only" variant="neutral" className="status-badge--compact" />
              </div>
              <p className="card-subtitle">{riskReport.risk_analysis.risk_explanation}</p>
              <ul className="plain-list">
                {(riskReport.risk_analysis.freelancer_recommendations || []).map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            </div>
          )}
        </section>
      )}

      <section className="card">
        <h2 className="card-title">Assigned Task Queue</h2>
        {tasks.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No execution tasks assigned yet.</p> : (
          <ul className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {tasks.map((t) => (
              <li key={t.id} className="project-row-card analysis-stack">
                <div className="card-header">
                  <div>
                    <div className="req-section__title-row">
                      <strong>[{t.task_key}] {t.title}</strong>
                      <StatusBadge label={t.status} variant={taskVariant(t.status)} className="status-badge--compact" />
                      <StatusBadge label={t.priority} variant="neutral" className="status-badge--compact" />
                    </div>
                    <p className="card-subtitle">Due: {t.suggested_due_date || "TBC"} {t.estimated_hours ? `· ~${t.estimated_hours}h` : ""} {t.dependencies?.length ? `· Depends on: ${t.dependencies.join(", ")}` : ""}</p>
                  </div>
                  <select aria-label={`Status for ${t.title}`} className="select-input" style={{ maxWidth: "160px" }} value={t.status} onChange={(e) => handleStatus(t.id, e.target.value)}>
                    <option value="NOT_STARTED">NOT_STARTED</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="BLOCKED">BLOCKED</option>
                    <option value="COMPLETED">COMPLETED</option>
                  </select>
                </div>
                {t.acceptance_criteria?.length > 0 && <p className="card-subtitle"><strong>Acceptance Criteria:</strong> {t.acceptance_criteria.join(" · ")}</p>}
                <div className="inline-add-form">
                  <input className="text-input" placeholder="Blocker note (optional when marking BLOCKED)…" value={blockedDraft[t.id] ?? t.blocked_reason ?? ""} onChange={(e) => setBlockedDraft((p) => ({ ...p, [t.id]: e.target.value }))} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerExecutionPage() {
  return (
    <WorkspaceShell
      title="Execution Tasks & Deadlines"
      description="Track client-approved project tasks, priorities, dependencies, and AI recommendations for resolving delays."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Execution Tasks" }]}
    >
      <RoleGuard requiredRole="freelancer"><FreelancerExecutionContent /></RoleGuard>
    </WorkspaceShell>
  );
}
