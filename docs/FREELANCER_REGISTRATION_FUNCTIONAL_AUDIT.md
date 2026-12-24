# BriefReady — Freelancer Registration Functional Audit & Fix Report

**Date:** 2026-12-23
**Target Flow:** `http://localhost:3000/signup/freelancer` (Steps 1–4) → Email Confirmation → `/onboarding` → `/freelancer/dashboard` → `/freelancer/profile` → `/freelancer/certificates`
**Deployment Status:** **LOCALHOST ONLY — NOT DEPLOYED**
**Supabase Project:** `BriefReady` (`mtrryzpwamgavhxagxur`, `ap-south-1`, PostgreSQL `17.12.0.012`)

> No user IDs, email addresses, passwords, tokens, API keys, or secrets appear in this report.

---

## 1. Original Functional Problems Identified (Phase 1 Audit)

Inspecting server logs (`uvicorn` + `next start`), database row counts, and every interactive handler revealed which features were working vs broken/disconnected:

| Area | Original Status | Actual Problem Observed |
| --- | --- | --- |
| Account creation (`POST` Supabase `signUp`) | **PARTIALLY IMPLEMENTED** | Worked for new accounts (`2` confirmed users in `auth.users`), **but** did not detect duplicate emails (`identities: []` when email confirmation is ON) and did not handle SMTP rate-limit messages clearly. |
| Email confirmation → Steps 2–4 handoff | **CONNECTED BUT DISCONNECTED FLOW** | Confirming email sent users `/auth/callback` → `/onboarding?intent=freelancer` → **`/freelancer/dashboard`**, completely **skipping Steps 2, 3, and 4**. Returning to `/signup/freelancer` always reset to **`Step 1`** with blank inputs. |
| Registration progress persistence | **MISSING / UI-ONLY** | No DB-backed onboarding status endpoint, no `?step=` support, no hydration of saved profile/certificates on refresh, and no Registration Progress table on `/freelancer/dashboard`. |
| Step 2 Profile save & photo | **PARTIALLY IMPLEMENTED** | No required validation on headline/specialization/skills; returning users after email confirmation had blank `account.fullName`; `/freelancer/profile` lacked profile photo upload/preview; uploading a photo before a profile row existed silently returned `updated: false`. |
| Step 3 Certificate upload | **PARTIALLY IMPLEMENTED** | Uploaded via `fetch()` with no real upload `%` progress; **no duplicate SHA-256 check** on backend (re-uploading the same file created duplicates). |
| Step 4 Verification status | **PARTIALLY IMPLEMENTED** | Worked immediately after upload, **but** refreshing or reopening Step 4 lost the certificate status/timestamp/summary instead of fetching from PostgreSQL. |
| Next.js `proxy.js` stale cookie refresh | **FAILING ON STALE COOKIES** | `next start` logs showed `AuthApiError: Invalid Refresh Token: Refresh Token Not Found` unhandled exception stack traces. |
| Duplicate `/api/v1/platform/me` requests | **MINOR BUG** | `AuthProvider` fired up to 3 overlapping `/api/v1/platform/me` calls on login/mount. |
| Database & Backend CRUD APIs | **FULLY FUNCTIONAL** | Verified `200 OK` on `/api/v1/platform/me`, `POST /api/v1/platform/role`, `GET /api/v1/platform/freelancer/profile`, `GET /api/v1/platform/opportunities`, and `GET /api/v1/certificates`; all 3 private Storage buckets (`certificates`, `profile-photos`, `project-documents`) confirmed `public = false`. |

---

## 2. Root Causes

1. **`step` state in `frontend/app/signup/freelancer/page.js` was strictly local React memory (`useState(1)`)** with zero backend progress hydration and zero `?step=` resume support.
2. **`frontend/app/onboarding/page.js` routed Freelancers directly to `/freelancer/dashboard`** instead of resuming `/signup/freelancer?step=2`.
3. **No backend progress endpoint** existed to compute real completion status from `profiles`, `freelancer_profiles`, and `certificates`.
4. **`POST /api/v1/certificates/upload-and-analyze` lacked duplicate SHA-256 checking** (outside explicit resubmissions).
5. **Supabase `signUp()` duplicate-email behavior (`identities: []` with `error: null`)** was not checked on `/signup/freelancer` or `/signup/client`.
6. **`frontend/lib/supabase/proxy.js` did not catch `refresh_token_not_found` errors** or clear expired `sb-*` auth cookies.
7. **`frontend/app/freelancer/profile/page.js` lacked photo upload & signed preview controls** even though the backend routes and private `profile-photos` bucket already existed.

---

## 3. Files Modified

- `backend/app/api/routes/platform.py`
  - Added `GET /api/v1/platform/freelancer/onboarding-status` (real PostgreSQL-backed 4-step status + `next_incomplete_step` + `all_submitted`).
  - Hardened `POST /api/v1/platform/freelancer/photo` to delete orphaned upload and return clean `400` if profile row does not exist yet.
- `backend/app/api/routes/certificates.py`
  - Added **duplicate SHA-256 check** (`409 Conflict`) for identical files unless `supersedes_certificate_id` (Resubmit) is supplied.
- `backend/tests/test_platform_and_certificates.py`
  - Added tests for `onboarding-status` auth (`401`), step computation (`200`), and duplicate certificate SHA-256 rejection (`409`).
- `frontend/lib/api.js`
  - Added `getFreelancerOnboardingStatus()` and `uploadCertificateWithProgress()` (`XMLHttpRequest` real upload `%` progress + `uploading` → `analyzing` phase transitions).
- `frontend/lib/supabase/proxy.js`
  - Caught `refresh_token_not_found` / `invalid_refresh_token` errors cleanly and stripped stale `sb-*` cookies instead of crashing/logging stack traces.
- `frontend/components/providers/AuthProvider.js`
  - Deduplicated in-flight `/api/v1/platform/me` requests via `profileInFlightRef`.
- `frontend/app/onboarding/page.js`
  - Redirects confirmed Freelancers straight to **`/signup/freelancer?step=2`** to resume incomplete steps smoothly.
- `frontend/app/signup/freelancer/page.js`
  - Full resumable 4-step wizard: auto-hydrates saved profile, photo preview, certificate, and verification status on load/refresh; supports `?step=2|3|4`; detects duplicate email (`identities: []`) and SMTP rate limits; enforces client-side validation on Steps 1–3; shows real `%` upload progress bar; handles `client` role mismatch & post-email-confirmation `unsetRole` smoothly; clickable step pills once registered.
- `frontend/app/signup/client/page.js`
  - Added duplicate-email detection (`identities: []`) for parity.
- `frontend/app/freelancer/dashboard/page.js`
  - Added **Registration Progress table** (`1. Account`, `2. Profile`, `3. Certificate`, `4. Verification`) backed live by PostgreSQL with direct resume links (`Complete Step 2 →`, `Complete Step 3 →`, `View Verification Details →`).
- `frontend/app/freelancer/profile/page.js`
  - Added **Profile Photo upload & signed preview** (`PNG`/`JPEG`/`WEBP`, max `2 MB`, private `profile-photos` bucket).
- `frontend/app/freelancer/certificates/page.js`
  - Upgraded to **`uploadCertificateWithProgress`** with real `%` progress bar and `409` duplicate-submission handling.
- `frontend/app/globals.css`
  - Added `.upload-progress-wrap`, `.progress-bar-track`, `.progress-bar-fill`, and clickable `button.stepper-step` styling.

---

## 4. Backend Operations Implemented / Verified

- `GET /api/v1/platform/me` — Verified JWT + authoritative `public.profiles.account_role` & `identity_verification_status`.
- `POST /api/v1/platform/role` — One-time role lock (immutable thereafter via DB trigger `42501`).
- `GET /api/v1/platform/freelancer/onboarding-status` — Real DB-derived progress for Steps 1–4.
- `GET / PUT /api/v1/platform/freelancer/profile` — Upsert (`on_conflict=user_id`, prevents duplicate profile rows).
- `POST / GET /api/v1/platform/freelancer/photo` — Magic-byte validated (`PNG`/`JPEG`/`WEBP`, `≤2 MB`), private bucket, cleans up orphan on missing profile, 60s signed URL for owner.
- `GET /api/v1/certificates` — Owner's certificates + latest verification + append-only audit logs.
- `POST /api/v1/certificates/upload-and-analyze` — Magic-byte check (`PDF`/`PNG`/`JPEG`, `≤5 MB`), duplicate SHA-256 `409` guard, `pypdf`+`Pillow` integrity/tamper checks, embedded text extraction, consistency checks, SSRF-safe issuer URL validation, AI-signal caveat (`ai_detection_alone_cannot_reject = True`), honest `PENDING`/`UNVERIFIED`/`REJECTED` statuses, private `certificates` bucket upload, `public.certificates` insert (default `PENDING` enforced by DB column grants).
- `GET /api/v1/certificates/{id}/download` — Owner-only 60s signed link.

---

## 5. Database & Storage Status

- **No destructive schema changes** and **no new migrations needed** — all existing tables (`profiles`, `freelancer_profiles`, `certificates`, `certificate_public_badges`, `certificate_verifications`, `certificate_verification_audit_logs`, `open_project_opportunities`) and RLS policies from earlier phases already matched every requirement.
- **Confirmed private Storage buckets (`public = false`):**
  - `certificates` (`5 MB`, `application/pdf`, `image/png`, `image/jpeg`)
  - `profile-photos` (`2 MB`, `image/png`, `image/jpeg`, `image/webp`)
  - `project-documents` (`10 MB`, `application/pdf`, `image/png`, `image/jpeg`, `text/plain`, `text/markdown`)
- Existing user rows and data preserved completely (`auth_users: 2`, `confirmed_users: 2`, `profiles_count: 2`).

---

## 6. Authentication & Session Fixes

- Stale refresh tokens (`refresh_token_not_found`) are now caught in `frontend/lib/supabase/proxy.js` and cleared cleanly from cookies with zero unhandled server exceptions.
- Duplicate email signups (`identities: []` or `already registered`) show clear recovery links instead of misleading `"Check your email"` confirmations.
- Confirmed Freelancers land on `/onboarding?intent=freelancer` → `/signup/freelancer?step=2` (or can click `Confirm Freelancer Role & Continue` directly if arriving at `/signup/freelancer` before assigning a role).
- `AuthProvider` deduplicates overlapping `/api/v1/platform/me` calls.

---

## 7. Tests Executed & Results

| Test / Check | Method | Result |
| --- | --- | --- |
| Backend `pytest` (`56` tests incl. new `onboarding-status`, duplicate SHA-256 `409`, cert verifier, SSRF, RBAC, auth, Gemini AI regressions) | Automated | **PASS** — `56 passed, 1 upstream warning` (`exit=0`) |
| Frontend `node --test tests/api-and-brief.test.mjs` (`13` tests incl. `session_expired`, hydration isolation, route gating) | Automated | **PASS** — `13 / 13 passed` (`exit=0`) |
| Next.js production build (`npm.cmd run build`) | Build | **PASS** — `24` routes + `ƒ Proxy (Middleware)` (`exit=0`) |
| `git diff --check` | Static | **PASS** — `exit=0` |
| Secret scanner (`scan_staged_secrets.py --target working`) | Security | **PASS** — `80` blobs, `0` bad filenames, `0` unapproved hits, `0` live leaks |
| Live PostgreSQL RLS & bucket checks | Supabase MCP | **PASS** — all `3` buckets private (`public=false`); existing rows preserved |
| Live email signup / inbox confirmation / password-reset round-trip | Real email | **NOT AUTO-EXECUTED** (requires user's real email inbox; not fabricated) |

---

## 8. Remaining Limitations

1. **Backend `SUPABASE_SERVICE_ROLE_KEY` remains a placeholder in `backend/.env`:** The certificate file, metadata row (`PENDING`), and automatic `freelancer_submission` audit log trigger persist immediately under the user's JWT + RLS; detailed `certificate_verifications` and `system_analyzer` audit rows will persist automatically once a backend-only `SUPABASE_SERVICE_ROLE_KEY` is added to `backend/.env` (never frontend!).
2. **External issuer APIs not connected:** Valid readable certificates honestly stay **`PENDING`** (or **`UNVERIFIED`** when insufficient readable evidence exists) until manual/issuer verification completes — never falsely marked `VERIFIED`.
3. **No local Tesseract OCR binary:** Embedded PDF text is extracted via `pypdf`; scanned PDFs and PNG/JPEG images fall back cleanly to manual review.
4. **External Supabase Auth warning:** Leaked Password Protection remains a Supabase Dashboard toggle.

---

## 9. Localhost URLs

- **Frontend:** `http://localhost:3000/signup/freelancer` (resumes automatically at Step 2/3/4 when signed in as a Freelancer!)
- **Freelancer Dashboard:** `http://localhost:3000/freelancer/dashboard`
- **Backend API:** `http://127.0.0.1:8000` (`/health`, `/docs`)

*(Deployment remains strictly paused. Zero pushes, commits, or production changes performed.)*
