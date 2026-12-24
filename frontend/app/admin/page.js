"use client";

import { useCallback, useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  adminAddDisputeNote,
  adminDecideCertificate,
  adminDownloadCertificate,
  adminGetDisputeDetail,
  adminListAuditLogs,
  adminListCertificates,
  adminListDisputes,
  adminUpdateDispute,
  getAdminOverview,
} from "@/lib/round3Api";

function AdminConsoleContent() {
  const { getAccessToken } = useAuth();
  const [tab, setTab] = useState("disputes");
  const [overview, setOverview] = useState(null);
  const [disputes, setDisputes] = useState([]);
  const [selectedDispute, setSelectedDispute] = useState(null);
  const [certs, setCerts] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [error, setError] = useState("");
  const [noteText, setNoteText] = useState("");
  const [resolutionForm, setResolutionForm] = useState({ status: "UNDER_REVIEW", resolution_decision: "", resolution_note: "" });
  const [certForm, setCertForm] = useState({});
  const [toast, setToast] = useState(null);

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [oRes, dRes, cRes, aRes] = await Promise.all([
      getAdminOverview(token),
      adminListDisputes(token),
      adminListCertificates(token),
      adminListAuditLogs(token),
    ]);
    if (!oRes.ok) { setError(oRes.error || "Unable to load admin console."); return; }
    setError("");
    setOverview(oRes.data);
    setDisputes(dRes.ok ? dRes.data?.disputes || [] : []);
    setCerts(cRes.ok ? cRes.data?.certificates || [] : []);
    setAuditLogs(aRes.ok ? aRes.data?.audit_logs || [] : []);
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const openDispute = async (id) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await adminGetDisputeDetail(id, token);
    if (!res.ok) { notify("error", res.error || "Unable to load dispute."); return; }
    setSelectedDispute(res.data);
    setResolutionForm({
      status: res.data?.dispute?.status || "UNDER_REVIEW",
      resolution_decision: res.data?.dispute?.resolution_decision || "",
      resolution_note: res.data?.dispute?.resolution_note || "",
    });
  };

  const handleUpdateDispute = async (e) => {
    e.preventDefault();
    if (!selectedDispute?.dispute?.id) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await adminUpdateDispute(selectedDispute.dispute.id, resolutionForm, token);
    if (!res.ok) { notify("error", res.error || "Dispute update failed."); return; }
    notify("success", "Dispute updated and recorded in audit logs.");
    await openDispute(selectedDispute.dispute.id);
    await refresh();
  };

  const handleAddNote = async () => {
    if (!selectedDispute?.dispute?.id || !noteText.trim()) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await adminAddDisputeNote(selectedDispute.dispute.id, noteText.trim(), token);
    if (!res.ok) { notify("error", res.error || "Unable to save internal note."); return; }
    setNoteText("");
    notify("success", "Internal note saved (hidden from parties).");
    await openDispute(selectedDispute.dispute.id);
  };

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
          <article className="card"><p className="card-subtitle">Open Disputes</p><h2 className="card-title">{overview.disputes?.open ?? 0} / {overview.disputes?.total ?? 0}</h2></article>
          <article className="card"><p className="card-subtitle">Certificates Pending Review</p><h2 className="card-title">{overview.certificates?.pending_review ?? 0}</h2></article>
          <article className="card"><p className="card-subtitle">Verified Certificates</p><h2 className="card-title">{overview.certificates?.verified ?? 0}</h2></article>
          <article className="card"><p className="card-subtitle">Backend Service Role</p><h2 className="card-title">{overview.service_role_configured ? "Configured" : "Unset"}</h2></article>
        </section>
      )}

      <div className="platform-inline-actions">
        <button type="button" className={`btn btn--sm ${tab === "disputes" ? "btn--primary" : "btn--secondary"}`} onClick={() => setTab("disputes")}>Disputes ({disputes.length})</button>
        <button type="button" className={`btn btn--sm ${tab === "certificates" ? "btn--primary" : "btn--secondary"}`} onClick={() => setTab("certificates")}>Certificate Reviews ({certs.length})</button>
        <button type="button" className={`btn btn--sm ${tab === "audit" ? "btn--primary" : "btn--secondary"}`} onClick={() => setTab("audit")}>Audit Logs ({auditLogs.length})</button>
      </div>

      {tab === "disputes" && (
        <section className="card analysis-stack">
          <h2 className="card-title">Dispute Governance Queue</h2>
          {disputes.length === 0 ? <p className="tbc-line">No disputes filed.</p> : (
            <ul className="brief-item-list">
              {disputes.map((d) => (
                <li key={d.id} className="brief-item-row">
                  <div><strong>{d.category}</strong> — {d.description.slice(0, 120)}<p className="card-subtitle">Opened by {d.opened_by_role} · {new Date(d.created_at).toLocaleString()}</p></div>
                  <div className="platform-inline-actions">
                    <StatusBadge label={d.status} variant={d.status === "RESOLVED" ? "confirmed" : "connecting"} className="status-badge--compact" />
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => openDispute(d.id)}>Inspect</button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {selectedDispute?.dispute && (
            <div className="report-panel analysis-stack" style={{ marginTop: "0.75rem" }}>
              <h3 className="card-title">Inspecting Dispute: {selectedDispute.dispute.category}</h3>
              <p>{selectedDispute.dispute.description}</p>
              <div className="project-subblock">
                <strong>Party Statements ({selectedDispute.messages?.length || 0})</strong>
                <ul className="plain-list">{(selectedDispute.messages || []).map((m) => <li key={m.id}><strong>{m.sender_role}:</strong> {m.body}</li>)}</ul>
              </div>
              <form onSubmit={handleUpdateDispute} className="brief-form-grid">
                <div className="form-group">
                  <label className="form-label" htmlFor="adm-status">Status</label>
                  <select id="adm-status" className="select-input" value={resolutionForm.status} onChange={(e) => setResolutionForm({ ...resolutionForm, status: e.target.value })}>
                    {["OPEN", "UNDER_REVIEW", "AWAITING_RESPONSE", "RESOLVED", "CLOSED"].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="adm-dec">Resolution Decision</label>
                  <input id="adm-dec" className="text-input" placeholder="e.g., Mutual revision granted" value={resolutionForm.resolution_decision} onChange={(e) => setResolutionForm({ ...resolutionForm, resolution_decision: e.target.value })} />
                </div>
                <div className="form-group brief-span-full">
                  <label className="form-label" htmlFor="adm-note">Public Resolution Note</label>
                  <textarea id="adm-note" className="text-area" rows={2} value={resolutionForm.resolution_note} onChange={(e) => setResolutionForm({ ...resolutionForm, resolution_note: e.target.value })} />
                </div>
                <div className="brief-span-full"><button type="submit" className="btn btn--primary btn--sm">Save Decision &amp; Audit</button></div>
              </form>
              <div className="project-subblock analysis-stack">
                <strong>Internal Admin Notes (Strictly Hidden from Parties)</strong>
                <ul className="plain-list">{(selectedDispute.internal_notes || []).map((n) => <li key={n.id}>{n.note} <span className="card-subtitle">({new Date(n.created_at).toLocaleString()})</span></li>)}</ul>
                <div className="inline-add-form">
                  <input className="text-input" placeholder="Add internal reviewer note…" value={noteText} onChange={(e) => setNoteText(e.target.value)} />
                  <button type="button" className="btn btn--secondary btn--sm" onClick={handleAddNote}>Save Internal Note</button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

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
      description="Strictly restricted administrator workspace for dispute resolution, manual certificate verification, and immutable audit trails."
      breadcrumbs={[{ label: "Admin Console" }]}
    >
      <RoleGuard requiredRole="admin"><AdminConsoleContent /></RoleGuard>
    </WorkspaceShell>
  );
}
