"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  deleteCertificate,
  getCertificateDownloadUrl,
  listOwnCertificates,
  setCertificateVisibility,
  uploadCertificateWithProgress,
} from "@/lib/api";
import { ShieldCheckIcon, TrashIcon, RefreshIcon } from "@/components/common/Icons";
import CredibilityPanel from "@/components/trust/CredibilityPanel";

const MAX_CERT_BYTES = 5 * 1024 * 1024;
const ALLOWED_CERT_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);

function badgeVariant(status) {
  if (status === "VERIFIED") return "connected";
  if (status === "PENDING") return "connecting";
  if (status === "REJECTED" || status === "EXPIRED") return "unavailable";
  return "neutral";
}

export default function FreelancerCertificatesPage() {
  const { loading: authLoading, profileLoading, platformProfile, getAccessToken } = useAuth();
  const role = platformProfile?.account_role ?? null;

  const [certs, setCerts] = useState([]);
  const [adminPersisted, setAdminPersisted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [lastResult, setLastResult] = useState(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadPhase, setUploadPhase] = useState("");
  const [toast, setToast] = useState(null);

  const [file, setFile] = useState(null);
  const [form, setForm] = useState({
    title: "",
    issuing_organization: "",
    credential_id: "",
    issue_date: "",
    expiry_date: "",
    issuer_verification_url: "",
    is_visible_on_profile: true,
    supersedes_certificate_id: "",
  });

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const refreshCerts = useCallback(async () => {
    if (role !== "freelancer") {
      setLoading(false);
      return;
    }
    const token = await getAccessToken();
    if (!token) return;
    const res = await listOwnCertificates(token);
    if (res.ok && Array.isArray(res.data?.certificates)) {
      setCerts(res.data.certificates);
      setAdminPersisted(Boolean(res.data.admin_verification_persistence_enabled));
    } else if (!res.ok) {
      setError(res.error || "Unable to load certificates.");
    }
    setLoading(false);
  }, [role, getAccessToken]);

  useEffect(() => {
    refreshCerts();
  }, [refreshCerts]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!file) {
      setError("Please select a PDF, PNG, or JPEG certificate file (max 5 MB).");
      return;
    }
    if (file.size === 0) {
      setError("The selected certificate file is empty (0 bytes). Please re-download or export a valid PDF, PNG, or JPEG file.");
      return;
    }
    if (!ALLOWED_CERT_TYPES.has(file.type)) {
      setError("Only PDF, PNG, and JPEG certificate files are allowed.");
      return;
    }
    if (file.size > MAX_CERT_BYTES) {
      setError("Certificate file exceeds the 5 MB limit.");
      return;
    }
    setSubmitting(true);
    setError("");
    setLastResult(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError("Session expired. Please sign in again.");
        return;
      }
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", form.title);
      fd.append("issuing_organization", form.issuing_organization);
      if (form.credential_id.trim()) fd.append("credential_id", form.credential_id.trim());
      if (form.issue_date) fd.append("issue_date", form.issue_date);
      if (form.expiry_date) fd.append("expiry_date", form.expiry_date);
      if (form.issuer_verification_url.trim()) {
        fd.append("issuer_verification_url", form.issuer_verification_url.trim());
      }
      fd.append("is_visible_on_profile", form.is_visible_on_profile ? "true" : "false");
      if (form.supersedes_certificate_id) {
        fd.append("supersedes_certificate_id", form.supersedes_certificate_id);
      }

      setUploadPct(0);
      setUploadPhase("uploading");
      const res = await uploadCertificateWithProgress(fd, token, (pct, phase) => {
        setUploadPct(pct);
        setUploadPhase(phase);
      });
      setUploadPhase("");
      if (!res.ok) {
        setError(res.error || "Certificate upload/analysis failed.");
        return;
      }
      setLastResult(res.data);
      if (res.data?.accepted) {
        notify("success", "Certificate uploaded to private storage and analyzed.");
        setFile(null);
        setForm({
          title: "",
          issuing_organization: "",
          credential_id: "",
          issue_date: "",
          expiry_date: "",
          issuer_verification_url: "",
          is_visible_on_profile: true,
          supersedes_certificate_id: "",
        });
        await refreshCerts();
      } else {
        notify("error", "Certificate rejected by file integrity check — see reasons below.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleVisibility = async (cert) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await setCertificateVisibility(cert.id, !cert.is_visible_on_profile, token);
    if (!res.ok) {
      notify("error", res.error || "Unable to update visibility.");
      return;
    }
    await refreshCerts();
  };

  const handleDownload = async (certId) => {
    const token = await getAccessToken();
    if (!token) return;
    const res = await getCertificateDownloadUrl(certId, token);
    if (!res.ok || !res.data?.signed_url) {
      notify("error", res.error || "Unable to generate private download link.");
      return;
    }
    window.open(res.data.signed_url, "_blank", "noopener,noreferrer");
  };

  const handleDelete = async (certId) => {
    if (!window.confirm("Delete this certificate file and its metadata?")) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await deleteCertificate(certId, token);
    if (!res.ok) {
      notify("error", res.error || "Delete failed.");
      return;
    }
    notify("success", "Certificate deleted.");
    await refreshCerts();
  };

  const prepareResubmit = (cert) => {
    setForm({
      title: cert.title || "",
      issuing_organization: cert.issuing_organization || "",
      credential_id: cert.credential_id || "",
      issue_date: cert.issue_date || "",
      expiry_date: cert.expiry_date || "",
      issuer_verification_url: cert.issuer_verification_url || "",
      is_visible_on_profile: Boolean(cert.is_visible_on_profile),
      supersedes_certificate_id: cert.id,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <WorkspaceShell
      title="Certificate Verification Center"
      description="Upload PDF, PNG, or JPEG certificates (≤5 MB). Files stay strictly private and are never publicly exposed to clients."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Certificates" },
      ]}
      actions={
        <Link href="/freelancer/profile" className="btn btn--secondary btn--sm">
          Back to Profile
        </Link>
      }
    >
      {authLoading || profileLoading ? (
        <section className="card">
          <p className="card-subtitle">Verifying account permissions…</p>
        </section>
      ) : role !== "freelancer" ? (
        <section className="card" role="alert">
          <h2 className="card-title">Freelancer Account Required</h2>
          <p className="card-subtitle">Only freelancer accounts can upload and manage certificates.</p>
        </section>
      ) : (
        <div className="analysis-stack">
          <section className="notice-box notice-box--info" role="note">
            <ShieldCheckIcon size={18} />
            <p>
              <strong>Verification Integrity Notice:</strong> OCR text extraction is{" "}
              <em>not</em> proof of authenticity. Automated AI-generated-document signals are heuristic
              only, never claim 100% accuracy, and can <strong>never independently reject</strong> a
              certificate. Verifying a certificate never automatically verifies your personal identity.
              {!adminPersisted && (
                <>
                  {" "}
                  <strong>Automated Record Status:</strong> Live integrity checks run immediately and
                  certificates safely default to <strong>PENDING</strong> review in PostgreSQL (never
                  auto-marked <strong>VERIFIED</strong> without official issuer confirmation).
                </>
              )}
            </p>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  {form.supersedes_certificate_id ? "Resubmit Certificate" : "Submit Certificate for Verification"}
                </h2>
                <p className="card-subtitle">
                  Validates magic bytes, integrity metadata, text consistency, issuer URL format, and AI heuristic signals.
                </p>
              </div>
              {form.supersedes_certificate_id && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setForm({ ...form, supersedes_certificate_id: "" })}
                >
                  Cancel Resubmit
                </button>
              )}
            </div>

            {error && (
              <div className="notice-box notice-box--error" role="alert">
                <p>{error}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="brief-form-grid">
              <div className="form-group">
                <label className="form-label" htmlFor="cert-title">Certificate Title *</label>
                <input id="cert-title" required className="text-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="AWS Certified Developer – Associate" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cert-issuer">Issuing Organization *</label>
                <input id="cert-issuer" required className="text-input" value={form.issuing_organization} onChange={(e) => setForm({ ...form, issuing_organization: e.target.value })} placeholder="Amazon Web Services" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cert-id">Credential ID (optional)</label>
                <input id="cert-id" className="text-input" value={form.credential_id} onChange={(e) => setForm({ ...form, credential_id: e.target.value })} placeholder="ABC-12345" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cert-url">Official Issuer Verification URL (https://)</label>
                <input id="cert-url" type="url" className="text-input" value={form.issuer_verification_url} onChange={(e) => setForm({ ...form, issuer_verification_url: e.target.value })} placeholder="https://www.credly.com/badges/..." />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cert-issue">Issue Date</label>
                <input id="cert-issue" type="date" className="text-input" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="cert-expiry">Expiry Date (optional)</label>
                <input id="cert-expiry" type="date" className="text-input" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} />
              </div>
              <div className="form-group brief-span-full">
                <label className="form-label" htmlFor="cert-file">Certificate File (PDF, PNG, JPEG — max 5 MB) *</label>
                <input
                  id="cert-file"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  className="text-input"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    if (picked && picked.size === 0) {
                      setFile(null);
                      setError("The selected certificate file is empty (0 bytes). Please re-download or export a valid PDF, PNG, or JPEG file.");
                      e.target.value = "";
                      return;
                    }
                    setError("");
                    setFile(picked);
                  }}
                />
                {file && (
                  <p className="card-subtitle" style={{ marginTop: "0.35rem" }}>
                    Selected: {file.name} ({file.size >= 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`})
                  </p>
                )}
              </div>
              <div className="form-group brief-span-full">
                <label className="publish-toggle">
                  <input
                    type="checkbox"
                    checked={form.is_visible_on_profile}
                    onChange={(e) => setForm({ ...form, is_visible_on_profile: e.target.checked })}
                  />
                  <span>Display sanitized verification badge on my public profile (private file is NEVER shared)</span>
                </label>
              </div>
              <div className="brief-span-full platform-inline-actions">
                <button type="submit" className="btn btn--primary" disabled={submitting}>
                  {submitting ? "Analyzing & Uploading…" : "Analyze & Submit Certificate"}
                </button>
              </div>
              {submitting && (
                <div className="brief-span-full upload-progress-wrap" role="status">
                  <div className="progress-bar-track">
                    <div className="progress-bar-fill" style={{ width: `${uploadPct}%` }} />
                  </div>
                  <p className="card-subtitle">
                    {uploadPhase === "analyzing"
                      ? "Upload complete — running integrity & text checks…"
                      : `Uploading certificate privately… ${uploadPct}%`}
                  </p>
                </div>
              )}
            </form>
          </section>

          {lastResult?.analysis_report && (
            <section className="card" aria-label="Latest verification analysis report">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Latest Verification Analysis Report</h2>
                  <p className="card-subtitle">{lastResult.analysis_report.summary}</p>
                </div>
                <StatusBadge
                  label={lastResult.analysis_report.status_decision}
                  variant={badgeVariant(lastResult.analysis_report.status_decision)}
                />
              </div>

              <div className="analysis-report-grid">
                <div className="report-panel">
                  <h3>Issuer Verification</h3>
                  <p><strong>{lastResult.analysis_report.issuer_verification.status}</strong></p>
                  <p className="card-subtitle">{lastResult.analysis_report.issuer_verification.note}</p>
                </div>
                <div className="report-panel">
                  <h3>OCR / Extraction Method</h3>
                  <p><strong>{lastResult.analysis_report.ocr_method}</strong></p>
                  <p className="card-subtitle">{lastResult.analysis_report.ocr_disclaimer}</p>
                </div>
                <div className="report-panel">
                  <h3>AI-Generated Document Signals</h3>
                  <p><strong>{lastResult.analysis_report.ai_detection_signals.assessment}</strong></p>
                  <p className="card-subtitle">{lastResult.analysis_report.ai_detection_signals.disclaimer}</p>
                </div>
              </div>

              {lastResult.analysis_report.reasons?.length > 0 && (
                <div className="project-subblock">
                  <strong>Decision Reasons</strong>
                  <ul className="plain-list">
                    {lastResult.analysis_report.reasons.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}

              {lastResult.analysis_report.consistency_checks?.length > 0 && (
                <div className="project-subblock">
                  <strong>Profile Consistency Checks</strong>
                  <ul className="brief-item-list">
                    {lastResult.analysis_report.consistency_checks.map((c, i) => (
                      <li key={i} className="brief-item-row">
                        <span><strong>{c.field}:</strong> {c.note}</span>
                        <StatusBadge
                          label={c.status}
                          variant={c.status === "MATCH" ? "connected" : c.status === "MISMATCH" ? "unavailable" : "neutral"}
                          className="status-badge--compact"
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {lastResult.analysis_report.tamper_signals?.length > 0 && (
                <div className="project-subblock">
                  <strong>Integrity &amp; Modification Signals</strong>
                  <ul className="brief-item-list">
                    {lastResult.analysis_report.tamper_signals.map((t, i) => (
                      <li key={i} className="brief-item-row">
                        <span>{t.message}</span>
                        <StatusBadge
                          label={t.severity}
                          variant={t.severity === "CRITICAL" ? "unavailable" : t.severity === "WARNING" ? "connecting" : "neutral"}
                          className="status-badge--compact"
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          <section className="card">
            <h2 className="card-title">My Submitted Certificates ({certs.length})</h2>
            {loading ? (
              <p className="card-subtitle">Loading certificates…</p>
            ) : certs.length === 0 ? (
              <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No certificates uploaded yet.</p>
            ) : (
              <div className="analysis-stack" style={{ marginTop: "1rem" }}>
                {certs.map((cert) => (
                  <article key={cert.id} className="project-row-card">
                    <div className="card-header">
                      <div>
                        <div className="req-section__title-row">
                          <h3 className="card-title">{cert.title}</h3>
                          <StatusBadge
                            label={cert.verification_status}
                            variant={badgeVariant(cert.verification_status)}
                            className="status-badge--compact"
                          />
                        </div>
                        <p className="card-subtitle">
                          {cert.issuing_organization} · Submission #{cert.submission_number} ·{" "}
                          {Math.round(cert.file_size_bytes / 1024)} KB · {cert.verification_method_label}
                        </p>
                      </div>
                      <div className="platform-inline-actions">
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => handleDownload(cert.id)}>
                          Private File
                        </button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => prepareResubmit(cert)}>
                          <RefreshIcon size={14} /> Resubmit
                        </button>
                        <button type="button" className="icon-btn icon-btn--danger" aria-label={`Delete ${cert.title}`} onClick={() => handleDelete(cert.id)}>
                          <TrashIcon size={15} />
                        </button>
                      </div>
                    </div>

                    <p className="card-subtitle">{cert.verification_summary}</p>
                    {cert.rejection_reason && (
                      <div className="notice-box notice-box--error" style={{ marginTop: "0.5rem" }}>
                        <p><strong>Rejection reason:</strong> {cert.rejection_reason}</p>
                      </div>
                    )}

                    <label className="publish-toggle" style={{ marginTop: "0.65rem" }}>
                      <input
                        type="checkbox"
                        checked={Boolean(cert.is_visible_on_profile)}
                        onChange={() => handleToggleVisibility(cert)}
                      />
                      <span>Show sanitized badge on public profile (REJECTED certs are always hidden)</span>
                    </label>

                    {cert.audit_logs?.length > 0 && (
                      <details className="project-subblock">
                        <summary>Audit History ({cert.audit_logs.length})</summary>
                        <ul className="plain-list">
                          {cert.audit_logs.map((log) => (
                            <li key={log.id}>
                              <strong>{log.new_status}</strong> ({log.actor_type}) — {log.reason}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
          <CredibilityPanel selfMode />
        </div>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </WorkspaceShell>
  );
}
