"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listClientProjects, selectFreelancerForProject } from "@/lib/api";
import { getFreelancerRecommendations } from "@/lib/collabApi";

function RecommendationsContent() {
  const { getAccessToken } = useAuth();
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [recs, setRecs] = useState([]);
  const [compareIds, setCompareIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    (async () => {
      const token = await getAccessToken();
      if (!token) {
        setLoading(false);
        return;
      }
      const pRes = await listClientProjects(token);
      const list = pRes.ok ? pRes.data?.projects || [] : [];
      setProjects(list);
      if (list[0]) setProjectId(list[0].id);
      setLoading(false);
    })();
  }, [getAccessToken]);

  useEffect(() => {
    if (!projectId) return;
    (async () => {
      const token = await getAccessToken();
      if (!token) return;
      const rRes = await getFreelancerRecommendations(projectId, token);
      if (rRes.ok) setRecs(rRes.data?.recommendations || []);
    })();
  }, [projectId, getAccessToken]);

  const toggleCompare = (uid) => {
    setCompareIds((prev) => prev.includes(uid) ? prev.filter((x) => x !== uid) : prev.length >= 3 ? prev : [...prev, uid]);
  };

  const handleSelect = async (uid, st) => {
    const token = await getAccessToken();
    if (!token || !projectId) return;
    const res = await selectFreelancerForProject(projectId, uid, st, token);
    if (!res.ok) { notify("error", res.error || "Unable to save selection."); return; }
    notify("success", `Freelancer marked ${st} for this project.`);
  };

  const compared = recs.filter((r) => compareIds.includes(r.user_id));

  return (
    <div className="analysis-stack">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Select Project for AI Recommendations</h2>
            <p className="card-subtitle">Scores use real published skills, verified certificates, experience, portfolio, reviews, and availability. Assistive only — client makes final selection.</p>
          </div>
          {projects.length > 0 && (
            <select className="select-input" style={{ maxWidth: "280px" }} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          )}
        </div>
        {!loading && projects.length === 0 && (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>Create a client project first to receive explainable freelancer recommendations.</p>
        )}
      </section>

      {compared.length >= 2 && (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Side-by-Side Comparison ({compared.length} / 3)</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCompareIds([])}>Clear</button>
          </div>
          <div className="compare-table-wrap">
            <table className="compare-table">
              <thead><tr><th>Attribute</th>{compared.map((f) => <th key={f.user_id}>{f.display_name}</th>)}</tr></thead>
              <tbody>
                <tr><td>Compatibility Score</td>{compared.map((f) => <td key={f.user_id}><strong>{f.compatibility_score}%</strong></td>)}</tr>
                <tr><td>Matched Skills</td>{compared.map((f) => <td key={f.user_id}>{(f.matched_skills || []).join(", ") || "—"}</td>)}</tr>
                <tr><td>Verified Certs</td>{compared.map((f) => <td key={f.user_id}>{f.verified_certificates}</td>)}</tr>
                <tr><td>Experience</td>{compared.map((f) => <td key={f.user_id}>{f.experience_years} yrs</td>)}</tr>
                <tr><td>Completed Projects</td>{compared.map((f) => <td key={f.user_id}>{f.completed_projects}</td>)}</tr>
                <tr><td>Review Rating</td>{compared.map((f) => <td key={f.user_id}>{f.average_review_rating ?? "No reviews yet"}</td>)}</tr>
                <tr><td>Availability</td>{compared.map((f) => <td key={f.user_id}>{f.availability_status}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card">
        <h2 className="card-title">Recommended Freelancers ({recs.length})</h2>
        {recs.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No published freelancer profiles exist yet. Real published accounts will be ranked automatically here.</p>
        ) : (
          <div className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {recs.map((f) => (
              <article key={f.user_id} className="project-row-card analysis-stack">
                <div className="card-header">
                  <div>
                    <div className="req-section__title-row">
                      <h3 className="card-title">{f.display_name}</h3>
                      <StatusBadge label={`Match: ${f.compatibility_score}%`} variant="confirmed" className="status-badge--compact" />
                      <StatusBadge label={f.availability_status} variant="neutral" className="status-badge--compact" />
                    </div>
                    <p className="card-subtitle">{f.headline || f.specialization || "Freelancer"} · {f.experience_years} yrs · {f.verified_certificates} verified cert(s)</p>
                  </div>
                  <div className="platform-inline-actions">
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => toggleCompare(f.user_id)}>{compareIds.includes(f.user_id) ? "Remove Compare" : "Compare"}</button>
                    <Link href={`/freelancers/${f.user_id}`} className="btn btn--secondary btn--sm">Profile</Link>
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => handleSelect(f.user_id, "SELECTED")}>Select</button>
                  </div>
                </div>
                <ul className="plain-list">{(f.reasons || []).map((r, i) => <li key={i}>{r}</li>)}</ul>
              </article>
            ))}
          </div>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function ClientRecommendationsPage() {
  return (
    <WorkspaceShell
      title="AI Freelancer Recommendations"
      description="Explainable compatibility matching and side-by-side comparison backed by real profiles and verified badges."
      breadcrumbs={[
        { label: "Client Dashboard", href: "/client/dashboard" },
        { label: "Find Freelancers", href: "/freelancers" },
        { label: "AI Matches & Compare" },
      ]}
      actions={
        <div className="ws-mode-tabs" role="tablist" aria-label="Freelancer discovery modes">
          <Link href="/freelancers" className="ws-mode-tab" role="tab" aria-selected="false">
            Directory
          </Link>
          <span className="ws-mode-tab is-active" role="tab" aria-selected="true">
            AI Matches &amp; Compare
          </span>
        </div>
      }
    >
      <RoleGuard requiredRole="client"><RecommendationsContent /></RoleGuard>
    </WorkspaceShell>
  );
}
