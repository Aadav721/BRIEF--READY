"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import {
  createFreelancerTask,
  deleteFreelancerTask,
  listFreelancerTasks,
  suggestPlannerTasks,
  updateFreelancerTask,
} from "@/lib/collabApi";

function PlannerContent() {
  const { getAccessToken } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [selections, setSelections] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [focusNote, setFocusNote] = useState("");
  const [selId, setSelId] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [form, setForm] = useState({ title: "", priority: "MEDIUM", due_date: "", estimated_hours: "", notes: "" });
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [tRes, sRes] = await Promise.all([listFreelancerTasks(token), listSelections(token)]);
    if (tRes.ok) setTasks(tRes.data?.tasks || []);
    if (sRes.ok) {
      const list = (sRes.data?.selections || []).filter((s) => s.workflow_status !== "DECLINED");
      setSelections(list);
      setSelId((p) => p || list[0]?.id || "");
    }
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const handleAdd = async (e) => {
    e.preventDefault();
    const token = await getAccessToken();
    if (!token) return;
    const res = await createFreelancerTask({
      title: form.title,
      priority: form.priority,
      due_date: form.due_date || null,
      estimated_hours: form.estimated_hours ? Number(form.estimated_hours) : null,
      notes: form.notes,
      selection_id: selId || null,
    }, token);
    if (!res.ok) { notify("error", res.error || "Unable to add task."); return; }
    setForm({ title: "", priority: "MEDIUM", due_date: "", estimated_hours: "", notes: "" });
    refresh();
  };

  const handleSuggest = async () => {
    if (!selId || suggesting) return;
    setSuggesting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await suggestPlannerTasks(selId, focusNote, token);
      if (!res.ok) { notify("error", res.error || "AI suggestion failed."); return; }
      setSuggestions(res.data?.suggestion?.tasks || []);
      notify("success", "AI task suggestions ready — accept or discard any item.");
    } finally {
      setSuggesting(false);
    }
  };

  const acceptSuggestion = async (s) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await createFreelancerTask({
      title: s.title,
      priority: s.priority || "MEDIUM",
      estimated_hours: s.estimated_hours || null,
      notes: `${s.notes || ""} ${s.deadline_risk ? `(Risk: ${s.deadline_risk})` : ""}`.trim(),
      selection_id: selId || null,
      ai_suggested: true,
    }, token);
    if (res.ok) {
      setSuggestions((prev) => prev.filter((x) => x !== s));
      refresh();
    }
  };

  return (
    <div className="analysis-stack">
      <section className="card">
        <h2 className="card-title">Add Private Task</h2>
        <p className="card-subtitle">Personal tasks stay strictly private to your Freelancer account.</p>
        <form onSubmit={handleAdd} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
          <div className="form-group"><label className="form-label">Task Title *</label><input className="text-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Priority</label><select className="select-input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option></select></div>
          <div className="form-group"><label className="form-label">Due Date</label><input className="text-input" type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Est. Hours</label><input className="text-input" type="number" step="0.5" min="0.5" value={form.estimated_hours} onChange={(e) => setForm({ ...form, estimated_hours: e.target.value })} /></div>
          <div className="brief-span-full"><button type="submit" className="btn btn--primary btn--sm">Add Task</button></div>
        </form>
      </section>

      {selections.length > 0 && (
        <section className="card analysis-stack">
          <h2 className="card-title">AI Task Breakdown Assistant</h2>
          <div className="inline-add-form">
            <select className="select-input" value={selId} onChange={(e) => setSelId(e.target.value)}>
              {selections.map((s) => <option key={s.id} value={s.id}>{s.shared_project_title}</option>)}
            </select>
            <input className="text-input" placeholder="Optional focus note…" value={focusNote} onChange={(e) => setFocusNote(e.target.value)} />
            <button type="button" className="btn btn--secondary btn--sm" disabled={suggesting} onClick={handleSuggest}>{suggesting ? "Planning…" : "Suggest Tasks"}</button>
          </div>
          {suggestions.length > 0 && (
            <ul className="brief-item-list">
              {suggestions.map((s, i) => (
                <li key={i} className="brief-item-row">
                  <div><strong>{s.title}</strong> ({s.priority} · ~{s.estimated_hours}h)<p className="card-subtitle">{s.notes} {s.deadline_risk ? `· Risk: ${s.deadline_risk}` : ""}</p></div>
                  <div className="platform-inline-actions">
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => acceptSuggestion(s)}>Add</button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSuggestions((p) => p.filter((_, idx) => idx !== i))}>Discard</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card">
        <h2 className="card-title">My Tasks ({tasks.length})</h2>
        {tasks.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No tasks yet.</p> : (
          <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
            {tasks.map((t) => (
              <li key={t.id} className="brief-item-row">
                <div>
                  <div className="req-section__title-row">
                    <strong style={{ textDecoration: t.status === "DONE" ? "line-through" : "none" }}>{t.title}</strong>
                    <StatusBadge label={t.priority} variant={t.priority === "HIGH" ? "unavailable" : t.priority === "MEDIUM" ? "unclear" : "neutral"} className="status-badge--compact" />
                    {t.ai_suggested && <span className="origin-tag origin-tag--ai">AI-suggested</span>}
                  </div>
                  <p className="card-subtitle">{t.due_date ? `Due: ${t.due_date}` : "No due date"} {t.estimated_hours ? `· ${t.estimated_hours}h` : ""}</p>
                </div>
                <div className="platform-inline-actions">
                  <button type="button" className="btn btn--secondary btn--sm" onClick={async () => { const tok = await getAccessToken(); if (tok) { await updateFreelancerTask(t.id, { status: t.status === "DONE" ? "TODO" : "DONE" }, tok); refresh(); } }}>{t.status === "DONE" ? "Reopen" : "Complete"}</button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={async () => { const tok = await getAccessToken(); if (tok) { await deleteFreelancerTask(t.id, tok); refresh(); } }}>Delete</button>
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

export default function FreelancerPlannerPage() {
  return (
    <WorkspaceShell
      title="Personal Work Planner"
      description="Break project deliverables into private tasks, set priorities, and optionally request editable AI planning suggestions."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Work Planner" }]}
    >
      <RoleGuard requiredRole="freelancer"><PlannerContent /></RoleGuard>
    </WorkspaceShell>
  );
}
