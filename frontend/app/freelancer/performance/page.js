"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { getCertificateReminders, getFreelancerPerformance, updateCertificateReminderDays } from "@/lib/collabApi";

function PerformanceContent() {
  const { getAccessToken } = useAuth();
  const [perf, setPerf] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const load = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [pRes, rRes] = await Promise.all([getFreelancerPerformance(token), getCertificateReminders(token)]);
    if (pRes.ok) setPerf(pRes.data);
    if (rRes.ok) setReminders(rRes.data?.reminders || []);
    setLoading(false);
  }, [getAccessToken]);

  useEffect(() => { load(); }, [load]);

  const handleReminderDays = async (certId, days) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await updateCertificateReminderDays(certId, days, token);
    if (res.ok) {
      setToast({ type: "success", message: `Reminder window updated to ${days} days.` });
      window.setTimeout(() => setToast(null), 2400);
      load();
    }
  };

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
              <div className="report-panel"><h3>Approved Milestones</h3><p><strong>{m.approved_milestones}</strong></p></div>
              <div className="report-panel"><h3>On-Time Milestones</h3><p><strong>{m.on_time_milestone_percent === null ? "No dated approvals yet" : `${m.on_time_milestone_percent}%`}</strong></p></div>
              <div className="report-panel"><h3>Verified Certificates</h3><p><strong>{m.verified_certificates} / {m.total_certificates}</strong></p></div>
              <div className="report-panel"><h3>Client Review Rating</h3><p><strong>{m.average_rating === null ? "No reviews yet" : `${m.average_rating} / 5 (${m.review_count})`}</strong></p></div>
            </div>
            <ul className="plain-list" style={{ marginTop: "0.75rem" }}>
              <li>{perf.explanations?.on_time_milestone_percent}</li>
              <li>{perf.explanations?.average_rating}</li>
            </ul>
          </>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">Certificate Expiry Reminders ({reminders.length})</h2>
        <p className="card-subtitle">Expiry dates and verification status remain strictly separate — reminders never change verification status.</p>
        {reminders.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No certificates with expiry dates configured.</p> : (
          <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
            {reminders.map((c) => (
              <li key={c.id} className="brief-item-row">
                <div>
                  <div className="req-section__title-row">
                    <strong>{c.title}</strong>
                    <StatusBadge label={c.reminder_state} variant={c.reminder_state === "EXPIRED" ? "unavailable" : c.reminder_state === "EXPIRING_SOON" ? "unclear" : "confirmed"} className="status-badge--compact" />
                    <StatusBadge label={c.verification_status} variant="neutral" className="status-badge--compact" />
                  </div>
                  <p className="card-subtitle">Expires {c.expiry_date} ({c.days_remaining} day(s) remaining)</p>
                </div>
                <select className="select-input" style={{ maxWidth: "150px" }} value={c.expiry_reminder_days || 30} onChange={(e) => handleReminderDays(c.id, Number(e.target.value))}>
                  {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d}-day alert</option>)}
                </select>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerPerformancePage() {
  return (
    <WorkspaceShell
      title="Performance & Certificate Reminders"
      description="Track real project metrics, client feedback, and upcoming certificate renewals."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Performance" }]}
    >
      <RoleGuard requiredRole="freelancer"><PerformanceContent /></RoleGuard>
    </WorkspaceShell>
  );
}
