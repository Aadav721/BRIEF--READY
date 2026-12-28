"use client";

import { useEffect, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { getProjectHistory } from "@/lib/collabApi";

export default function ProjectHistoryView() {
  const { getAccessToken } = useAuth();
  const [data, setData] = useState({ archived_projects: [], collaborations: [], reviews: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!active) return;
      if (!token) {
        setLoading(false);
        return;
      }
      const res = await getProjectHistory(token);
      if (active && res.ok) setData(res.data || { archived_projects: [], collaborations: [], reviews: [] });
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [getAccessToken]);

  return (
    <div className="analysis-stack">
      <section className="card">
        <h2 className="card-title">Completed &amp; Declined Collaborations ({data.collaborations.length})</h2>
        {loading ? <p className="card-subtitle">Loading history…</p> : data.collaborations.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No completed or declined project records yet. Records are preserved permanently and never auto-deleted.</p>
        ) : (
          <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
            {data.collaborations.map((c) => (
              <li key={c.id} className="brief-item-row">
                <div>
                  <strong>{c.shared_project_title}</strong>
                  <p className="card-subtitle">{c.shared_organization_name || "Project"} · Updated {new Date(c.updated_at).toLocaleString()}</p>
                </div>
                <StatusBadge label={c.workflow_status} variant={c.workflow_status === "COMPLETED" ? "confirmed" : "neutral"} className="status-badge--compact" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Recorded Reviews ({data.reviews.length})</h2>
        {data.reviews.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No reviews recorded yet.</p> : (
          <ul className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {data.reviews.map((r) => (
              <li key={r.id} className="report-panel">
                <div className="req-section__title-row">
                  <strong>{r.reviewer_role === "client" ? "Client Review" : "Freelancer Feedback"}</strong>
                  <StatusBadge label={`${r.rating} / 5`} variant="confirmed" className="status-badge--compact" />
                </div>
                <p className="card-subtitle" style={{ marginTop: "0.3rem" }}>{r.comment}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
