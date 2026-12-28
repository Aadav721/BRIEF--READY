"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFreelancerPerformance } from "@/lib/collabApi";

function PerformanceContent() {
  const { getAccessToken } = useAuth();
  const [perf, setPerf] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const pRes = await getFreelancerPerformance(token);
    if (pRes.ok) setPerf(pRes.data);
    setLoading(false);
  }, [getAccessToken]);

  useEffect(() => { load(); }, [load]);

  const m = perf?.metrics;

  return (
    <div className="analysis-stack">
      <section className="card">
        <h2 className="card-title">Transparent Performance Metrics</h2>
        <p className="card-subtitle">Computed strictly from real platform records — zero invented ratings, penalties, or predictions.</p>
        {loading || !m ? <p className="card-subtitle">Calculating metrics…</p> : (
          <>
            <div className="analysis-report-grid" style={{ marginTop: "0.75rem" }}>
              <div className="report-panel"><h3>Completed Projects</h3><p><strong>{m.completed_projects}</strong></p></div>
              <div className="report-panel"><h3>Active Projects</h3><p><strong>{m.active_projects}</strong></p></div>
              <div className="report-panel"><h3>Client Review Rating</h3><p><strong>{m.average_rating === null ? "No reviews yet" : `${m.average_rating} / 5 (${m.review_count})`}</strong></p></div>
            </div>
            <ul className="plain-list" style={{ marginTop: "0.75rem" }}>
              <li>{perf.explanations?.average_rating}</li>
            </ul>
          </>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerPerformancePage() {
  return (
    <WorkspaceShell
      title="Performance"
      description="Track real project metrics and client feedback."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Performance" }]}
    >
      <RoleGuard requiredRole="freelancer"><PerformanceContent /></RoleGuard>
    </WorkspaceShell>
  );
}
