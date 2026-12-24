"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  getFreelancerPhotoUrl,
  getFreelancerProfile,
  listOwnCertificates,
  listSelections,
  saveFreelancerProfile,
  uploadFreelancerPhoto,
} from "@/lib/api";
import { PlusCircleIcon, TrashIcon, ShieldCheckIcon } from "@/components/common/Icons";

function uid(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function FreelancerProfilePage() {
  const { platformProfile, getAccessToken } = useAuth();
  const role = platformProfile?.account_role ?? null;
  const idStatus = platformProfile?.identity_verification_status ?? "UNVERIFIED";

  const [form, setForm] = useState({
    display_name: "",
    headline: "",
    specialization: "",
    bio: "",
    years_experience: 0,
    skillsText: "",
    hourly_rate_note: "",
    availability_status: "AVAILABLE",
    location: "",
    is_public: false,
    education: [],
    experience: [],
    portfolio_items: [],
  });
  const [certSummary, setCertSummary] = useState({ verified: 0, pending: 0, rejected: 0, unverified: 0 });
  const [invitations, setInvitations] = useState([]);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoUrl, setPhotoUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (role !== "freelancer") {
      setLoading(false);
      return;
    }
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!token || !active) return;
      const [profRes, certRes, selRes, photoRes] = await Promise.all([
        getFreelancerProfile(token),
        listOwnCertificates(token),
        listSelections(token),
        getFreelancerPhotoUrl(token),
      ]);
      if (!active) return;
      if (photoRes.ok && photoRes.data?.signed_url) {
        setPhotoUrl(photoRes.data.signed_url);
      }

      if (profRes.ok && profRes.data?.profile) {
        const p = profRes.data.profile;
        setForm({
          display_name: p.display_name || "",
          headline: p.headline || "",
          specialization: p.specialization || "",
          bio: p.bio || "",
          years_experience: p.years_experience ?? 0,
          skillsText: Array.isArray(p.skills) ? p.skills.join(", ") : "",
          hourly_rate_note: p.hourly_rate_note || "",
          availability_status: p.availability_status || "AVAILABLE",
          location: p.location || "",
          is_public: Boolean(p.is_public),
          education: Array.isArray(p.education) ? p.education : [],
          experience: Array.isArray(p.experience) ? p.experience : [],
          portfolio_items: Array.isArray(p.portfolio_items) ? p.portfolio_items : [],
        });
      } else if (platformProfile?.display_name) {
        setForm((prev) => ({ ...prev, display_name: platformProfile.display_name }));
      }

      if (certRes.ok && Array.isArray(certRes.data?.certificates)) {
        const counts = { verified: 0, pending: 0, rejected: 0, unverified: 0 };
        certRes.data.certificates.forEach((c) => {
          const st = String(c.verification_status || "PENDING").toLowerCase();
          if (st in counts) counts[st] += 1;
        });
        setCertSummary(counts);
      }

      if (selRes.ok && Array.isArray(selRes.data?.selections)) {
        setInvitations(selRes.data.selections);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [role, platformProfile, getAccessToken]);

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) {
        setError("Session expired. Please sign in again.");
        return;
      }
      const skills = form.skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30);

      const res = await saveFreelancerProfile(
        {
          display_name: form.display_name,
          headline: form.headline,
          specialization: form.specialization,
          bio: form.bio,
          years_experience: Number(form.years_experience) || 0,
          skills,
          hourly_rate_note: form.hourly_rate_note,
          availability_status: form.availability_status,
          location: form.location,
          is_public: form.is_public,
          education: form.education.filter((e) => e.institution.trim() && e.degree.trim()),
          experience: form.experience.filter((e) => e.role.trim() && e.company.trim()),
          portfolio_items: form.portfolio_items
            .filter((p) => p.title.trim())
            .map((p) => ({ ...p, url: p.url?.trim() || null })),
        },
        token
      );
      if (!res.ok) {
        setError(res.error || "Unable to save freelancer profile.");
        return;
      }
      if (photoFile) {
        const upRes = await uploadFreelancerPhoto(photoFile, token);
        if (!upRes.ok) {
          setError(upRes.error || "Profile saved, but photo upload failed.");
          return;
        }
        const urlRes = await getFreelancerPhotoUrl(token);
        if (urlRes.ok && urlRes.data?.signed_url) setPhotoUrl(urlRes.data.signed_url);
        setPhotoFile(null);
      }
      setToast({
        type: "success",
        message: form.is_public
          ? "Profile saved & published to Client Discovery."
          : "Profile saved as private draft.",
      });
      window.setTimeout(() => setToast(null), 2800);
    } finally {
      setSaving(false);
    }
  };

  return (
    <WorkspaceShell
      title="Freelancer Profile"
      description="Build your verified professional profile. Identity and certificate verifications are tracked separately."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Freelancer Profile" },
      ]}
      actions={
        <Link href="/freelancer/certificates" className="btn btn--primary btn--sm">
          Manage Certificates
        </Link>
      }
    >
      {role !== "freelancer" ? (
        <section className="card">
          <h2 className="card-title">Freelancer Account Required</h2>
          <p className="card-subtitle">
            {role === "client"
              ? "Your account is registered as a client."
              : "Please choose the Freelancer role on onboarding first."}
          </p>
          <div className="platform-inline-actions" style={{ marginTop: "1rem" }}>
            <Link href={role === "client" ? "/client/profile" : "/onboarding"} className="btn btn--primary btn--sm">
              {role === "client" ? "Open Client Profile" : "Choose Role"}
            </Link>
          </div>
        </section>
      ) : (
        <div className="analysis-stack">
          <section className="verification-pair-grid" aria-label="Verification status indicators">
            <div className="card verification-indicator-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Identity Verification</h2>
                  <p className="card-subtitle">
                    Verifying a certificate never automatically verifies your personal identity.
                  </p>
                </div>
                <ShieldCheckIcon size={20} />
              </div>
              <StatusBadge
                label={idStatus}
                variant={idStatus === "VERIFIED" ? "connected" : idStatus === "PENDING" ? "connecting" : "neutral"}
              />
            </div>

            <div className="card verification-indicator-card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Certificate Verification</h2>
                  <p className="card-subtitle">
                    Upload PDF/PNG/JPEG certificates to begin verification review.
                  </p>
                </div>
                <Link href="/freelancer/certificates" className="btn btn--secondary btn--sm">
                  Upload / View
                </Link>
              </div>
              <div className="badge-row">
                <StatusBadge label={`Verified: ${certSummary.verified}`} variant={certSummary.verified > 0 ? "connected" : "neutral"} className="status-badge--compact" />
                <StatusBadge label={`Pending: ${certSummary.pending}`} variant="connecting" className="status-badge--compact" />
                <StatusBadge label={`Unverified: ${certSummary.unverified}`} variant="neutral" className="status-badge--compact" />
                {certSummary.rejected > 0 && (
                  <StatusBadge label={`Rejected: ${certSummary.rejected}`} variant="unavailable" className="status-badge--compact" />
                )}
              </div>
            </div>
          </section>

          {loading ? (
            <section className="card"><p className="card-subtitle">Loading profile…</p></section>
          ) : (
            <form onSubmit={handleSave} className="analysis-stack">
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Core Profile Information</h2>
                    <p className="card-subtitle">Only real details you save here are visible when published.</p>
                  </div>
                  <label className="publish-toggle">
                    <input
                      type="checkbox"
                      checked={form.is_public}
                      onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
                    />
                    <span>{form.is_public ? "Published to Clients" : "Private Draft"}</span>
                  </label>
                </div>

                {error && (
                  <div className="notice-box notice-box--error" role="alert">
                    <p>{error}</p>
                  </div>
                )}

                <div className="brief-form-grid">
                  <div className="form-group brief-span-full">
                    <label className="form-label" htmlFor="fp-photo">Profile Photo (optional · PNG/JPEG/WEBP, max 2 MB)</label>
                    <div className="platform-inline-actions">
                      {photoUrl && <img src={photoUrl} alt="Freelancer profile photo" className="photo-preview-img" />}
                      <input
                        id="fp-photo"
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp"
                        className="text-input"
                        onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="fp-name">Display Name *</label>
                    <input
                      id="fp-name"
                      required
                      className="text-input"
                      value={form.display_name}
                      onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="fp-headline">Headline</label>
                    <input
                      id="fp-headline"
                      className="text-input"
                      placeholder="Full-Stack Next.js & FastAPI Developer"
                      value={form.headline}
                      onChange={(e) => setForm({ ...form, headline: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="fp-spec">Specialization</label>
                    <input
                      id="fp-spec"
                      className="text-input"
                      placeholder="Web Development, UI/UX, AI Engineering…"
                      value={form.specialization}
                      onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="fp-years">Years of Experience</label>
                    <input
                      id="fp-years"
                      type="number"
                      min={0}
                      max={60}
                      className="text-input"
                      value={form.years_experience}
                      onChange={(e) => setForm({ ...form, years_experience: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="fp-avail">Availability</label>
                    <select
                      id="fp-avail"
                      className="select-input"
                      value={form.availability_status}
                      onChange={(e) => setForm({ ...form, availability_status: e.target.value })}
                    >
                      <option value="AVAILABLE">Available</option>
                      <option value="LIMITED">Limited availability</option>
                      <option value="UNAVAILABLE">Unavailable</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="fp-rate">Rate Note (optional)</label>
                    <input
                      id="fp-rate"
                      className="text-input"
                      placeholder="e.g. $45/hr or Project-based"
                      value={form.hourly_rate_note}
                      onChange={(e) => setForm({ ...form, hourly_rate_note: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="fp-loc">Location</label>
                    <input
                      id="fp-loc"
                      className="text-input"
                      placeholder="Mumbai, India"
                      value={form.location}
                      onChange={(e) => setForm({ ...form, location: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="fp-skills">Skills (comma-separated)</label>
                    <input
                      id="fp-skills"
                      className="text-input"
                      placeholder="Next.js, Python, FastAPI, PostgreSQL"
                      value={form.skillsText}
                      onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
                    />
                  </div>
                  <div className="form-group brief-span-full">
                    <label className="form-label" htmlFor="fp-bio">Professional Bio</label>
                    <textarea
                      id="fp-bio"
                      className="text-area"
                      rows={4}
                      value={form.bio}
                      onChange={(e) => setForm({ ...form, bio: e.target.value })}
                      placeholder="Summarize your real background, focus areas, and delivery process."
                    />
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Education</h2>
                    <p className="card-subtitle">Academic degrees and formal qualifications.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() =>
                      setForm({
                        ...form,
                        education: [...form.education, { id: uid("edu"), institution: "", degree: "", field: "", year: "" }],
                      })
                    }
                  >
                    <PlusCircleIcon size={15} /> Add Education
                  </button>
                </div>
                {form.education.map((edu, idx) => (
                  <div key={edu.id} className="repeater-row">
                    <div className="brief-form-grid">
                      <input className="text-input" placeholder="Institution *" value={edu.institution} onChange={(e) => {
                        const next = [...form.education]; next[idx] = { ...edu, institution: e.target.value }; setForm({ ...form, education: next });
                      }} />
                      <input className="text-input" placeholder="Degree *" value={edu.degree} onChange={(e) => {
                        const next = [...form.education]; next[idx] = { ...edu, degree: e.target.value }; setForm({ ...form, education: next });
                      }} />
                      <input className="text-input" placeholder="Field of study" value={edu.field} onChange={(e) => {
                        const next = [...form.education]; next[idx] = { ...edu, field: e.target.value }; setForm({ ...form, education: next });
                      }} />
                      <input className="text-input" placeholder="Year (e.g. 2025)" value={edu.year} onChange={(e) => {
                        const next = [...form.education]; next[idx] = { ...edu, year: e.target.value }; setForm({ ...form, education: next });
                      }} />
                    </div>
                    <button type="button" className="icon-btn icon-btn--danger" aria-label="Remove education" onClick={() => setForm({ ...form, education: form.education.filter((x) => x.id !== edu.id) })}>
                      <TrashIcon size={15} />
                    </button>
                  </div>
                ))}
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Experience</h2>
                    <p className="card-subtitle">Relevant roles and real delivery history.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() =>
                      setForm({
                        ...form,
                        experience: [...form.experience, { id: uid("exp"), role: "", company: "", duration: "", summary: "" }],
                      })
                    }
                  >
                    <PlusCircleIcon size={15} /> Add Experience
                  </button>
                </div>
                {form.experience.map((exp, idx) => (
                  <div key={exp.id} className="repeater-row">
                    <div className="brief-form-grid">
                      <input className="text-input" placeholder="Role *" value={exp.role} onChange={(e) => {
                        const next = [...form.experience]; next[idx] = { ...exp, role: e.target.value }; setForm({ ...form, experience: next });
                      }} />
                      <input className="text-input" placeholder="Company *" value={exp.company} onChange={(e) => {
                        const next = [...form.experience]; next[idx] = { ...exp, company: e.target.value }; setForm({ ...form, experience: next });
                      }} />
                      <input className="text-input" placeholder="Duration (e.g. 2023–2025)" value={exp.duration} onChange={(e) => {
                        const next = [...form.experience]; next[idx] = { ...exp, duration: e.target.value }; setForm({ ...form, experience: next });
                      }} />
                      <input className="text-input" placeholder="Brief summary" value={exp.summary} onChange={(e) => {
                        const next = [...form.experience]; next[idx] = { ...exp, summary: e.target.value }; setForm({ ...form, experience: next });
                      }} />
                    </div>
                    <button type="button" className="icon-btn icon-btn--danger" aria-label="Remove experience" onClick={() => setForm({ ...form, experience: form.experience.filter((x) => x.id !== exp.id) })}>
                      <TrashIcon size={15} />
                    </button>
                  </div>
                ))}
              </section>

              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Portfolio &amp; Previous Projects</h2>
                    <p className="card-subtitle">Link live projects, repositories, or case studies.</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() =>
                      setForm({
                        ...form,
                        portfolio_items: [...form.portfolio_items, { id: uid("pf"), title: "", url: "", description: "" }],
                      })
                    }
                  >
                    <PlusCircleIcon size={15} /> Add Project
                  </button>
                </div>
                {form.portfolio_items.map((pf, idx) => (
                  <div key={pf.id} className="repeater-row">
                    <div className="brief-form-grid">
                      <input className="text-input" placeholder="Project Title *" value={pf.title} onChange={(e) => {
                        const next = [...form.portfolio_items]; next[idx] = { ...pf, title: e.target.value }; setForm({ ...form, portfolio_items: next });
                      }} />
                      <input className="text-input" type="url" placeholder="https://..." value={pf.url || ""} onChange={(e) => {
                        const next = [...form.portfolio_items]; next[idx] = { ...pf, url: e.target.value }; setForm({ ...form, portfolio_items: next });
                      }} />
                      <input className="text-input brief-span-full" placeholder="Short description of outcome" value={pf.description} onChange={(e) => {
                        const next = [...form.portfolio_items]; next[idx] = { ...pf, description: e.target.value }; setForm({ ...form, portfolio_items: next });
                      }} />
                    </div>
                    <button type="button" className="icon-btn icon-btn--danger" aria-label="Remove portfolio item" onClick={() => setForm({ ...form, portfolio_items: form.portfolio_items.filter((x) => x.id !== pf.id) })}>
                      <TrashIcon size={15} />
                    </button>
                  </div>
                ))}
              </section>

              <div className="platform-inline-actions">
                <button type="submit" className="btn btn--primary btn--lg" disabled={saving}>
                  {saving ? "Saving Profile…" : "Save Freelancer Profile"}
                </button>
              </div>
            </form>
          )}

          {invitations.length > 0 && (
            <section className="card">
              <h2 className="card-title">Client Project Shortlists &amp; Selections</h2>
              <ul className="brief-item-list" style={{ marginTop: "0.75rem" }}>
                {invitations.map((inv) => (
                  <li key={inv.id} className="brief-item-row">
                    <div>
                      <strong>{inv.shared_project_title}</strong>
                      <p className="card-subtitle">
                        {inv.shared_organization_name ? `${inv.shared_organization_name} · ` : ""}
                        Status: {inv.selection_status}
                        {inv.shared_deadline ? ` · Deadline: ${inv.shared_deadline}` : ""}
                      </p>
                    </div>
                    <StatusBadge
                      label={inv.selection_status}
                      variant={inv.selection_status === "SELECTED" ? "connected" : "accent"}
                      className="status-badge--compact"
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </WorkspaceShell>
  );
}
