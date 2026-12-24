"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  getFreelancerDetail,
  listClientProjects,
  selectFreelancerForProject,
} from "@/lib/api";
import CredibilityPanel from "@/components/trust/CredibilityPanel";

function certVariant(status) {
  if (status === "VERIFIED") return "connected";
  if (status === "PENDING") return "connecting";
  return "neutral";
}

export default function FreelancerDetailPage() {
  const params = useParams();
  const freelancerId = params?.id;
  const { platformProfile, getAccessToken } = useAuth();
  const role = platformProfile?.account_role ?? null;

  const [freelancer, setFreelancer] = useState(null);
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [selectionType, setSelectionType] = useState("SHORTLISTED");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!freelancerId) return;
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!token || !active) return;
      const res = await getFreelancerDetail(freelancerId, token);
      if (!active) return;
      if (res.ok && res.data?.freelancer) {
        setFreelancer(res.data.freelancer);
      } else {
        setError(res.error || "Freelancer profile not found or private.");
      }
      if (role === "client") {
        const pRes = await listClientProjects(token);
        if (active && pRes.ok && Array.isArray(pRes.data?.projects)) {
          setProjects(pRes.data.projects);
          if (pRes.data.projects[0]) setSelectedProjectId(pRes.data.projects[0].id);
        }
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [freelancerId, role, getAccessToken]);

  const handleSelect = async () => {
    if (!selectedProjectId || !freelancerId) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await selectFreelancerForProject(selectedProjectId, freelancerId, selectionType, token);
    if (!res.ok) {
      setToast({ type: "error", message: res.error || "Unable to update project selection." });
      return;
    }
    setToast({
      type: "success",
      message: `Freelancer marked ${selectionType} for your project.`,
    });
    window.setTimeout(() => setToast(null), 2800);
  };

  return (
    <WorkspaceShell
      title={freelancer?.display_name || "Freelancer Profile"}
      description={freelancer?.headline || "Public freelancer profile and sanitized verification badges."}
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Freelancers", href: "/freelancers" },
        { label: freelancer?.display_name || "Profile" },
      ]}
      actions={
        <Link href="/freelancers" className="btn btn--secondary btn--sm">
          ← Back to Directory
        </Link>
      }
    >
      {loading ? (
        <section className="card"><p className="card-subtitle">Loading profile…</p></section>
      ) : error || !freelancer ? (
        <section className="card">
          <h2 className="card-title">Profile Unavailable</h2>
          <p className="card-subtitle">{error || "This freelancer profile is private or does not exist."}</p>
        </section>
      ) : (
        <div className="analysis-stack">
          <section className="verification-pair-grid">
            <div className="card">
              <h2 className="card-title">Identity Verification</h2>
              <p className="card-subtitle">Tracked separately from certificate verification.</p>
              <div style={{ marginTop: "0.75rem" }}>
                <StatusBadge
                  label={freelancer.identity_verification_badge}
                  variant={freelancer.identity_verification_badge === "VERIFIED" ? "connected" : "neutral"}
                />
              </div>
            </div>
            <div className="card">
              <h2 className="card-title">Certificate Verification</h2>
              <p className="card-subtitle">Sanitized badges only — private certificate files are never exposed.</p>
              <div className="badge-row" style={{ marginTop: "0.75rem" }}>
                <StatusBadge label={`Verified: ${freelancer.certificate_counts?.verified ?? 0}`} variant={(freelancer.certificate_counts?.verified ?? 0) > 0 ? "connected" : "neutral"} className="status-badge--compact" />
                <StatusBadge label={`Pending: ${freelancer.certificate_counts?.pending ?? 0}`} variant="connecting" className="status-badge--compact" />
                <StatusBadge label={`Unverified: ${freelancer.certificate_counts?.unverified ?? 0}`} variant="neutral" className="status-badge--compact" />
              </div>
            </div>
          </section>

          <CredibilityPanel freelancerId={freelancerId} />

          {role === "client" && projects.length > 0 && (
            <section className="card">
              <h2 className="card-title">Shortlist or Select for Your Project</h2>
              <div className="inline-add-form" style={{ marginTop: "0.75rem" }}>
                <select className="select-input" value={selectedProjectId} onChange={(e) => setSelectedProjectId(e.target.value)}>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
                <select className="select-input" value={selectionType} onChange={(e) => setSelectionType(e.target.value)}>
                  <option value="SHORTLISTED">Shortlist</option>
                  <option value="SELECTED">Select for Project</option>
                </select>
                <button type="button" className="btn btn--primary" onClick={handleSelect}>
                  Save Selection
                </button>
              </div>
            </section>
          )}

          <section className="card">
            <h2 className="card-title">About &amp; Skills</h2>
            <p className="project-row-card__desc">{freelancer.bio || "No bio provided yet."}</p>
            <p className="card-subtitle" style={{ marginTop: "0.5rem" }}>
              Specialization: {freelancer.specialization || "Unspecified"} · Experience: {freelancer.years_experience ?? 0} yrs · Availability: {freelancer.availability_status}
              {freelancer.location ? ` · ${freelancer.location}` : ""}
              {freelancer.hourly_rate_note ? ` · ${freelancer.hourly_rate_note}` : ""}
            </p>
            <div className="badge-row" style={{ marginTop: "0.75rem" }}>
              {(freelancer.skills || []).map((s) => <span key={s} className="skill-chip">{s}</span>)}
            </div>
          </section>

          <section className="card">
            <h2 className="card-title">Certificates ({freelancer.certificates?.length ?? 0})</h2>
            {(freelancer.certificates || []).length === 0 ? (
              <p className="card-subtitle">No public certificate badges shared.</p>
            ) : (
              <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
                {freelancer.certificates.map((c) => (
                  <li key={c.certificate_id} className="brief-item-row">
                    <div>
                      <strong>{c.title}</strong>
                      <p className="card-subtitle">
                        {c.issuing_organization}
                        {c.issue_date ? ` · Issued ${c.issue_date}` : ""}
                        {c.verification_method_label ? ` · ${c.verification_method_label}` : ""}
                      </p>
                    </div>
                    <StatusBadge label={c.verification_status} variant={certVariant(c.verification_status)} className="status-badge--compact" />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(freelancer.education?.length > 0 || freelancer.experience?.length > 0 || freelancer.portfolio_items?.length > 0) && (
            <section className="card analysis-stack">
              {freelancer.experience?.length > 0 && (
                <div>
                  <h2 className="card-title">Experience</h2>
                  <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
                    {freelancer.experience.map((e) => (
                      <li key={e.id} className="brief-item-row">
                        <div>
                          <strong>{e.role}</strong> — {e.company} {e.duration ? `(${e.duration})` : ""}
                          {e.summary && <p className="card-subtitle">{e.summary}</p>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {freelancer.education?.length > 0 && (
                <div>
                  <h2 className="card-title">Education</h2>
                  <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
                    {freelancer.education.map((e) => (
                      <li key={e.id} className="brief-item-row">
                        <span><strong>{e.degree}</strong> {e.field ? `in ${e.field}` : ""} — {e.institution} {e.year ? `(${e.year})` : ""}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {freelancer.portfolio_items?.length > 0 && (
                <div>
                  <h2 className="card-title">Portfolio</h2>
                  <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
                    {freelancer.portfolio_items.map((p) => (
                      <li key={p.id} className="brief-item-row">
                        <div>
                          <strong>{p.title}</strong>
                          {p.description && <p className="card-subtitle">{p.description}</p>}
                        </div>
                        {p.url && (
                          <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-link">
                            Open Link ↗
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </WorkspaceShell>
  );
}
