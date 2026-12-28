"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  adminDecideCertificate,
  adminDownloadCertificate,
  adminListAuditLogs,
  adminListCertificates,
  getAdminOverview,
} from "@/lib/round3Api";

function AdminConsoleContent() {
  const { getAccessToken } = useAuth();
  const [tab, setTab] = useState("certificates");
  const [overview, setOverview] = useState(null);
  const [certs, setCerts] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [error, setError] = useState("");
  const [certForm, setCertForm] = useState({});
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [oRes, cRes, aRes] = await Promise.all([
      getAdminOverview(token),
      adminListCertificates(token),
      adminListAuditLogs(token),
    ]);
    if (!oRes.ok) { setError(oRes.error || "Unable to load admin console."); return; }
    setError("");
    setOverview(oRes.data);
    setCerts(cRes.ok ? cRes.data?.certificates || [] : []);
    setAuditLogs(aRes.ok ? aRes.data?.audit_logs || [] : []);
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const handleCertDownload = async (id) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await adminDownloadCertificate(id, token);
    if (!res.ok || !res.data?.signed_url) { notify("error", res.error || "Unable to generate download URL."); return; }
    window.open(res.data.signed_url, "_blank", "noopener,noreferrer");
  };

  const handleCertDecision = async (certId) => {
    const draft = certForm[certId] || { decision: "UNVERIFIED", reviewer_notes: "", reviewer_evidence_url: "" };
    if (!draft.reviewer_notes.trim()) { notify("error", "Reviewer notes are required."); return; }
    const token = await getAccessToken();
    if (!token) return;
    const res = await adminDecideCertificate(certId, {
      decision: draft.decision,
      reviewer_notes: draft.reviewer_notes.trim(),
      reviewer_evidence_url: draft.reviewer_evidence_url?.trim() || null,
    }, token);
    if (!res.ok) { notify("error", res.error || "Decision failed."); return; }
    notify("success", `Certificate updated to ${draft.decision}.`);
    await refresh();
  };

  return (
    <div className="analysis-stack">
      {error && <div className="notice-box notice-box--error" role="alert"><p>{error}</p></div>}

      {overview && (
        <section className="stats-grid">
          <article className="card"><p className="card-subtitle">Certificates Pending Review</p><h2 className="card-title">{overview.certificates?.pending_review ?? 0}</h2></article>
          <article className="card"><p className="card-subtitle">Verified Certificates</p><h2 className="card-title">{overview.certificates?.verified ?? 0}</h2></article>
          <article className="card"><p className="card-subtitle">Rejected / Expired</p><h2 className="card-title">{(overview.certificates?.rejected ?? 0) + (overview.certificates?.expired ?? 0)}</h2></article>
          <article className="card"><p className="card-subtitle">Backend Service Role</p><h2 className="card-title">{overview.service_role_configured ? "Configured" : "Unset"}</h2></article>
        </section>
      )}

      <div className="platform-inline-actions">
        <button type="button" className={`btn btn--sm ${tab === "certificates" ? "btn--primary" : "btn--secondary"}`} onClick={() => setTab("certificates")}>Certificate Reviews ({certs.length})</button>
        <button type="button" className={`btn btn--sm ${tab === "audit" ? "btn--primary" : "btn--secondary"}`} onClick={() => setTab("audit")}>Audit Logs ({auditLogs.length})</button>
      </div>

      {tab === "certificates" && (
        <section className="card analysis-stack">
          <h2 className="card-title">Manual Certificate Review Queue</h2>
          {!overview?.service_role_configured && (
            <div className="notice-box notice-box--info">
              <p><strong>Service Role Unset:</strong> Reading certificates works, while persisting manual status changes requires <code>SUPABASE_SERVICE_ROLE_KEY</code> on the Render backend.</p>
            </div>
          )}
          {certs.length === 0 ? <p className="tbc-line">No certificates found.</p> : (
            <div className="analysis-stack">
              {certs.map((c) => {
                const draft = certForm[c.id] || { decision: "UNVERIFIED", reviewer_notes: "", reviewer_evidence_url: "" };
                return (
                  <article key={c.id} className="project-row-card analysis-stack">
                    <div className="card-header">
                      <div><strong>{c.title}</strong> ({c.issuing_organization})<p className="card-subtitle">Status: {c.verification_status} · Expiry: {c.expiry_date || "None"}</p></div>
                      <button type="button" className="btn btn--secondary btn--sm" onClick={() => handleCertDownload(c.id)}>Inspect File</button>
                    </div>
                    <div className="brief-form-grid">
                      <select aria-label={`Decision for ${c.title}`} className="select-input" value={draft.decision} onChange={(e) => setCertForm((p) => ({ ...p, [c.id]: { ...draft, decision: e.target.value } }))}>
                        <option value="VERIFIED">VERIFIED (official issuer proof required)</option>
                        <option value="UNVERIFIED">UNVERIFIED</option>
                        <option value="REJECTED">REJECTED</option>
                        <option value="EXPIRED">EXPIRED</option>
                      </select>
                      <input className="text-input" placeholder="Evidence URL (https://… optional)" value={draft.reviewer_evidence_url} onChange={(e) => setCertForm((p) => ({ ...p, [c.id]: { ...draft, reviewer_evidence_url: e.target.value } }))} />
                      <input className="text-input brief-span-full" placeholder="Required reviewer notes explaining decision…" value={draft.reviewer_notes} onChange={(e) => setCertForm((p) => ({ ...p, [c.id]: { ...draft, reviewer_notes: e.target.value } }))} />
                      <div className="brief-span-full"><button type="button" className="btn btn--primary btn--sm" onClick={() => handleCertDecision(c.id)}>Record Manual Decision</button></div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === "audit" && (
        <section className="card analysis-stack">
          <h2 className="card-title">Immutable Admin Audit Logs</h2>
          {auditLogs.length === 0 ? <p className="tbc-line">No administrative actions recorded yet.</p> : (
            <ul className="brief-item-list">
              {auditLogs.map((a) => (
                <li key={a.id} className="brief-item-row">
                  <div><strong>{a.action_type}</strong> · {a.target_table} ({a.target_id.slice(0, 8)}…)<p className="card-subtitle">{a.reason}</p></div>
                  <span className="card-subtitle">{new Date(a.created_at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function AdminPage() {
  return (
    <WorkspaceShell
      title="Admin Governance Console"
      description="Strictly restricted administrator workspace for manual certificate verification and immutable audit trails."
      breadcrumbs={[{ label: "Admin Console" }]}
    >
      <RoleGuard requiredRole="admin"><AdminConsoleContent /></RoleGuard>
    </WorkspaceShell>
  );
}
