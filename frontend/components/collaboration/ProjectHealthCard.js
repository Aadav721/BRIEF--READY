"use client";

import Link from "next/link";
import { Edit3 } from "lucide-react";
import { useEffect, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import { OrbitalProgressRing } from "@/components/workspace/MotionPrimitives";
import { useAuth } from "@/components/providers/AuthProvider";
import { getHealthOverview } from "@/lib/collabApi";
import { canEditProjectBrief } from "@/lib/projectBriefEdit";

function healthVariant(status) {
  if (status === "ON_TRACK") return "confirmed";
  if (status === "AT_RISK") return "unclear";
  return "unavailable";
}

function healthTone(status) {
  if (status === "ON_TRACK") return "cyan";
  if (status === "AT_RISK") return "amber";
  return "rose";
}

export default function ProjectHealthCard({ role, projects = null, selections = [] }) {
  const { getAccessToken } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!token || !active) return;
      const res = await getHealthOverview(token);
      if (active && res.ok && Array.isArray(res.data?.projects)) {
        setItems(res.data.projects);
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [getAccessToken]);

  return (
    <section className="card" aria-label="AI Project Health Monitor">
      <div className="card-header">
        <div>
          <h2 className="card-title">AI Project Health Monitor</h2>
          <p className="card-subtitle">
            Rule-based ON TRACK / AT RISK / DELAYED classification derived strictly from real submissions, deadlines, and activity. Advisory only.
          </p>
        </div>
        <StatusBadge label="Live Monitor" variant="connected" className="status-badge--compact" />
      </div>

      {loading ? (
        <div className="ws-skeleton-stack">
          <span className="ws-shimmer" style={{ width: "100%", height: 68 }} />
        </div>
      ) : items.length === 0 ? (
        <p className="tbc-line" style={{ marginTop: "0.75rem" }}>
          No active projects to monitor yet. Health alerts appear automatically once projects are active.
        </p>
      ) : (
        <div className="analysis-stack" style={{ marginTop: "0.75rem" }}>
          {items.map((p) => {
            const recs = role === "client" ? (p.client_actions || []) : (p.freelancer_actions || []);
            const matchedProject = Array.isArray(projects)
              ? projects.find((item) => item.id === p.project_id) || p
              : p;
            const projectSelections = Array.isArray(selections)
              ? selections.filter((sel) => sel.project_id === p.project_id)
              : [];
            const editable = role === "client" && canEditProjectBrief(matchedProject, projectSelections);
            return (
              <article key={p.project_id} className="project-row-card">
                <div style={{ display: "flex", alignItems: "center", gap: "1.15rem", flexWrap: "wrap" }}>
                  <OrbitalProgressRing
                    percent={p.score ?? 0}
                    size={72}
                    stroke={6}
                    label={`${p.score ?? 0}`}
                    sublabel="SCORE"
                    tone={healthTone(p.health_status)}
                  />
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div className="req-section__title-row" style={{ justifyContent: "space-between", width: "100%" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
                        <h3 className="card-title">{p.title}</h3>
                        <StatusBadge label={p.health_status} variant={healthVariant(p.health_status)} className="status-badge--compact" />
                      </div>
                      {role === "client" && (
                        editable ? (
                          <Link
                            href={`/create?projectId=${encodeURIComponent(p.project_id)}`}
                            className="btn btn--secondary btn--sm"
                          >
                            <Edit3 size={13} />
                            <span>Edit Project</span>
                          </Link>
                        ) : (
                          <Link href="/client/projects" className="btn btn--ghost btn--sm">
                            View Project
                          </Link>
                        )
                      )}
                    </div>
                    <p className="card-subtitle">
                      Status: {p.status} · Progress: {p.progress_percent ?? 0}% · Updated {new Date(p.computed_at).toLocaleString()}
                    </p>
                    <div className="progress-bar-track" style={{ marginTop: "0.5rem" }}>
                      <div className="progress-bar-fill" style={{ width: `${p.progress_percent ?? 0}%` }} />
                    </div>
                  </div>
                </div>
                {Array.isArray(p.evidence) && p.evidence.length > 0 && (
                  <ul className="plain-list" style={{ marginTop: "0.65rem" }}>
                    {p.evidence.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                )}
                {recs.length > 0 && (
                  <p className="card-subtitle" style={{ marginTop: "0.45rem" }}>
                    <strong>Recommended next action ({role}):</strong> {recs[0]}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
