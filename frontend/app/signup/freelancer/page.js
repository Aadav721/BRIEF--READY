"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import EditorialWordmark from "@/components/common/EditorialWordmark";
import StatusBadge from "@/components/common/StatusBadge";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import CosmicScene3D from "@/components/visual/CosmicScene3D";
import PasswordInput from "@/components/auth/PasswordInput";
import PasswordStrengthMeter from "@/components/auth/PasswordStrengthMeter";
import ConfirmationPendingPanel from "@/components/auth/ConfirmationPendingPanel";
import { createClient, isSupabaseClientConfigured } from "@/lib/supabase/client";
import { mapSignupError, MIN_PASSWORD_LENGTH, validateSignupFields } from "@/lib/authErrors";
import {
  getFreelancerOnboardingStatus,
  getFreelancerPhotoUrl,
  getFreelancerProfile,
  listOwnCertificates,
  saveFreelancerProfile,
  selectAccountRole,
  uploadCertificateWithProgress,
  uploadFreelancerPhoto,
} from "@/lib/api";
import { useAuth } from "@/components/providers/AuthProvider";

const MAX_CERT_BYTES = 5 * 1024 * 1024;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_CERT_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);
const ALLOWED_PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const STEPS = ["1. Account", "2. Profile", "3. Certificate", "4. Verification"];

function badgeVariant(status) {
  if (status === "VERIFIED") return "connected";
  if (status === "PENDING") return "connecting";
  if (status === "REJECTED") return "unavailable";
  return "neutral";
}

function FreelancerSignupInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedStep = Number.parseInt(searchParams.get("step") || "", 10);

  const { user, loading: authLoading, platformProfile, profileLoading, getAccessToken, refreshPlatformProfile } =
    useAuth();

  const [step, setStep] = useState(
    Number.isFinite(requestedStep) && requestedStep >= 1 && requestedStep <= 4 ? requestedStep : 1
  );
  const [hydratedProgress, setHydratedProgress] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [confirmedEmail, setConfirmedEmail] = useState("");
  const [duplicateEmail, setDuplicateEmail] = useState(false);
  const [activeToken, setActiveToken] = useState(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadPhase, setUploadPhase] = useState("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState(null);

  // Step 1
  const [account, setAccount] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  // Step 2
  const [photoFile, setPhotoFile] = useState(null);
  const [profile, setProfile] = useState({
    displayName: "",
    headline: "",
    skillsText: "",
    specialization: "",
    educationInstitution: "",
    educationDegree: "",
    educationField: "",
    educationYear: "",
    experienceRole: "",
    experienceCompany: "",
    experienceDuration: "",
    experienceSummary: "",
    portfolioTitle: "",
    portfolioUrl: "",
    portfolioDescription: "",
  });

  // Step 3
  const [certFile, setCertFile] = useState(null);
  const [cert, setCert] = useState({
    title: "",
    issuingOrganization: "",
    credentialId: "",
    issueDate: "",
    issuerUrl: "",
  });

  // Step 4
  const [verificationResult, setVerificationResult] = useState(null);
  const [savedCert, setSavedCert] = useState(null);
  const [adminPersisted, setAdminPersisted] = useState(false);

  const resolveToken = useCallback(async () => activeToken || (await getAccessToken()), [activeToken, getAccessToken]);

  // Hydrate saved progress when an authenticated freelancer opens or refreshes /signup/freelancer.
  useEffect(() => {
    if (authLoading || profileLoading || hydratedProgress) return;
    if (!user) {
      setHydratedProgress(true);
      return;
    }

    const actualRole = platformProfile?.account_role ?? null;
    if (actualRole !== "freelancer") {
      setHydratedProgress(true);
      return;
    }

    let cancelled = false;
    (async () => {
      const token = await resolveToken();
      if (!token || cancelled) {
        setHydratedProgress(true);
        return;
      }

      const [statusRes, profRes, certRes, photoRes] = await Promise.all([
        getFreelancerOnboardingStatus(token),
        getFreelancerProfile(token),
        listOwnCertificates(token),
        getFreelancerPhotoUrl(token),
      ]);
      if (cancelled) return;

      if (profRes.ok && profRes.data?.profile) {
        const p = profRes.data.profile;
        const edu = Array.isArray(p.education) && p.education[0] ? p.education[0] : {};
        const exp = Array.isArray(p.experience) && p.experience[0] ? p.experience[0] : {};
        const pf = Array.isArray(p.portfolio_items) && p.portfolio_items[0] ? p.portfolio_items[0] : {};
        setProfile({
          displayName: p.display_name || "",
          headline: p.headline || "",
          skillsText: Array.isArray(p.skills) ? p.skills.join(", ") : "",
          specialization: p.specialization || "",
          educationInstitution: edu.institution || "",
          educationDegree: edu.degree || "",
          educationField: edu.field || "",
          educationYear: edu.year || "",
          experienceRole: exp.role || "",
          experienceCompany: exp.company || "",
          experienceDuration: exp.duration || "",
          experienceSummary: exp.summary || "",
          portfolioTitle: pf.title || "",
          portfolioUrl: pf.url || "",
          portfolioDescription: pf.description || "",
        });
      } else {
        setProfile((prev) => ({
          ...prev,
          displayName: prev.displayName || platformProfile?.display_name || user?.user_metadata?.full_name || "",
        }));
      }

      if (photoRes.ok && photoRes.data?.signed_url) {
        setPhotoPreviewUrl(photoRes.data.signed_url);
      }

      if (certRes.ok) {
        setAdminPersisted(Boolean(certRes.data?.admin_verification_persistence_enabled));
        if (Array.isArray(certRes.data?.certificates) && certRes.data.certificates[0]) {
          setSavedCert(certRes.data.certificates[0]);
        }
      }

      if (Number.isFinite(requestedStep) && requestedStep >= 2 && requestedStep <= 4) {
        setStep(requestedStep);
      } else if (statusRes.ok && statusRes.data?.next_incomplete_step) {
        setStep(statusRes.data.next_incomplete_step);
      } else {
        setStep(2);
      }
      setHydratedProgress(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, profileLoading, hydratedProgress, user, platformProfile, requestedStep, resolveToken]);

  const handleAssignFreelancerNow = async () => {
    setError("");
    setBusy(true);
    try {
      const token = await resolveToken();
      if (!token) {
        setError("Session expired. Please sign in again.");
        return;
      }
      const res = await selectAccountRole("freelancer", token);
      if (!res.ok) {
        setError(res.error || "Unable to assign freelancer role.");
        return;
      }
      await refreshPlatformProfile();
      setHydratedProgress(false);
      setStep(2);
    } finally {
      setBusy(false);
    }
  };

  const handleStep1 = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");
    setDuplicateEmail(false);

    const validation = validateSignupFields({
      fullName: account.fullName,
      email: account.email,
      password: account.password,
      confirmPassword: account.confirmPassword,
      minPasswordLength: MIN_PASSWORD_LENGTH,
    });
    if (!validation.ok) {
      setError(validation.message);
      return;
    }
    if (!isSupabaseClientConfigured()) {
      setError("Authentication is temporarily unavailable. Please try again later.");
      return;
    }
    const supabase = createClient();
    if (!supabase) {
      setError("Authentication is temporarily unavailable. Please try again later.");
      return;
    }

    setBusy(true);
    try {
      const nextAfterConfirm = "/onboarding?intent=freelancer";
      const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextAfterConfirm)}`;
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: validation.email,
        password: account.password,
        options: {
          emailRedirectTo,
          data: { full_name: validation.fullName.slice(0, 120) },
        },
      });

      if (signUpError) {
        const mapped = mapSignupError(signUpError, "freelancer");
        setDuplicateEmail(mapped.isDuplicate);
        setError(mapped.message);
        return;
      }

      // Supabase returns identities: [] when email confirmation is ON and the email already exists.
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setDuplicateEmail(true);
        setError("An account with this email already exists. Please use Freelancer Sign In or Forgot Password.");
        return;
      }

      if (data?.session?.access_token) {
        setActiveToken(data.session.access_token);
        const roleRes = await selectAccountRole("freelancer", data.session.access_token);
        if (!roleRes.ok && roleRes.status !== 409) {
          setError(roleRes.error || "Account created, but role setup failed. Please complete onboarding.");
          return;
        }
        await refreshPlatformProfile();
        setProfile((prev) => ({ ...prev, displayName: validation.fullName }));
        setNotice("Account created and freelancer role assigned. Complete your profile below.");
        setStep(2);
        return;
      }

      setConfirmedEmail(validation.email);
      setConfirmationSent(true);
    } catch (err) {
      const mapped = mapSignupError(err, "freelancer");
      setDuplicateEmail(mapped.isDuplicate);
      setError(mapped.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStep2 = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");

    const displayName = (profile.displayName || account.fullName || platformProfile?.display_name || "").trim();
    const skills = profile.skillsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 30);

    if (displayName.length < 2) {
      setError("Please enter your display name (at least 2 characters).");
      return;
    }
    if (profile.headline.trim().length < 2) {
      setError("Please enter a professional headline (e.g. Full-Stack Developer).");
      return;
    }
    if (profile.specialization.trim().length < 2) {
      setError("Please enter your specialization.");
      return;
    }
    if (skills.length === 0) {
      setError("Please add at least one skill (comma-separated).");
      return;
    }
    if (photoFile) {
      if (!ALLOWED_PHOTO_TYPES.has(photoFile.type)) {
        setError("Profile photo must be a PNG, JPEG, or WEBP image.");
        return;
      }
      if (photoFile.size > MAX_PHOTO_BYTES) {
        setError("Profile photo must be 2 MB or smaller.");
        return;
      }
    }

    setBusy(true);
    try {
      const token = await resolveToken();
      if (!token) {
        setError("Session expired. Please sign in again.");
        return;
      }
      const education =
        profile.educationInstitution.trim() && profile.educationDegree.trim()
          ? [{
              id: `edu-${Date.now()}`,
              institution: profile.educationInstitution.trim(),
              degree: profile.educationDegree.trim(),
              field: profile.educationField.trim(),
              year: profile.educationYear.trim(),
            }]
          : [];
      const experience =
        profile.experienceRole.trim() && profile.experienceCompany.trim()
          ? [{
              id: `exp-${Date.now()}`,
              role: profile.experienceRole.trim(),
              company: profile.experienceCompany.trim(),
              duration: profile.experienceDuration.trim(),
              summary: profile.experienceSummary.trim(),
            }]
          : [];
      const portfolio_items = profile.portfolioTitle.trim()
        ? [{
            id: `pf-${Date.now()}`,
            title: profile.portfolioTitle.trim(),
            url: profile.portfolioUrl.trim() || null,
            description: profile.portfolioDescription.trim(),
          }]
        : [];

      const res = await saveFreelancerProfile(
        {
          display_name: displayName,
          headline: profile.headline.trim(),
          specialization: profile.specialization.trim(),
          skills,
          education,
          experience,
          portfolio_items,
          is_public: false,
        },
        token
      );
      if (!res.ok) {
        setError(res.error || "Unable to save freelancer profile.");
        return;
      }

      if (photoFile) {
        const pRes = await uploadFreelancerPhoto(photoFile, token);
        if (!pRes.ok) {
          setError(pRes.error || "Profile saved, but profile photo upload failed.");
          return;
        }
        const urlRes = await getFreelancerPhotoUrl(token);
        if (urlRes.ok && urlRes.data?.signed_url) {
          setPhotoPreviewUrl(urlRes.data.signed_url);
        }
        setPhotoFile(null);
      }

      setNotice("Profile saved securely to Supabase PostgreSQL.");
      setStep(3);
    } finally {
      setBusy(false);
    }
  };

  const handleStep3 = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");

    if (cert.title.trim().length < 2) {
      setError("Please enter the certificate title.");
      return;
    }
    if (cert.issuingOrganization.trim().length < 2) {
      setError("Please enter the issuing organization.");
      return;
    }
    if (!certFile) {
      setError("Please select a PDF, PNG, or JPEG certificate file (max 5 MB).");
      return;
    }
    if (certFile.size === 0) {
      setError("The selected certificate file is empty (0 bytes). Please re-download or export a valid PDF, PNG, or JPEG file.");
      return;
    }
    if (!ALLOWED_CERT_TYPES.has(certFile.type)) {
      setError("Only PDF, PNG, and JPEG certificate files are allowed.");
      return;
    }
    if (certFile.size > MAX_CERT_BYTES) {
      setError("Certificate file exceeds the 5 MB limit.");
      return;
    }

    setBusy(true);
    setUploadPct(0);
    setUploadPhase("uploading");
    try {
      const token = await resolveToken();
      if (!token) {
        setError("Session expired. Please sign in again.");
        return;
      }
      const fd = new FormData();
      fd.append("file", certFile);
      fd.append("title", cert.title.trim());
      fd.append("issuing_organization", cert.issuingOrganization.trim());
      if (cert.credentialId.trim()) fd.append("credential_id", cert.credentialId.trim());
      if (cert.issueDate) fd.append("issue_date", cert.issueDate);
      if (cert.issuerUrl.trim()) fd.append("issuer_verification_url", cert.issuerUrl.trim());
      fd.append("is_visible_on_profile", "true");

      const res = await uploadCertificateWithProgress(fd, token, (pct, phase) => {
        setUploadPct(pct);
        setUploadPhase(phase);
      });
      if (!res.ok) {
        setError(res.error || "Certificate upload or verification failed.");
        return;
      }

      setVerificationResult(res.data);
      setAdminPersisted(Boolean(res.data?.verification_record_persisted));
      if (res.data?.certificate) {
        setSavedCert(res.data.certificate);
        setNotice("Certificate uploaded to private storage and analyzed.");
      } else {
        setNotice("Certificate analyzed and rejected by file integrity check — see reasons in Step 4.");
      }
      setCertFile(null);
      setStep(4);
    } finally {
      setBusy(false);
      setUploadPhase("");
    }
  };

  const clientRoleMismatch = Boolean(user && platformProfile?.account_role === "client");
  const unsetRoleSignedIn = Boolean(user && !profileLoading && !platformProfile?.account_role);
  const currentStatus =
    verificationResult?.analysis_report?.status_decision ||
    savedCert?.verification_status ||
    "NOT_STARTED";
  const currentSummary =
    verificationResult?.analysis_report?.summary ||
    savedCert?.verification_summary ||
    "No certificate submitted yet.";

  return (
    <main className="auth-page">
      <CosmicScene3D variant="auth" />
      <div className="stepper-shell">
        <div className="auth-brand" style={{ marginBottom: "1rem" }}>
          <EditorialWordmark href="/" />
        </div>

        <section className="card auth-card">
          <div className="auth-card__header">
            <h1 className="auth-card__title">Freelancer Registration</h1>
            <p className="auth-card__subtitle">
              Create your account, save your professional profile, upload certificates privately, and track real verification status.
            </p>
          </div>

          <div className="stepper-bar" aria-label="Registration steps">
            {STEPS.map((label, idx) => {
              const idxStep = idx + 1;
              const isCompleted =
                (idxStep === 1 && Boolean(user && platformProfile?.account_role === "freelancer")) ||
                (idxStep === 2 && Boolean(profile.headline && profile.specialization && profile.skillsText)) ||
                (idxStep === 3 && Boolean(savedCert));
              const clickable =
                user && platformProfile?.account_role === "freelancer" && idxStep >= 2;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && setStep(idxStep)}
                  className={`stepper-step ${step === idxStep ? "is-active" : isCompleted || step > idxStep ? "is-done" : ""}`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {error && (
            <div className="auth-alert auth-alert--error" role="alert" style={{ marginBottom: "1rem" }}>
              {error}
              {duplicateEmail && (
                <div style={{ marginTop: "0.5rem" }}>
                  <Link href="/login/freelancer" className="auth-link">Freelancer Sign In</Link>
                  {" · "}
                  <Link href="/forgot-password" className="auth-link">Forgot Password</Link>
                </div>
              )}
            </div>
          )}

          {notice && (
            <div className="auth-alert auth-alert--success" role="status" style={{ marginBottom: "1rem" }}>
              {notice}
            </div>
          )}

          {clientRoleMismatch ? (
            <div className="auth-alert auth-alert--error" role="alert">
              You are currently signed in with a <strong>Client</strong> account. Sign out first to register a separate Freelancer account.
              <div style={{ marginTop: "0.75rem" }}>
                <Link href="/client/dashboard" className="btn btn--primary btn--sm">Go to Client Dashboard</Link>
              </div>
            </div>
          ) : unsetRoleSignedIn ? (
            <div className="auth-alert auth-alert--success" role="status">
              Your email is confirmed! Click below to lock in the <strong>Freelancer</strong> role and continue directly to Step 2 (Profile).
              <div style={{ marginTop: "0.75rem" }}>
                <button type="button" className="btn btn--primary btn--sm" onClick={handleAssignFreelancerNow} disabled={busy}>
                  {busy ? "Assigning Role…" : "Confirm Freelancer Role & Continue"}
                </button>
              </div>
            </div>
          ) : (
            <>
              {step === 1 && (
                confirmationSent ? (
                  <ConfirmationPendingPanel
                    email={confirmedEmail}
                    role="freelancer"
                    onChangeEmail={() => {
                      setConfirmationSent(false);
                      setError("");
                    }}
                  />
                ) : (
                  <>
                    <GoogleSignInButton next="/onboarding?intent=freelancer" label="Continue with Google" onError={setError} />
                    <div className="auth-divider" aria-hidden="true"><span>or register with email</span></div>
                    <form className="auth-form" onSubmit={handleStep1} noValidate>
                      <div className="form-group">
                        <label htmlFor="fs-name" className="form-label">Full name *</label>
                        <input id="fs-name" className="text-input" value={account.fullName} onChange={(e) => setAccount({ ...account, fullName: e.target.value })} placeholder="Your full name" disabled={busy} required />
                      </div>
                      <div className="form-group">
                        <label htmlFor="fs-email" className="form-label">Email address *</label>
                        <input id="fs-email" type="email" className="text-input" value={account.email} onChange={(e) => setAccount({ ...account, email: e.target.value })} placeholder="you@example.com" disabled={busy} required />
                      </div>
                      <div className="brief-form-grid">
                        <div className="form-group">
                          <label htmlFor="fs-pass" className="form-label">Password *</label>
                          <PasswordInput id="fs-pass" autoComplete="new-password" className="text-input" value={account.password} onChange={(e) => setAccount({ ...account, password: e.target.value })} placeholder="At least 8 characters" disabled={busy} aria-describedby="fs-password-strength" required />
                          <PasswordStrengthMeter id="fs-password-strength" password={account.password} />
                        </div>
                        <div className="form-group">
                          <label htmlFor="fs-conf" className="form-label">Confirm password *</label>
                          <PasswordInput id="fs-conf" autoComplete="new-password" className="text-input" value={account.confirmPassword} onChange={(e) => setAccount({ ...account, confirmPassword: e.target.value })} placeholder="Re-enter password" disabled={busy} required />
                        </div>
                      </div>
                      <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
                        {busy && <span className="auth-spinner" aria-hidden="true" />}
                        <span>{busy ? "Creating account…" : "Create Freelancer Account & Continue"}</span>
                      </button>
                    </form>
                  </>
                )
              )}

              {step === 2 && (
                <form className="auth-form" onSubmit={handleStep2} noValidate>
                  <div className="brief-form-grid">
                    <div className="form-group brief-span-full">
                      <label htmlFor="fs-display-name" className="form-label">Display name *</label>
                      <input id="fs-display-name" className="text-input" value={profile.displayName} onChange={(e) => setProfile({ ...profile, displayName: e.target.value })} placeholder="Name shown on your profile" required />
                    </div>
                    <div className="form-group brief-span-full">
                      <label htmlFor="fs-photo" className="form-label">Profile photo (optional · PNG/JPEG/WEBP, max 2 MB)</label>
                      <div className="platform-inline-actions">
                        {photoPreviewUrl && <img src={photoPreviewUrl} alt="Uploaded profile photo" className="photo-preview-img" />}
                        <input id="fs-photo" type="file" accept=".png,.jpg,.jpeg,.webp" className="text-input" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} />
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-headline" className="form-label">Professional headline *</label>
                      <input id="fs-headline" className="text-input" value={profile.headline} onChange={(e) => setProfile({ ...profile, headline: e.target.value })} placeholder="Full-Stack Developer" required />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-spec" className="form-label">Specialization *</label>
                      <input id="fs-spec" className="text-input" value={profile.specialization} onChange={(e) => setProfile({ ...profile, specialization: e.target.value })} placeholder="Next.js & FastAPI" required />
                    </div>
                    <div className="form-group brief-span-full">
                      <label htmlFor="fs-skills" className="form-label">Skills * (comma-separated)</label>
                      <input id="fs-skills" className="text-input" value={profile.skillsText} onChange={(e) => setProfile({ ...profile, skillsText: e.target.value })} placeholder="React, Python, PostgreSQL" required />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-edu-inst" className="form-label">Education institution</label>
                      <input id="fs-edu-inst" className="text-input" value={profile.educationInstitution} onChange={(e) => setProfile({ ...profile, educationInstitution: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-edu-deg" className="form-label">Degree</label>
                      <input id="fs-edu-deg" className="text-input" value={profile.educationDegree} onChange={(e) => setProfile({ ...profile, educationDegree: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-exp-role" className="form-label">Experience role</label>
                      <input id="fs-exp-role" className="text-input" value={profile.experienceRole} onChange={(e) => setProfile({ ...profile, experienceRole: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-exp-comp" className="form-label">Company / team</label>
                      <input id="fs-exp-comp" className="text-input" value={profile.experienceCompany} onChange={(e) => setProfile({ ...profile, experienceCompany: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-pf-title" className="form-label">Portfolio project title</label>
                      <input id="fs-pf-title" className="text-input" value={profile.portfolioTitle} onChange={(e) => setProfile({ ...profile, portfolioTitle: e.target.value })} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-pf-url" className="form-label">Portfolio link (https://)</label>
                      <input id="fs-pf-url" type="url" className="text-input" value={profile.portfolioUrl} onChange={(e) => setProfile({ ...profile, portfolioUrl: e.target.value })} placeholder="https://..." />
                    </div>
                  </div>
                  <div className="platform-inline-actions">
                    <button type="submit" className="btn btn--primary" disabled={busy}>
                      {busy ? "Saving profile…" : "Save Profile & Continue"}
                    </button>
                    <Link href="/freelancer/dashboard" className="btn btn--ghost">
                      Save Later (Dashboard)
                    </Link>
                  </div>
                </form>
              )}

              {step === 3 && (
                <form className="auth-form" onSubmit={handleStep3} noValidate>
                  <div className="brief-form-grid">
                    <div className="form-group">
                      <label htmlFor="fs-cert-title" className="form-label">Certificate title *</label>
                      <input id="fs-cert-title" required className="text-input" value={cert.title} onChange={(e) => setCert({ ...cert, title: e.target.value })} disabled={busy} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-cert-issuer" className="form-label">Issuing organization *</label>
                      <input id="fs-cert-issuer" required className="text-input" value={cert.issuingOrganization} onChange={(e) => setCert({ ...cert, issuingOrganization: e.target.value })} disabled={busy} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-cert-id" className="form-label">Certificate ID (optional)</label>
                      <input id="fs-cert-id" className="text-input" value={cert.credentialId} onChange={(e) => setCert({ ...cert, credentialId: e.target.value })} disabled={busy} />
                    </div>
                    <div className="form-group">
                      <label htmlFor="fs-cert-date" className="form-label">Issue date (optional)</label>
                      <input id="fs-cert-date" type="date" className="text-input" value={cert.issueDate} onChange={(e) => setCert({ ...cert, issueDate: e.target.value })} disabled={busy} />
                    </div>
                    <div className="form-group brief-span-full">
                      <label htmlFor="fs-cert-url" className="form-label">Official verification URL (https://, optional)</label>
                      <input id="fs-cert-url" type="url" className="text-input" value={cert.issuerUrl} onChange={(e) => setCert({ ...cert, issuerUrl: e.target.value })} disabled={busy} />
                    </div>
                    <div className="form-group brief-span-full">
                      <label htmlFor="fs-cert-file" className="form-label">Certificate file (PDF, PNG, JPEG — max 5 MB) *</label>
                      <input
                        id="fs-cert-file"
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        className="text-input"
                        onChange={(e) => {
                          const picked = e.target.files?.[0] || null;
                          if (picked && picked.size === 0) {
                            setCertFile(null);
                            setError("The selected certificate file is empty (0 bytes). Please re-download or export a valid PDF, PNG, or JPEG file.");
                            e.target.value = "";
                            return;
                          }
                          setError("");
                          setCertFile(picked);
                        }}
                        disabled={busy}
                      />
                      {certFile && (
                        <p className="card-subtitle" style={{ marginTop: "0.35rem" }}>
                          Selected: {certFile.name} ({certFile.size >= 1024 * 1024 ? `${(certFile.size / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(certFile.size / 1024))} KB`})
                        </p>
                      )}
                    </div>
                  </div>

                  {busy && (
                    <div className="upload-progress-wrap" role="status">
                      <div className="progress-bar-track">
                        <div className="progress-bar-fill" style={{ width: `${uploadPct}%` }} />
                      </div>
                      <p className="card-subtitle">
                        {uploadPhase === "analyzing"
                          ? "Upload complete — running integrity & text checks…"
                          : `Uploading securely to private storage… ${uploadPct}%`}
                      </p>
                    </div>
                  )}

                  <div className="platform-inline-actions">
                    <button type="submit" className="btn btn--primary" disabled={busy}>
                      {busy ? "Uploading & Verifying…" : "Upload & Analyze Certificate"}
                    </button>
                    <button type="button" className="btn btn--ghost" onClick={() => setStep(2)} disabled={busy}>
                      ← Back to Profile
                    </button>
                    <Link href="/freelancer/dashboard" className="btn btn--ghost">
                      Skip to Dashboard
                    </Link>
                  </div>
                </form>
              )}

              {step === 4 && (
                <div className="analysis-stack">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">
                        {verificationResult?.certificate?.title || savedCert?.title || "Certificate Verification Status"}
                      </h2>
                      <p className="card-subtitle">{currentSummary}</p>
                    </div>
                    <StatusBadge label={currentStatus} variant={badgeVariant(currentStatus)} />
                  </div>

                  {savedCert?.created_at && (
                    <p className="card-subtitle">
                      Submitted: {new Date(savedCert.created_at).toLocaleString()} · Submission #{savedCert.submission_number ?? 1}
                    </p>
                  )}

                  {verificationResult?.analysis_report?.rejection_reason && (
                    <div className="auth-alert auth-alert--error">
                      <strong>Rejection reason:</strong> {verificationResult.analysis_report.rejection_reason}
                    </div>
                  )}

                  <div className="notice-box notice-box--info">
                    <p>
                      Only verified certificates display a <strong>Verified</strong> badge. OCR text extraction is not proof of authenticity, and AI detection alone never rejects a certificate.
                      {!adminPersisted && (
                        <> Detailed server-side analysis records are awaiting backend verification configuration; your certificate and initial submission audit log are saved immediately in PostgreSQL.</>
                      )}
                    </p>
                  </div>

                  <div className="platform-inline-actions">
                    <button type="button" className="btn btn--primary" onClick={() => router.push("/freelancer/dashboard")}>
                      Go to Freelancer Dashboard
                    </button>
                    <Link href="/freelancer/certificates" className="btn btn--secondary">
                      Open Full Verification Center
                    </Link>
                    <button type="button" className="btn btn--ghost" onClick={() => setStep(3)}>
                      Upload Another Certificate
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="auth-card__footer">
            <div className="auth-footer-stack">
              {!user ? (
                <p style={{ margin: 0 }}>
                  Already have a freelancer account?{" "}
                  <Link href="/login/freelancer" className="auth-link" style={{ whiteSpace: "nowrap" }}>Sign in</Link>
                </p>
              ) : (
                <p style={{ margin: 0 }}>
                  Signed in ·{" "}
                  <Link href="/freelancer/dashboard" className="auth-link">Freelancer Dashboard</Link>
                </p>
              )}
              <p style={{ margin: "0.45rem 0 0" }}>
                <Link href="/login" className="auth-link auth-link--sm">← Back to role selection</Link>
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function FreelancerSignupPage() {
  return (
    <Suspense fallback={null}>
      <FreelancerSignupInner />
    </Suspense>
  );
}
