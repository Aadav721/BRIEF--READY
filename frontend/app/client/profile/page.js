"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import Toast from "@/components/common/Toast";
import StatusBadge from "@/components/common/StatusBadge";
import { useAuth } from "@/components/providers/AuthProvider";
import { getClientProfile, saveClientProfile } from "@/lib/api";

const EMPTY_FORM = {
  organization_name: "",
  contact_name: "",
  industry: "",
  company_size: "",
  website_url: "",
  location: "",
  bio: "",
};

export default function ClientProfilePage() {
  const { platformProfile, getAccessToken } = useAuth();
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);

  const role = platformProfile?.account_role ?? null;

  useEffect(() => {
    if (role !== "client") {
      setLoading(false);
      return;
    }
    let active = true;
    (async () => {
      const token = await getAccessToken();
      if (!token || !active) return;
      const res = await getClientProfile(token);
      if (!active) return;
      if (res.ok && res.data?.profile) {
        const p = res.data.profile;
        setForm({
          organization_name: p.organization_name || "",
          contact_name: p.contact_name || "",
          industry: p.industry || "",
          company_size: p.company_size || "",
          website_url: p.website_url || "",
          location: p.location || "",
          bio: p.bio || "",
        });
      } else if (!res.ok) {
        setError(res.error || "Unable to load client profile.");
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [role, getAccessToken]);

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
      const res = await saveClientProfile(
        {
          ...form,
          website_url: form.website_url.trim() || null,
        },
        token
      );
      if (!res.ok) {
        setError(res.error || "Failed to save client profile.");
        return;
      }
      setToast({ type: "success", message: "Client profile saved securely." });
      window.setTimeout(() => setToast(null), 2600);
    } finally {
      setSaving(false);
    }
  };

  return (
    <WorkspaceShell
      title="Client Profile"
      description="Add your organization or personal details used when sharing projects with freelancers."
      breadcrumbs={[
        { label: "Dashboard", href: "/dashboard" },
        { label: "Client Profile" },
      ]}
      actions={
        <Link href="/client/projects" className="btn btn--secondary btn--sm">
          Go to My Projects
        </Link>
      }
    >
      {role !== "client" ? (
        <section className="card">
          <h2 className="card-title">Client Account Required</h2>
          <p className="card-subtitle">
            {role === "freelancer"
              ? "Your account is registered as a freelancer. Use the Freelancer Profile page instead."
              : "Please select the Client role during onboarding to access this portal."}
          </p>
          <div className="platform-inline-actions" style={{ marginTop: "1rem" }}>
            <Link href={role === "freelancer" ? "/freelancer/profile" : "/onboarding"} className="btn btn--primary btn--sm">
              {role === "freelancer" ? "Open Freelancer Profile" : "Choose Role"}
            </Link>
          </div>
        </section>
      ) : (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Organization &amp; Contact Details</h2>
              <p className="card-subtitle">
                Private profile — only organization name is shared on freelancer shortlists.
              </p>
            </div>
            <StatusBadge
              label={`Identity: ${platformProfile?.identity_verification_status || "UNVERIFIED"}`}
              variant="neutral"
              className="status-badge--compact"
            />
          </div>

          {error && (
            <div className="notice-box notice-box--error" role="alert">
              <p>{error}</p>
            </div>
          )}

          {loading ? (
            <p className="card-subtitle">Loading profile…</p>
          ) : (
            <form onSubmit={handleSave} className="brief-form-grid">
              <div className="form-group">
                <label className="form-label" htmlFor="cp-org">Organization Name</label>
                <input
                  id="cp-org"
                  className="text-input"
                  value={form.organization_name}
                  maxLength={160}
                  onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
                  placeholder="Acme Labs (or leave blank for personal)"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="cp-contact">Contact Name</label>
                <input
                  id="cp-contact"
                  className="text-input"
                  value={form.contact_name}
                  maxLength={120}
                  onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                  placeholder="Your full name"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="cp-industry">Industry</label>
                <input
                  id="cp-industry"
                  className="text-input"
                  value={form.industry}
                  maxLength={100}
                  onChange={(e) => setForm({ ...form, industry: e.target.value })}
                  placeholder="Education, SaaS, Healthcare…"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="cp-size">Company Size</label>
                <select
                  id="cp-size"
                  className="select-input"
                  value={form.company_size}
                  onChange={(e) => setForm({ ...form, company_size: e.target.value })}
                >
                  <option value="">Personal / Unspecified</option>
                  <option value="solo">Solo founder</option>
                  <option value="2-10">2–10 people</option>
                  <option value="11-50">11–50 people</option>
                  <option value="51-200">51–200 people</option>
                  <option value="200+">200+ people</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="cp-website">Website URL</label>
                <input
                  id="cp-website"
                  type="url"
                  className="text-input"
                  value={form.website_url}
                  onChange={(e) => setForm({ ...form, website_url: e.target.value })}
                  placeholder="https://example.org"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="cp-loc">Location</label>
                <input
                  id="cp-loc"
                  className="text-input"
                  value={form.location}
                  maxLength={120}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="Bengaluru, India"
                />
              </div>

              <div className="form-group brief-span-full">
                <label className="form-label" htmlFor="cp-bio">About / Project Focus</label>
                <textarea
                  id="cp-bio"
                  className="text-area"
                  rows={4}
                  maxLength={2000}
                  value={form.bio}
                  onChange={(e) => setForm({ ...form, bio: e.target.value })}
                  placeholder="Briefly describe the types of projects you commission."
                />
              </div>

              <div className="brief-span-full platform-inline-actions">
                <button type="submit" className="btn btn--primary" disabled={saving}>
                  {saving ? "Saving…" : "Save Client Profile"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </WorkspaceShell>
  );
}
