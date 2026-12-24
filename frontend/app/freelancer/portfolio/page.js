"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import { createPortfolioItem, deletePortfolioItem, listPortfolioItems, updatePortfolioItem } from "@/lib/collabApi";
import { enhancePortfolioWithAI } from "@/lib/round3Api";

function PortfolioContent() {
  const { getAccessToken } = useAuth();
  const [items, setItems] = useState([]);
  const [completedProjects, setCompletedProjects] = useState([]);
  const [form, setForm] = useState({ title: "", description: "", external_url: "", skillsText: "", source_project_id: "", visibility: "PRIVATE" });
  const [aiDraft, setAiDraft] = useState(null);
  const [enhancing, setEnhancing] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [pRes, sRes] = await Promise.all([listPortfolioItems(token), listSelections(token)]);
    if (pRes.ok) setItems(pRes.data?.items || []);
    if (sRes.ok) setCompletedProjects((sRes.data?.selections || []).filter((s) => s.workflow_status === "COMPLETED"));
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const token = await getAccessToken();
    if (!token) return;
    const res = await createPortfolioItem({
      title: form.title,
      description: form.description,
      external_url: form.external_url.trim() || null,
      skills: form.skillsText.split(",").map((s) => s.trim()).filter(Boolean),
      visibility: form.source_project_id ? "PRIVATE" : form.visibility,
      source_project_id: form.source_project_id || null,
    }, token);
    if (!res.ok) { notify("error", res.error || "Unable to save item."); return; }
    setForm({ title: "", description: "", external_url: "", skillsText: "", source_project_id: "", visibility: "PRIVATE" });
    notify("success", form.source_project_id ? "Saved as PRIVATE pending explicit client permission." : "Portfolio item saved.");
    refresh();
  };

  const handleEnhance = async () => {
    if (!form.title.trim()) { notify("error", "Enter a title before running AI enhancement."); return; }
    setEnhancing(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await enhancePortfolioWithAI({
        title: form.title.trim(),
        description: form.description,
        skills: form.skillsText.split(",").map((s) => s.trim()).filter(Boolean),
      }, token);
      if (!res.ok) { notify("error", res.error || "AI enhancement failed."); return; }
      setAiDraft(res.data?.suggestion || null);
      notify("success", "AI draft ready — review and click Apply before saving.");
    } finally {
      setEnhancing(false);
    }
  };

  const applyAiDraft = () => {
    if (!aiDraft) return;
    setForm((p) => ({ ...p, description: aiDraft.improved_description || p.description }));
    setAiDraft(null);
    notify("success", "Suggestion applied to form (not saved yet). Review and click Save.");
  };

  const toggleVisibility = async (item) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await updatePortfolioItem(item.id, { visibility: item.visibility === "PUBLIC" ? "PRIVATE" : "PUBLIC" }, token);
    if (!res.ok) { notify("error", res.error || "Client permission required before publishing."); return; }
    refresh();
  };

  return (
    <div className="analysis-stack">
      <div className="notice-box notice-box--info" role="note">
        <p><strong>Privacy Guarantee:</strong> Deliverables from client projects NEVER become public automatically. Explicit client permission (`GRANTED`) is enforced by PostgreSQL trigger before any client-project showcase can flip to PUBLIC.</p>
      </div>

      <section className="card">
        <h2 className="card-title">Add Portfolio Showcase Item</h2>
        <form onSubmit={handleCreate} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
          <div className="form-group"><label className="form-label">Title *</label><input className="text-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">External URL (optional HTTPS)</label><input className="text-input" type="url" value={form.external_url} onChange={(e) => setForm({ ...form, external_url: e.target.value })} /></div>
          <div className="form-group"><label className="form-label">Skills (comma-separated)</label><input className="text-input" value={form.skillsText} onChange={(e) => setForm({ ...form, skillsText: e.target.value })} /></div>
          <div className="form-group">
            <label className="form-label">Link Completed Client Project (optional)</label>
            <select className="select-input" value={form.source_project_id} onChange={(e) => setForm({ ...form, source_project_id: e.target.value })}>
              <option value="">Independent work (no client permission needed)</option>
              {completedProjects.map((p) => <option key={p.project_id} value={p.project_id}>{p.shared_project_title}</option>)}
            </select>
          </div>
          <div className="form-group brief-span-full"><label className="form-label">Description</label><textarea className="text-area" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="brief-span-full platform-inline-actions">
            <button type="submit" className="btn btn--primary btn--sm">Save Portfolio Item</button>
            <button type="button" className="btn btn--secondary btn--sm" disabled={enhancing} onClick={handleEnhance}>
              {enhancing ? "Enhancing…" : "Enhance with AI"}
            </button>
          </div>
        </form>
        {aiDraft && (
          <div className="report-panel analysis-stack" style={{ marginTop: "0.85rem" }}>
            <div className="req-section__title-row">
              <strong>Editable AI Suggestion (Not Saved Yet)</strong>
              <StatusBadge label="Review Required" variant="unclear" className="status-badge--compact" />
            </div>
            <p className="card-subtitle"><strong>Summary:</strong> {aiDraft.project_summary}</p>
            <textarea className="text-area" rows={3} value={aiDraft.improved_description} onChange={(e) => setAiDraft((p) => ({ ...p, improved_description: e.target.value }))} />
            {aiDraft.skill_explanations?.length > 0 && <p className="card-subtitle"><strong>Skill Highlights:</strong> {aiDraft.skill_explanations.join(" · ")}</p>}
            {aiDraft.grammar_notes?.length > 0 && <p className="card-subtitle"><strong>Edits Made:</strong> {aiDraft.grammar_notes.join(" · ")}</p>}
            <div className="platform-inline-actions">
              <button type="button" className="btn btn--primary btn--sm" onClick={applyAiDraft}>Apply to Form</button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAiDraft(null)}>Discard</button>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Portfolio Showcase ({items.length})</h2>
        {items.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No portfolio showcase items yet.</p> : (
          <div className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {items.map((item) => (
              <article key={item.id} className="project-row-card">
                <div className="card-header">
                  <div>
                    <div className="req-section__title-row">
                      <strong>{item.title}</strong>
                      <StatusBadge label={item.visibility} variant={item.visibility === "PUBLIC" ? "confirmed" : "neutral"} className="status-badge--compact" />
                      {item.source_project_id && (
                        <StatusBadge label={`Client Permission: ${item.client_permission_status}`} variant={item.client_permission_status === "GRANTED" ? "confirmed" : "connecting"} className="status-badge--compact" />
                      )}
                    </div>
                    <p className="card-subtitle">{item.description}</p>
                  </div>
                  <div className="platform-inline-actions">
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => toggleVisibility(item)}>
                      {item.visibility === "PUBLIC" ? "Make Private" : "Publish"}
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={async () => { const t = await getAccessToken(); if (t) { await deletePortfolioItem(item.id, t); refresh(); } }}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerPortfolioPage() {
  return (
    <WorkspaceShell
      title="Portfolio Builder"
      description="Manage independent and client-approved work samples with strict database-enforced privacy."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Portfolio Builder" }]}
    >
      <RoleGuard requiredRole="freelancer"><PortfolioContent /></RoleGuard>
    </WorkspaceShell>
  );
}
