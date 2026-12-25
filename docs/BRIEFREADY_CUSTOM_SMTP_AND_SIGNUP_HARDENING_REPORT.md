# BriefReady — Custom SMTP Readiness & Signup Hardening Report

**Date:** 2026-12-25 (IST / UTC+05:30)
**Production Frontend:** `https://briefready-lime.vercel.app`
**Production Backend:** `https://briefready-api-bi2w.onrender.com` *(no backend changes required in this round)*
**Supabase Project:** `BriefReady` (`mtrryzpwamgavhxagxur`, `ap-south-1`, PostgreSQL 17)
**GitHub Repository:** `https://github.com/Aadav721/BRIEF--READY` (`main`)

> **Honesty Guarantee:** Custom SMTP is **NOT yet configured** on Supabase `mtrryzpwamgavhxagxur` because provider credentials require direct owner setup in the Supabase Dashboard (and `supabase_mcp` returned `MCP error -32600` permission denied). Email confirmation remains **enabled** (`mailer_autoconfirm: false`), anonymous access remains **disabled** (`anonymous_users: false`), and no real email delivery test has been claimed as passed.

---

## 1. Problems Identified (Phase 1 Audit)

1. **Supabase default built-in SMTP restriction (primary root cause of friend signup failures):**
   - Live `GET /auth/v1/settings` confirmed `disable_signup: false`, `email_enabled: true`, `mailer_autoconfirm: false`, `anonymous_users: false`, `google_enabled: false`.
   - Supabase's default built-in mailer refuses delivery to email addresses outside the Supabase organization/project team and caps outbound mail at ~2 emails/hour.
2. **Generic error swallowing in Client signup (`frontend/app/signup/client/page.js`):**
   - Every non-duplicate error collapsed to `"Unable to create your account right now. Please verify your email and password."` — hiding SMTP restrictions, rate limits, SMTP delivery failures, weak passwords, invalid emails, network errors, and service outages.
   - Lacked client-side email format check and Sign In / Forgot Password links on duplicate emails.
3. **Incomplete error mapping in Freelancer signup (`frontend/app/signup/freelancer/page.js`):**
   - Handled duplicate emails and rate limits, but collapsed SMTP restrictions, SMTP delivery failures, weak passwords, invalid emails, network errors, and service outages into a single message.
4. **Incomplete confirmation-pending experience:**
   - Neither signup page displayed the registered email address, explained confirmation is required before signing in, offered a **Resend confirmation email** control with cooldown, or handled resend rate limits and SMTP delivery failures.

---

## 2. Files Added & Modified

- **Added:** `frontend/lib/authErrors.js` — pure, zero-leakage validation & error classification helpers (`isValidEmailFormat`, `validateSignupFields`, `mapSignupError`, `mapResendError`).
- **Added:** `frontend/components/auth/ConfirmationPendingPanel.js` — shared confirmation-pending screen with registered email display, confirm-before-sign-in note, `supabase.auth.resend({ type: "signup", ... })`, 60-second cooldown, honest resend success/error feedback, return-to-login button, and "Use a different email address" action.
- **Modified:** `frontend/app/signup/client/page.js` — upgraded validation, error classification, duplicate-email Sign In / Forgot Password links, safe `selectAccountRole` failure handling, and `<ConfirmationPendingPanel />`.
- **Modified:** `frontend/app/signup/freelancer/page.js` — applied identical error mapping and `<ConfirmationPendingPanel />` while preserving all 4 onboarding steps, profile save, photo/certificate upload, saved progress resume, and role-locking flows.
- **Added:** `frontend/tests/signup-and-smtp.test.mjs` — automated unit & contract tests covering validation, all error categories, resend mapping, raw-error non-leakage, confirmation-pending UX, and role isolation.
- **Added:** `docs/BRIEFREADY_CUSTOM_SMTP_AND_SIGNUP_HARDENING_REPORT.md` — this report.

---

## 3. Client Signup Improvements (Phase 2)
- Consistent input validation (`fullName >= 2`, valid email regex, `password >= 8`, matching confirmation).
- Distinct, safe, user-friendly error messages for:
  - Existing registered email (with direct links to **Client Sign In** & **Forgot Password**)
  - Supabase default email service restriction (`email_address_not_authorized`)
  - Email rate limit exceeded (`over_email_send_rate_limit`, HTTP `429`)
  - SMTP configuration / delivery failure
  - Invalid email address
  - Weak / breached password
  - Network connection failure (`TypeError` / `Failed to fetch`)
  - Temporary authentication service outage (HTTP `>= 500`)
  - Unknown error fallback
- Zero raw database errors, stack traces, tokens, or secrets are ever surfaced.

---

## 4. Freelancer Signup Improvements (Phase 3)
- Reuses identical `validateSignupFields` + `mapSignupError(..., "freelancer")` + `<ConfirmationPendingPanel role="freelancer" />`.
- Preserves all 4 registration steps (`Account → Profile → Certificate → Verification`), `getFreelancerOnboardingStatus` resume hydration, profile & photo save, private certificate upload (`uploadCertificateWithProgress`), `handleAssignFreelancerNow` role locking after confirmation, and existing duplicate-email links.

---

## 5. Email Confirmation Experience (Phase 4)
- Displays **"Check your email to confirm your account."** along with the exact registered email address (rendered as plain React text, never HTML).
- Explains confirmation is required before signing in (Client → Client Dashboard; Freelancer → Step 2 Profile).
- Includes **Resend confirmation email** (`supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo } })`) with a 60-second cooldown after each successful send.
- Never displays resend success when Supabase returns an error; maps resend errors cleanly (`rate_limit`, `email_not_authorized`, `smtp_delivery_failed`, `invalid_email`, `network_error`, `service_unavailable`, `unknown_error`).
- Includes **Return to Client/Freelancer Sign In** and **Use a different email address** buttons.

---

## 6. Custom SMTP Configuration Audit & Owner Action Checklist (Phase 5)
- **Current Supabase Auth State (`GET /auth/v1/settings`):** `disable_signup: false`, `email_enabled: true`, `mailer_autoconfirm: false`, `anonymous_users: false`, `google_enabled: false`.
- **Custom SMTP Status:** **PENDING OWNER CONFIGURATION** (no credentials invented, no SMTP credentials stored in frontend env vars or Git, email confirmation **NOT** disabled).
- **Recommended Owner Steps (Supabase Dashboard → `mtrryzpwamgavhxagxur` → Authentication → Emails / SMTP Settings):**
  - **Option A — Brevo (recommended if you do NOT own a custom domain yet; free 300 emails/day):**
    - Enable Custom SMTP → Host: `smtp-relay.brevo.com`, Port: `587`
    - Username: Brevo SMTP login · Password: Brevo **SMTP key** *(not API key)*
    - Sender name: `BriefReady` · Sender email: your verified sender address in Brevo
  - **Option B — Resend (recommended if you own a verified custom domain; ~3,000 emails/mo):**
    - Verify domain DNS (SPF/DKIM) inside Resend first *(without a verified domain, Resend still restricts delivery to your own email)*
    - Enable Custom SMTP → Host: `smtp.resend.com`, Port: `587`
    - Username: `resend` · Password: Resend API key
    - Sender name: `BriefReady` · Sender email: address on your verified domain
  - Raise **Authentication → Rate Limits** above the default if onboarding many users simultaneously.
  - Confirm **all** users open the canonical URL `https://briefready-lime.vercel.app`.
  - Test a real signup using a friend's external email address (check Spam/Promotions) to verify end-to-end delivery.

---

## 7. Security Verification (Phase 6)
- Email confirmation remains **enabled** (`mailer_autoconfirm: false`).
- Anonymous authentication remains **disabled** (`anonymous_users: false`).
- Existing FastAPI JWT verification, RLS policies, and Client/Freelancer/Admin role isolation are **untouched**.
- Password reset (`/forgot-password`, `/auth/reset-password`) and PKCE callback (`/auth/callback`) remain **untouched**; both signup flows use `/auth/callback?next=/onboarding?intent=client|freelancer` (sanitized by `sanitizeRedirectPath`).
- Zero credentials, SMTP passwords, or tokens added to source code, env templates, logs, or Git.

---

## 8. Test & Build Results (Phase 7)
- **Backend `pytest`:** **`77 passed, 1 warning`** (`12.37s`).
- **Frontend `node --test tests/api-and-brief.test.mjs tests/signup-and-smtp.test.mjs`:** **`21/21 PASS`** (`17` existing + `4` new test suites covering validation, all signup error categories, resend error mapping, raw-error non-leakage, confirmation-pending UX, and role isolation).
- **Next.js Production Build (`npm.cmd run build`):** **`PASS` (`48/48` routes compiled cleanly)**.
- **`git diff --check`:** **exit `0`**.
- **Secret Scan (`scan_staged_secrets.py --target working`):** **`PASS` (`6` blobs, `0` bad filenames, `0` unapproved hits, `0` live leaks)**.

---

## 9. Deployment & Live Verification (Phase 8)
- **Frontend Deployed:** Vercel (`dpl_*` for the commit pushed to `Aadav721/BRIEF--READY` `main` — exact SHA and deployment ID reported in completion summary).
- **Backend:** No backend changes were required; Render (`https://briefready-api-bi2w.onrender.com`) remains unchanged and healthy (`GET /health` & `GET /health/details` `200`).
- **Remaining Limitations:**
  - Real external confirmation-email delivery remains **blocked** until the owner enables Custom SMTP (Brevo or Resend with verified domain) in the Supabase Dashboard.
  - Once Custom SMTP is saved, perform one real external-email signup + confirmation + resend test to confirm live delivery end-to-end.
  - Optional: enable **Leaked Password Protection** in Supabase Auth Password Settings and apply Round 3 SQL migration `docs/migrations/20261224_round3_platform_upgrades.sql` in SQL Editor.
