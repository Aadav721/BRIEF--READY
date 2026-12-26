"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listClientProjects, updateClientProject } from "@/lib/api";
import { estimateProjectCost, listCostEstimates } from "@/lib/collabApi";

function EstimatorContent() {
  const { getAccessToken } = useAuth();
  const [projects, setProjects] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [latest, setLatest] = useState(null);
  const [running, setRunning] = useState(false);
  const [toast, setToast] = useState(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    skillsText: "",
    deliverablesText: "",
    deadline: "",
    currency: "INR",
    additional_context: "",
  });

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [pRes, hRes] = await Promise.all([listClientProjects(token), listCostEstimates(token)]);
    if (pRes.ok) setProjects(pRes.data?.projects || []);
    if (hRes.ok) setHistory(hRes.data?.estimates || []);
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const handlePickProject = (id) => {
    setSelectedId(id);
    const p = projects.find((x) => x.id === id);
    if (!p) return;
    setForm((prev) => ({
      ...prev,
      title: p.title || "",
      description: p.description || "",
      skillsText: Array.isArray(p.required_skills) ? p.required_skills.join(", ") : "",
      deliverablesText: Array.isArray(p.deliverables) ? p.deliverables.map((d) => d.title || "").filter(Boolean).join("\n") : "",
      deadline: p.deadline || "",
      currency: p.currency || "INR",
    }));
  };

  const handleEstimate = async (e) => {
    e.preventDefault();
    setRunning(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await estimateProjectCost(
        {
          project_id: selectedId || null,
          title: form.title,
          description: form.description,
          required_skills: form.skillsText.split(",").map((s) => s.trim()).filter(Boolean),
          deliverables: form.deliverablesText.split("\n").map((s) => s.trim()).filter(Boolean),
          deadline: form.deadline || null,
          currency: form.currency,
          additional_context: form.additional_context,
        },
        token
      );
      if (!res.ok) { notify("error", res.error || "Estimation failed."); return; }
      setLatest(res.data?.estimate || null);
      notify("success", "AI cost & duration approximation generated.");
      refresh();
    } finally {
      setRunning(false);
    }
  };

  const applyToProject = async (est) => {
    if (!est?.project_id) { notify("error", "Link a saved project first to apply this budget range."); return; }
    const token = await getAccessToken();
    if (!token) return;
    const res = await updateClientProject(est.project_id, {
      currency: est.currency,
      budget_min: est.estimated_min_cost,
      budget_max: est.estimated_max_cost,
      estimated_duration_days: est.estimated_duration_days,
      complexity: est.complexity,
    }, token);
    if (!res.ok) { notify("error", res.error || "Unable to apply estimate."); return; }
    notify("success", "Applied suggested budget & duration range (still editable in My Projects).");
  };

  return (
    <div className="analysis-stack">
      <div className="notice-box notice-box--info" role="note">
        <p><strong>AI Approximation Notice:</strong> Estimates are AI-generated planning ranges — NOT guaranteed prices or live market rates. You can always adjust budget and duration manually.</p>
      </div>

      <section className="card">
        <h2 className="card-title">Estimate Cost &amp; Duration</h2>
        <form onSubmit={handleEstimate} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label">Prefill from Saved Project (optional)</label>
            <select className="select-input" value={selectedId} onChange={(e) => handlePickProject(e.target.value)}>
              <option value="">— Manual input —</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Currency</label>
            <select className="select-input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {["INR", "USD", "EUR", "GBP"].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Project Title *</label>
            <input className="text-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Target Deadline</label>
            <input className="text-input" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          </div>
          <div className="form-group brief-span-full">
            <label className="form-label">Project Scope &amp; Requirements *</label>
            <textarea className="text-area" required minLength={10} rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Required Skills (comma-separated)</label>
            <input className="text-input" value={form.skillsText} onChange={(e) => setForm({ ...form, skillsText: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Deliverables (one per line)</label>
            <textarea className="text-area" rows={2} value={form.deliverablesText} onChange={(e) => setForm({ ...form, deliverablesText: e.target.value })} />
          </div>
          <div className="brief-span-full">
            <button type="submit" className="btn btn--primary" disabled={running}>
              {running ? "Generating Approximation with Gemini…" : "Generate AI Estimate"}
            </button>
          </div>
        </form>
      </section>

      {latest && (
        <section className="card analysis-stack">
          <div className="card-header">
            <div>
              <h2 className="card-title">Estimated Range ({latest.currency})</h2>
              <p className="card-subtitle">Model: {latest.model_name} · Complexity: {latest.complexity}</p>
            </div>
            <div className="platform-inline-actions">
              <StatusBadge label="AI Approximation" variant="unclear" />
              {latest.project_id && (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => applyToProject(latest)}>Apply to Project</button>
              )}
            </div>
          </div>
          <div className="analysis-report-grid">
            <div className="report-panel"><h3>Budget Range</h3><p><strong>{latest.currency} {latest.estimated_min_cost} – {latest.estimated_max_cost}</strong></p></div>
            <div className="report-panel"><h3>Estimated Duration</h3><p><strong>{latest.estimated_duration_days} day(s)</strong></p></div>
            <div className="report-panel"><h3>Estimated Effort</h3><p><strong>{latest.estimated_hours_min} – {latest.estimated_hours_max} hrs</strong></p></div>
          </div>
          <div className="report-panel">
            <span style={{ fontFamily: "var(--ws-mono)", fontSize: "0.68rem", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--wsc-cyan-light)" }}>
              Advisory Cost Corridor
            </span>
            <div className="wsc-cost-meter" role="img" aria-label={`Estimated cost range from ${latest.estimated_min_cost} to ${latest.estimated_max_cost} ${latest.currency}`}>
              <div className="wsc-cost-meter__band" />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--ws-mono)", fontSize: "0.74rem", color: "var(--wsc-text-muted)" }}>
              <span>Min: {latest.currency} {latest.estimated_min_cost}</span>
              <span>Complexity: {latest.complexity}</span>
              <span>Max: {latest.currency} {latest.estimated_max_cost}</span>
            </div>
          </div>
          <p className="project-row-card__desc">{latest.explanation}</p>
          {latest.assumptions?.length > 0 && (<div><strong>Important Assumptions</strong><ul className="plain-list">{latest.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul></div>)}
          {latest.missing_information?.length > 0 && (<div><strong>Missing Info Affecting Accuracy</strong><ul className="plain-list">{latest.missing_information.map((m, i) => <li key={i}>{m}</li>)}</ul></div>)}
        </section>
      )}

      <section className="card">
        <h2 className="card-title">Saved Estimates ({history.length})</h2>
        {history.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No saved estimates yet.</p> : (
          <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
            {history.map((h) => (
              <li key={h.id} className="brief-item-row">
                <div>
                  <strong>{h.currency} {h.estimated_min_cost} – {h.estimated_max_cost} · {h.estimated_duration_days} days</strong>
                  <p className="card-subtitle">{h.complexity} · {h.estimated_hours_min}–{h.estimated_hours_max} hrs · {new Date(h.created_at).toLocaleString()}</p>
                </div>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLatest(h)}>Inspect</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function ClientEstimatorPage() {
  return (
    <WorkspaceShell
      title="AI Cost Estimator"
      description="Generate transparent, editable project cost and duration approximations powered by Gemini."
      breadcrumbs={[{ label: "Client Dashboard", href: "/client/dashboard" }, { label: "Cost Estimator" }]}
    >
      <RoleGuard requiredRole="client"><EstimatorContent /></RoleGuard>
    </WorkspaceShell>
  );
}
