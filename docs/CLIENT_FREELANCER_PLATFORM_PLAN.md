# BriefReady — Client–Freelancer Platform Architecture & Implementation Plan (Phase 1)

**Date:** 2026-12-23
**Project Location:** `C:\Users\user\Downloads\BRIEF READY`
**Deployment Mode:** **LOCALHOST ONLY** (`http://localhost:3000` / `http://127.0.0.1:8000`) — **NO DEPLOYMENT**
**Baseline Git HEAD:** `38a60eccc32848eca65c623c6d160040253112d7` (uncommitted Phase 4.4 work preserved intact)

## 1. Existing Architecture Audit Summary

- **Frontend:** Next.js `16.5.3` (App Router, Turbopack), React `19`, JavaScript, CSS3 design system (`frontend/app/globals.css`), `@supabase/ssr ^0.12.7`, `@supabase/supabase-js ^2.121.0`. No new npm dependencies required.
- **Backend:** FastAPI `0.142.2`, Pydantic `2.13.5`, `google-genai 3.12.0` (`gemini-3.1-flash-lite`), `openai 3.74.1`, `PyJWT[crypto] 2.15.1`, `httpx 0.28.1`. Adding only `pypdf` and `Pillow` for real PDF/image parsing and integrity inspection (no heavy native OCR runtime installed).
- **Auth & Security:** Supabase Auth (email/password + confirm email ON, anonymous OFF, Google OAuth disabled), Next.js 16 `proxy.js` cookie session refresh & route gating, FastAPI `ES256`/`RS256` JWKS verifier (`backend/app/core/auth.py`).
- **Database:** Supabase PostgreSQL `17.12.0.012` (`BriefReady`, `mtrryzpwamgavhxagxur`, `ap-south-1`, `ACTIVE_HEALTHY`). Migration `20261223075242` (`briefready_initial_schema_v3`) already applied (`7` RLS-enabled `public` tables: `profiles`, `projects`, `project_briefs`, `requirements`, `deliverables`, `clarification_questions`, `analysis_history`). Existing data: **`1` row in `public.profiles`**, `0` rows in `public.projects`, `0` Storage buckets.
- **Backend Env Reality:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `GEMINI_API_KEY` are configured. `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` remain placeholders — therefore **all user-owned CRUD uses the caller's verified Supabase Bearer JWT with real PostgreSQL RLS enforced** (zero service-role bypass!). Verification records that must stay non-forgeable by end users (`certificate_verifications`, `certificate_verification_audit_logs`, `VERIFIED`/`REJECTED` transitions) are **strictly blocked from `authenticated` writes** and written solely by `service_role` (when configured) or manual reviewer SQL.
- **Existing Working Features Preserved:** Full `/create` → `/analysis` → `/brief` workflow, `CONFIRMED`/`UNCLEAR`/`MISSING` + verbatim `source_excerpt` validator, editable brief, deliverables checklist (`AI-suggested` vs `User-created`), clarification questions, live Markdown preview, `Copy Brief`, and `Export .md`.

## 2. Role & Portal Architecture (Phase 2)

- **Roles:** `client` | `freelancer` stored on `public.profiles.account_role` (**never** derived from `user_metadata`!). Existing accounts start with `account_role = NULL` and select once on `/onboarding`; once set, immutable via DB trigger.
- **Separate Verification Badges:**
  - `Identity Verification`: `public.profiles.identity_verification_status` (`UNVERIFIED` default; read-only for `authenticated`; verifying a certificate **never** auto-verifies identity).
  - `Certificate Verification`: per-certificate `VERIFIED` / `PENDING` / `REJECTED` / `UNVERIFIED`.
- **New Protected Routes** (added to `frontend/lib/authRedirect.js` → `proxy.js` enforced):
  - `/onboarding` — One-time Client vs Freelancer selection.
  - `/client/profile` — Organization/personal client details.
  - `/client/projects` — Project creation (skills, deliverables, deadline, reference links, optional private supporting docs, optional import from BriefReady AI brief preserving `CONFIRMED`/`UNCLEAR`/`MISSING`) + shortlist/selected freelancers.
  - `/freelancers` — Freelancer discovery (search, skill/specialization/verification/availability filters, compare up to 3 profiles; zero invented ratings/reviews/project counts).
  - `/freelancers/[id]` — Freelancer public profile detail + sanitized certificate badges (no private files exposed) + Client shortlist/select control.
  - `/freelancer/profile` — Professional profile editor (headline, specialization, bio, experience, education, skills, portfolio, availability, publish toggle) + separate Identity & Certificate verification summary.
  - `/freelancer/certificates` — Certificate upload, server-side multi-stage verification analysis, forensic/OCR/issuer/AI-signal caveats, audit history, rejection explanation, and safe resubmission.

## 3. Database Extension Migration Plan (Phase 3)

Saved at `docs/migrations/20261223_client_freelancer_platform.sql` (**additive only — zero destructive changes**):
- Extends `public.profiles` with `account_role` and `identity_verification_status` (preserving existing row).
- Adds: `public.client_profiles`, `public.freelancer_profiles`, `public.client_projects`, `public.project_freelancer_selections`, `public.project_documents`, `public.certificates`, `public.certificate_public_badges` (trigger-synced sanitized projection for client discovery), `public.certificate_verifications` (owner read-only), `public.certificate_verification_audit_logs` (owner read-only append-only).
- Adds **2 private Storage buckets**: `certificates` (`public=false`, 5 MB, PDF/PNG/JPEG) and `project-documents` (`public=false`, 10 MB, PDF/PNG/JPEG/TXT/MD) with `storage.objects` owner-only RLS.

## 4. Certificate Verification Pipeline (Phase 5)

Implemented in `backend/app/services/certificates/` + `backend/app/api/routes/certificates.py`:
1. **Strict Validation:** Magic bytes (`%PDF-`, PNG, JPEG), extension/MIME match, 5 MB limit, empty/corrupt rejection, UUID storage key, SHA-256 hash.
2. **Integrity & Tamper Analysis (`pypdf` + `Pillow`):** Incremental `%%EOF` updates, editor Producer/Creator metadata flags, creation vs mod date anomalies, embedded JS/Launch/OpenAction checks, image EXIF software flags, truncation/dimension checks.
3. **Text Extraction / OCR:** `pypdf` embedded text extraction; optional Gemini multimodal OCR for scanned PDFs/images (explicitly flagged `"OCR is not proof of authenticity"`).
4. **Structured Metadata Extraction & Profile Consistency:** Holder name vs freelancer display name, claimed vs extracted issuer/title/ID/issue date, future/expired dates.
5. **SSRF-Safe Official Issuer Check:** Blocks non-HTTPS, localhost, private IPs, link-local metadata endpoints; recognizes known official credential domains without claiming verification when no live issuer API confirms issuance.
6. **AI-Generated Document Signals:** Honest heuristic signals with hard-coded rule **`ai_detection_alone_cannot_reject = True`** and disclaimer that no detector is 100% accurate.
7. **Status Engine:**
   - `REJECTED`: Only objective reliable invalidity/malicious/revoked evidence (e.g., invalid/corrupt file, embedded executable/JS payload, confirmed forgery flag).
   - `VERIFIED`: Only reliable official issuer verification API confirmation + profile match + clean integrity (remains unreachable in local dev without issuer API keys — **never faked**!).
   - `UNVERIFIED`: Insufficient readable evidence to evaluate.
   - `PENDING`: Default requiring issuer confirmation or manual review.

## 5. Phased Execution Checklist

- **Phase 1:** Audit + plan (`docs/CLIENT_FREELANCER_PLATFORM_PLAN.md`) — *complete*.
- **Phase 2:** Roles & profile Pydantic/JS schemas + Supabase REST JWT-forwarding repository.
- **Phase 3:** Save, review, apply additive SQL migration + private buckets + run Supabase advisors & RLS isolation checks.
- **Phase 4:** Onboarding, Client Portal (`/client/profile`, `/client/projects`), Freelancer Portal (`/freelancer/profile`), updated role-aware `/dashboard` & sidebar.
- **Phase 5:** Certificate analysis service, API endpoints, `/freelancer/certificates` UI, private storage upload/download/delete, resubmission flow.
- **Phase 6:** `/freelancers` discovery, filters, comparison modal/grid, `/freelancers/[id]` detail + shortlist/select workflow.
- **Phase 7:** BriefReady AI bridge (`Send to Client Project` preserving `CONFIRMED`/`UNCLEAR`/`MISSING`) + fix audit bugs `B-01`–`B-08`.
- **Phase 8:** Backend `pytest` + frontend `node --test` + `npm.cmd run build` + secret scan + localhost verification + `docs/CLIENT_FREELANCER_PLATFORM_IMPLEMENTATION_REPORT.md`.
