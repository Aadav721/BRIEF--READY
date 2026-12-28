"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import EditorialWordmark from "@/components/common/EditorialWordmark";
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
  saveFreelancerProfile,
  selectAccountRole,
  uploadFreelancerPhoto,
} from "@/lib/api";
import { useAuth } from "@/components/providers/AuthProvider";

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const STEPS = ["1. Account", "2. Profile"];

function FreelancerSignupInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedStep = Number.parseInt(searchParams.get("step") || "", 10);

  const { user, loading: authLoading, platformProfile, profileLoading, getAccessToken, refreshPlatformProfile } =
    useAuth();

  const [step, setStep] = useState(
    Number.isFinite(requestedStep) && requestedStep >= 1 && requestedStep <= 2 ? requestedStep : 1
  );
  const [hydratedProgress, setHydratedProgress] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [confirmedEmail, setConfirmedEmail] = useState("");
  const [duplicateEmail, setDuplicateEmail] = useState(false);
  const [activeToken, setActiveToken] = useState(null);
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

      const [statusRes, profRes, photoRes] = await Promise.all([
        getFreelancerOnboardingStatus(token),
        getFreelancerProfile(token),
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

      if (Number.isFinite(requestedStep) && requestedStep >= 2) {
        setStep(2);
      } else if (statusRes.ok && statusRes.data?.steps?.profile?.status === "COMPLETED") {
        setStep(2);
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

      setNotice("Profile saved securely. Redirecting to your dashboard…");
      router.push("/freelancer/dashboard");
    } finally {
      setBusy(false);
    }
  };

  const clientRoleMismatch = Boolean(user && platformProfile?.account_role === "client");
  const unsetRoleSignedIn = Boolean(user && !profileLoading && !platformProfile?.account_role);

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
              Create your account and set up your professional freelancer profile.
            </p>
          </div>

          <div className="stepper-bar" aria-label="Registration steps">
            {STEPS.map((label, idx) => {
              const idxStep = idx + 1;
              const isCompleted =
                (idxStep === 1 && Boolean(user && platformProfile?.account_role === "freelancer")) ||
                (idxStep === 2 && Boolean(profile.headline && profile.specialization && profile.skillsText));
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
                      {busy ? "Saving profile…" : "Save Profile & Finish"}
                    </button>
                    <Link href="/freelancer/dashboard" className="btn btn--ghost">
                      Save Later (Dashboard)
                    </Link>
                  </div>
                </form>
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
