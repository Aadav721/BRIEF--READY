"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import StatusBadge from "@/components/common/StatusBadge";
import OrbitalSculpture3D from "@/components/workspace/OrbitalSculpture3D";
import { useAuth } from "@/components/providers/AuthProvider";
import { discoverFreelancers } from "@/lib/api";
import { getDashboardPathForRole } from "@/lib/navigation";

export default function FreelancersDiscoveryPage() {
  const { platformProfile, getAccessToken } = useAuth();
  const accountRole = platformProfile?.account_role ?? null;
  const homeHref = getDashboardPathForRole(accountRole ?? "client");
  const homeLabel =
    accountRole === "freelancer"
      ? "Freelancer Dashboard"
      : accountRole === "admin"
        ? "Admin Console"
        : "Client Dashboard";
  const [freelancers, setFreelancers] = useState([]);
  const [compareIds, setCompareIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({
    q: "",
    skill: "",
    specialization: "",
    availability: "",
    verifiedCertsOnly: false,
  });

  const loadList = useCallback(async () => {
    setLoading(true);
    setError("");
    const token = await getAccessToken();
    if (!token) {
      setError("Sign in to browse published freelancer profiles.");
      setLoading(false);
      return;
    }
    const res = await discoverFreelancers(filters, token);
    if (res.ok && Array.isArray(res.data?.freelancers)) {
      setFreelancers(res.data.freelancers);
    } else {
      setError(res.error || "Unable to load freelancer directory.");
    }
    setLoading(false);
  }, [filters, getAccessToken]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const toggleCompare = (id) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  const compared = freelancers.filter((f) => compareIds.includes(f.user_id));

  return (
    <WorkspaceShell
      title="Discover Freelancers"
      description="Browse published freelancer profiles with genuine recorded skills, portfolios, and separate identity & certificate badges. No invented ratings or reviews."
      breadcrumbs={[
        { label: homeLabel, href: homeHref },
        { label: "Find Freelancers" },
      ]}
      actions={
        accountRole === "client" ? (
          <div className="ws-mode-tabs" role="tablist" aria-label="Hiring options">
            <span className="ws-mode-tab is-active" role="tab" aria-selected="true">
              Individual Freelancers
            </span>
            <Link href="/client/teams" className="ws-mode-tab" role="tab" aria-selected="false">
              Freelancer Teams
            </Link>
            <Link href="/client/recommendations" className="ws-mode-tab" role="tab" aria-selected="false">
              AI Matches &amp; Compare
            </Link>
          </div>
        ) : null
      }
    >
      <section className="wsc-hero wsc-hero--compact wsc-hero--prism" aria-label="Talent radar overview">
        <div>
          <span className="wsc-eyebrow">
            <span className="wsc-eyebrow__dot" aria-hidden="true" />
            Verified Talent Radar · Live Directory
          </span>
          <h2 className="wsc-hero__title">
            Discover <em>{freelancers.length}</em> published specialist{freelancers.length === 1 ? "" : "s"}
          </h2>
          <p className="wsc-hero__copy">
            Filter strictly by real skills, availability, and separately audited identity &amp;
            certificate status — compare up to 3 candidates side by side.
          </p>
        </div>
        <OrbitalSculpture3D variant="radar" size={196} label="Talent Radar" />
      </section>

      <section className="card">
        <div className="discovery-filter-grid">
          <input
            className="text-input"
            placeholder="Search name, headline, skills, certificates…"
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
            aria-label="Search freelancers"
          />
          <input
            className="text-input"
            placeholder="Filter by skill (e.g. FastAPI)"
            value={filters.skill}
            onChange={(e) => setFilters({ ...filters, skill: e.target.value })}
            aria-label="Filter by skill"
          />
          <input
            className="text-input"
            placeholder="Specialization"
            value={filters.specialization}
            onChange={(e) => setFilters({ ...filters, specialization: e.target.value })}
            aria-label="Filter by specialization"
          />
          <select
            className="select-input"
            value={filters.availability}
            onChange={(e) => setFilters({ ...filters, availability: e.target.value })}
            aria-label="Filter by availability"
          >
            <option value="">Any availability</option>
            <option value="AVAILABLE">Available</option>
            <option value="LIMITED">Limited</option>
            <option value="UNAVAILABLE">Unavailable</option>
          </select>
        </div>
        <div className="platform-inline-actions" style={{ marginTop: "0.75rem" }}>
          <label className="publish-toggle">
            <input
              type="checkbox"
              checked={filters.verifiedCertsOnly}
              onChange={(e) => setFilters({ ...filters, verifiedCertsOnly: e.target.checked })}
            />
            <span>Show only freelancers with Verified certificates</span>
          </label>
          <button type="button" className="btn btn--secondary btn--sm" onClick={loadList}>
            Apply Filters
          </button>
        </div>
      </section>

      {error && (
        <div className="notice-box notice-box--error" role="alert">
          <p>{error}</p>
        </div>
      )}

      {compared.length >= 2 && (
        <section className="card" aria-label="Profile comparison">
          <div className="card-header">
            <h2 className="card-title">Side-by-Side Comparison ({compared.length} / 3)</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCompareIds([])}>
              Clear Comparison
            </button>
          </div>
          <div className="compare-table-wrap">
            <table className="compare-table">
              <thead>
                <tr>
                  <th>Attribute</th>
                  {compared.map((f) => (
                    <th key={f.user_id}>{f.display_name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Specialization</td>
                  {compared.map((f) => <td key={f.user_id}>{f.specialization || "Unspecified"}</td>)}
                </tr>
                <tr>
                  <td>Experience</td>
                  {compared.map((f) => <td key={f.user_id}>{f.years_experience ?? 0} yrs</td>)}
                </tr>
                <tr>
                  <td>Availability</td>
                  {compared.map((f) => <td key={f.user_id}>{f.availability_status}</td>)}
                </tr>
                <tr>
                  <td>Identity Status</td>
                  {compared.map((f) => <td key={f.user_id}>{f.identity_verification_badge}</td>)}
                </tr>
                <tr>
                  <td>Verified Certificates</td>
                  {compared.map((f) => <td key={f.user_id}>{f.certificate_counts?.verified ?? 0} verified / {f.certificate_counts?.total ?? 0} listed</td>)}
                </tr>
                <tr>
                  <td>Skills</td>
                  {compared.map((f) => <td key={f.user_id}>{(f.skills || []).join(", ") || "None listed"}</td>)}
                </tr>
                <tr>
                  <td>Portfolio Items</td>
                  {compared.map((f) => <td key={f.user_id}>{(f.portfolio_items || []).length}</td>)}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {loading ? (
        <section className="card"><p className="card-subtitle">Loading published profiles…</p></section>
      ) : freelancers.length === 0 ? (
        <section className="card">
          <h2 className="card-title">No Published Freelancer Profiles Match</h2>
          <p className="card-subtitle">
            Only genuinely published freelancer accounts appear here — no fictional profiles, ratings, or reviews are generated.
          </p>
        </section>
      ) : (
        <section className="freelancer-grid" aria-label="Freelancer directory">
          {freelancers.map((f) => {
            const isSelected = compareIds.includes(f.user_id);
            return (
              <article key={f.user_id} className="card freelancer-card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">{f.display_name}</h2>
                    <p className="card-subtitle">{f.headline || f.specialization || "Freelancer"}</p>
                  </div>
                  <StatusBadge
                    label={f.availability_status}
                    variant={f.availability_status === "AVAILABLE" ? "connected" : f.availability_status === "LIMITED" ? "connecting" : "neutral"}
                    className="status-badge--compact"
                  />
                </div>

                <div className="badge-row">
                  <StatusBadge
                    label={`Identity: ${f.identity_verification_badge}`}
                    variant={f.identity_verification_badge === "VERIFIED" ? "connected" : "neutral"}
                    className="status-badge--compact"
                  />
                  <StatusBadge
                    label={`Verified Certs: ${f.certificate_counts?.verified ?? 0}`}
                    variant={(f.certificate_counts?.verified ?? 0) > 0 ? "connected" : "neutral"}
                    className="status-badge--compact"
                  />
                  {(f.certificate_counts?.pending ?? 0) > 0 && (
                    <StatusBadge
                      label={`Pending Certs: ${f.certificate_counts.pending}`}
                      variant="connecting"
                      className="status-badge--compact"
                    />
                  )}
                </div>

                {f.bio && <p className="project-row-card__desc">{f.bio.slice(0, 180)}{f.bio.length > 180 ? "…" : ""}</p>}

                <div className="badge-row">
                  {(f.skills || []).slice(0, 6).map((s) => (
                    <span key={s} className="skill-chip">{s}</span>
                  ))}
                </div>

                <p className="card-subtitle">
                  Experience: {f.years_experience ?? 0} yrs
                  {f.location ? ` · ${f.location}` : ""}
                  {f.hourly_rate_note ? ` · ${f.hourly_rate_note}` : ""}
                </p>

                <div className="platform-inline-actions">
                  <Link href={`/freelancers/${f.user_id}`} className="btn btn--primary btn--sm">
                    View Profile
                  </Link>
                  <button
                    type="button"
                    className={`btn btn--sm ${isSelected ? "btn--secondary" : "btn--ghost"}`}
                    onClick={() => toggleCompare(f.user_id)}
                    disabled={!isSelected && compareIds.length >= 3}
                  >
                    {isSelected ? "In Comparison" : "Compare"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </WorkspaceShell>
  );
}
