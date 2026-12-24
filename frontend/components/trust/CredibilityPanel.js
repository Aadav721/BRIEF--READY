"use client";

import { useEffect, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { getFreelancerCredibilityProfile, getMyCredibilityProfile } from "@/lib/round3Api";

function statusVariant(st) {
  if (st === "VERIFIED" || st === "STRONG_EVIDENCE") return "confirmed";
  if (st === "PENDING" || st === "SUPPORTING_EVIDENCE") return "connecting";
  if (st === "REJECTED" || st === "EXPIRED") return "unavailable";
  return "neutral";
}

export default function CredibilityPanel({ freelancerId = null, selfMode = false }) {
  const { getAccessToken } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!token) return;
      const res = selfMode
        ? await getMyCredibilityProfile(token)
        : freelancerId
          ? await getFreelancerCredibilityProfile(freelancerId, token)
          : { ok: false };
      if (!active) return;
      if (res.ok) setData(res.data);
      else if (res.error) setError(res.error);
    })();
    return () => { active = false; };
  }, [freelancerId, selfMode, getAccessToken]);

  if (error) return <div className="notice-box notice-box--info"><p>{error}</p></div>;
  if (!data) return null;

  const cert = data.certificate_verification || {};
  const skills = data.skill_assessment || {};
  const identity = data.identity_verification || {};

  return (
    <section className="card analysis-stack" aria-label="Trust and credential verification">
      <h2 className="card-title">Trust &amp; Credential Profile</h2>
      <p className="card-subtitle">Certificate verification, skill assessment evidence, and identity verification are strictly separated.</p>

      <div className="analysis-report-grid">
        <div className="report-panel">
          <h3>1. Certificate Verification</h3>
          <p className="card-subtitle">
            Verified: <strong>{cert.counts?.VERIFIED ?? 0}</strong> · Pending: <strong>{cert.counts?.PENDING ?? 0}</strong> ·
            Unverified: <strong>{cert.counts?.UNVERIFIED ?? 0}</strong> · Expired: <strong>{cert.counts?.EXPIRED ?? 0}</strong>
          </p>
          <p className="card-subtitle">{cert.disclaimer}</p>
        </div>

        <div className="report-panel">
          <h3>2. Skill Assessment Evidence</h3>
          <p className="card-subtitle">
            Completed projects: <strong>{skills.completed_projects ?? 0}</strong> · Reviews: <strong>{skills.review_count ?? 0}</strong>
            {skills.average_rating != null ? ` (${skills.average_rating}/5)` : ""} · Portfolio: <strong>{skills.portfolio_count ?? 0}</strong>
          </p>
          <p className="card-subtitle">{skills.disclaimer}</p>
        </div>

        <div className="report-panel">
          <h3>3. Identity Verification</h3>
          <div style={{ margin: "0.3rem 0" }}>
            <StatusBadge label={identity.status || "UNVERIFIED"} variant={statusVariant(identity.status)} className="status-badge--compact" />
          </div>
          <p className="card-subtitle">{identity.disclaimer}</p>
        </div>
      </div>

      {skills.skills?.length > 0 && (
        <div className="project-subblock">
          <strong>Skill Evidence Breakdown (NOT Official Certification)</strong>
          <ul className="brief-item-list" style={{ marginTop: "0.45rem" }}>
            {skills.skills.map((s) => (
              <li key={s.skill} className="brief-item-row">
                <div>
                  <strong>{s.skill}</strong>
                  <p className="card-subtitle">
                    {s.portfolio_references?.length ? `Portfolio: ${s.portfolio_references.join(", ")}` : "No linked portfolio item"}
                    {s.related_certificates?.length ? ` · Certs: ${s.related_certificates.map((c) => `${c.title} (${c.status})`).join(", ")}` : ""}
                  </p>
                </div>
                <StatusBadge label={s.evidence_level} variant={statusVariant(s.evidence_level)} className="status-badge--compact" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
