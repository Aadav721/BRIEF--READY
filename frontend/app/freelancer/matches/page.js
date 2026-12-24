"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { getSmartProjectMatches, saveOpportunity, unsaveOpportunity } from "@/lib/collabApi";

function MatchesContent() {
  const { getAccessToken } = useAuth();
  const [matches, setMatches] = useState([]);
  const [filters, setFilters] = useState({ skill: "", category: "", complexity: "", budgetMin: "", maxDurationDays: "" });
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const token = await getAccessToken();
    if (!token) return;
    const res = await getSmartProjectMatches(filters, token);
    if (res.ok) setMatches(res.data?.matches || []);
    setLoading(false);
  }, [filters, getAccessToken]);

  useEffect(() => { load(); }, [load]);

  const toggleSave = async (op) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = op.is_saved ? await unsaveOpportunity(op.project_id, token) : await saveOpportunity(op.project_id, token);
    if (res.ok) {
      setToast({ type: "success", message: op.is_saved ? "Removed from saved projects." : "Project saved." });
      window.setTimeout(() => setToast(null), 2400);
      load();
    }
  };

  return (
    <div className="analysis-stack">
      <section className="card">
        <div className="discovery-filter-grid">
          <input className="text-input" placeholder="Skill (e.g. Next.js)" value={filters.skill} onChange={(e) => setFilters({ ...filters, skill: e.target.value })} />
          <input className="text-input" placeholder="Category" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} />
          <select className="select-input" value={filters.complexity} onChange={(e) => setFilters({ ...filters, complexity: e.target.value })}>
            <option value="">Any complexity</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
          <input className="text-input" type="number" min={0} placeholder="Min budget" value={filters.budgetMin} onChange={(e) => setFilters({ ...filters, budgetMin: e.target.value })} />
          <input className="text-input" type="number" min={1} placeholder="Max days" value={filters.maxDurationDays} onChange={(e) => setFilters({ ...filters, maxDurationDays: e.target.value })} />
        </div>
        <div style={{ marginTop: "0.75rem" }}><button type="button" className="btn btn--secondary btn--sm" onClick={load}>Apply Filters</button></div>
      </section>

      <section className="card">
        <h2 className="card-title">Personalized Project Matches ({matches.length})</h2>
        {loading ? <p className="card-subtitle">Ranking opportunities…</p> : matches.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No published open opportunities match your filters right now.</p>
        ) : (
          <div className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {matches.map((m) => (
              <article key={m.project_id} className="project-row-card analysis-stack">
                <div className="card-header">
                  <div>
                    <div className="req-section__title-row">
                      <h3 className="card-title">{m.title}</h3>
                      <StatusBadge label={`Match: ${m.match_percent}%`} variant="confirmed" className="status-badge--compact" />
                      <StatusBadge label={m.complexity || "MEDIUM"} variant="neutral" className="status-badge--compact" />
                    </div>
                    <p className="card-subtitle">
                      {m.category} · {m.budget_min || m.budget_max ? `${m.currency} ${m.budget_min ?? 0}–${m.budget_max ?? "?"}` : "Budget: To Be Confirmed"}
                      {m.estimated_duration_days ? ` · ~${m.estimated_duration_days} days` : ""}
                      {m.deadline ? ` · Deadline: ${m.deadline}` : ""}
                    </p>
                  </div>
                  <div className="platform-inline-actions">
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => toggleSave(m)}>{m.is_saved ? "Saved ★" : "Save"}</button>
                    <Link href="/freelancer/projects" className="btn btn--primary btn--sm">View Details</Link>
                  </div>
                </div>
                <p className="project-row-card__desc">{m.summary}</p>
                {m.matching_skills?.length > 0 && <div className="badge-row">{m.matching_skills.map((s) => <span key={s} className="skill-chip">✓ {s}</span>)}</div>}
                <ul className="plain-list">{(m.reasons || []).map((r, i) => <li key={i}>{r}</li>)}</ul>
              </article>
            ))}
          </div>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerMatchesPage() {
  return (
    <WorkspaceShell
      title="Smart Project Matches"
      description="Opportunities matched transparently against your real skills, preferred categories, certificates, and availability."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Smart Matches" }]}
    >
      <RoleGuard requiredRole="freelancer"><MatchesContent /></RoleGuard>
    </WorkspaceShell>
  );
}
