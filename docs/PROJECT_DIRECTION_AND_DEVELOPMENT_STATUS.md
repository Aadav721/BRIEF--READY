# BriefReady — Project Direction & Development Status

**Last Updated:** 2026-12-23
**Project Directory:** `C:\Users\user\Downloads\BRIEF READY`
**Git HEAD:** `38a60eccc32848eca65c623c6d160040253112d7` (Phase 4.4 work remains **uncommitted** in the working tree; zero remotes configured)
**Deployment / Production Release Status:** **PAUSED** (effective 2026-12-23)

> **Purpose of This Document:** Authoritative transition snapshot separating **what is currently built and preserved** from **newly proposed product directions**. No proposed marketplace, two-sided collaboration, or certificate verification feature is approved for implementation yet.
>
> **Security Note:** No API keys, passwords, tokens, emails, user IDs, or database connection strings are recorded here.

---

## 1. Original BriefReady Functionality (Preserved)

BriefReady was originally designed as an **AI-powered project requirement analysis platform** that helps freelancers and small development teams convert vague, incomplete client requests into clear, structured, editable project briefs.

Core preserved behavior and non-negotiable integrity rules:
- Strictly separates every requirement into three categories:
  1. **`CONFIRMED`** — Explicitly stated by the client; **must** carry an exact verbatim `source_excerpt` verified as a substring of the original request.
  2. **`UNCLEAR`** — Mentioned in the request but vague/ambiguous; **must** carry an exact verbatim `source_excerpt` and explain why clarification is needed.
  3. **`MISSING`** — Important project detail omitted from the request; `source_excerpt` **must** remain empty/`null` and be flagged `To Be Confirmed`.
- **Never** presents assumptions or AI-generated guesses as confirmed client requirements.
- Converts analyzed requests into an editable project brief with `To Be Confirmed` defaults, an interactive deliverables checklist (`AI-suggested` vs `User-created` provenance), prioritized client clarification questions, live Markdown preview, clipboard copy, and `.md` export.
- Fails closed when AI credentials are missing or upstream validation fails — never fabricates or substitutes fake AI output.

---

## 2. Current Technical Architecture

### Technology Stack (Verified On Disk)
| Layer | Stack & Versions | Location |
| --- | --- | --- |
| **Frontend** | Next.js (`^16.0.0`, locked `16.5.3` Turbopack, App Router), React (`^19.0.0`), JavaScript, CSS3, `@supabase/ssr` (`^0.12.7`), `@supabase/supabase-js` (`^2.121.0`) | `frontend/` |
| **Backend** | Python `3.13`, FastAPI (`0.142.2`), Uvicorn (`0.54.0`), Pydantic (`2.13.5`), `pydantic-settings` (`2.15.0`), `httpx` (`0.28.1`), `PyJWT[crypto]` (`2.15.1`), `pytest` (`9.1.1`) | `backend/` |
| **AI Providers** | Primary: Google Gemini (`google-genai==3.12.0`, configured `gemini-3.1-flash-lite`); Optional alternative: OpenAI (`openai==3.74.1`) behind `RequirementAnalysisProvider` | `backend/app/services/ai/` |
| **Auth** | Supabase Auth (Email/password + confirmation ON, anonymous OFF, Google OAuth **disabled/untouched**), Next.js 16 `proxy.js` cookie session refresh & route gating, FastAPI `ES256`/`RS256` JWKS JWT verifier | `frontend/proxy.js`, `frontend/lib/supabase/`, `backend/app/core/auth.py` |
| **Database** | Supabase PostgreSQL `17.12.0.012` (`BriefReady`, ref `mtrryzpwamgavhxagxur`, `ap-south-1`, `ACTIVE_HEALTHY`), schema `briefready_initial_schema_v3` applied (`7` RLS-enabled `public` tables) | `docs/phase4_schema_design_final_candidate_v3.sql` |

### Active Routes & API Endpoints
- **Frontend routes (`frontend/app/`):**
  - Public: `/`, `/login`, `/signup`, `/forgot-password`, `/auth/callback`, `/auth/reset-password`
  - Protected (gated by `frontend/proxy.js`): `/dashboard`, `/create`, `/analysis`, `/brief`
- **Backend REST endpoints (`backend/app/api/routes/`):**
  - Public: `GET /health` → `{"status":"ok","service":"briefready-api"}`
  - Protected (Bearer JWT required): `GET /api/v1/auth/me`, `POST /api/v1/analysis`
- **Current client-side state:** Drafts, analysis results, deliverables, and questions currently live in **owner-scoped browser `sessionStorage`** (`frontend/components/providers/WorkspaceProvider.js` + `frontend/lib/workspaceIsolation.js`). Database SDK persistence (`Phase 4.5`) is **not** wired yet.

### Existing Migrated Database Tables (`public`, all RLS-enabled)
Applied via migration `20261223075242` (`briefready_initial_schema_v3`):
1. `public.profiles`
2. `public.projects`
3. `public.project_briefs`
4. `public.requirements`
5. `public.deliverables`
6. `public.clarification_questions`
7. `public.analysis_history`

*(Note: `README.md` and `docs/architecture.md` still reflect the original Phase 1 initialization snapshot and were intentionally left unedited during this transition. Refer to this file and the Phase 4 reports for accurate current state.)*

### Security Boundaries (Preserved)
- `.env` and `.env.local` are excluded via `.gitignore`; only `.env.example` templates are tracked.
- Frontend receives only `NEXT_PUBLIC_SUPABASE_URL` and the modern `sb_publishable_*` key — never `service_role`, secret keys, DB URLs, or LLM API keys.
- Backend `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` remain placeholders until persistence architecture is finalized.
- FastAPI derives user identity strictly from verified ES256/RS256 JWTs (`iss`, `aud`, `exp`, UUID `sub`, `role="authenticated"`, rejecting `is_anonymous=true` and `alg=none`/HS256 confusion).

---

## 3. Completed Development Phases

| Phase | Summary | Status | Key Artifact / Commit |
| --- | --- | --- | --- |
| **Phase 1 — Foundation** | Project scaffolding, Next.js + FastAPI, `GET /health`, CORS, centralized API client, prep layers, baseline tests | **COMPLETE** | Commit `742bc97` (baseline) |
| **Phase 2 — Frontend UI** | Dark-navy SaaS UI: landing, `/dashboard`, `/create`, `/analysis`, `/brief`, checklist, Markdown copy/export | **COMPLETE** | Commit `742bc97` |
| **Phase 3 — Real AI Engine** | Provider abstraction (`openai` + primary `gemini-3.1-flash-lite`), Pydantic validation, strict verbatim `source_excerpt` validator, retry-once recovery, live Gemini test | **COMPLETE** | `docs/phase3_completion_report.md`, `docs/gemini_integration_report.md` |
| **Phase 4.1 — Backup & Inspection** | Verified external Phase 3 backup + Supabase readiness inspection | **COMPLETE** | `C:\Users\user\Downloads\BRIEF_READY_BACKUP_PHASE3_2026-12-22_200926` |
| **Phase 4.2 — Schema Design & Security Audit** | 7-table PostgreSQL schema with RLS, composite ownership FKs, AI-provenance guards, audit revisions (`v1` → `reviewed` → `v2`) | **COMPLETE** | `docs/phase4_database_audit_report.md`, `PHASE_4_2_FINAL_REVIEW.zip` |
| **Phase 4.3 — Supabase Project & Migration** | Created free `BriefReady` Supabase project (`mtrryzpwamgavhxagxur`), preflight, Git baseline, applied `briefready_initial_schema_v3` (`20261223075242`), live RLS/security assertions | **COMPLETE** | Commit `38a60ec`, `docs/phase4_3_migration_execution_report.md` |
| **Phase 4.4 — Auth Implementation & Configuration** | Supabase SSR + Next.js `proxy.js` + FastAPI JWKS verifier + targeted fixes + `.env` / `.env.local` publishable keys + Dashboard Site URL & Redirect URLs verified + pre-E2E readiness (`13/13` PASS) | **IMPLEMENTED & CONFIGURED (UNCOMMITTED)** | `docs/phase4_4_supabase_configuration_report.md`, `docs/phase4_4_pre_e2e_readiness_report.md` |
| **Phase 4.4 — Live Hands-On QA & Product Audit** | Full live browser audit across 8 routes + real Gemini analysis (`6/6` verbatim excerpts, `0` console errors, `6.8/10` readiness score) | **COMPLETE** | `docs/briefready_complete_product_audit.md` |

---

## 4. Current Implementation Status

### Working Today (Preserved)
- Email/password authentication (signup, confirmation, login, forgot-password, reset-password routes, session refresh, logout) and server-side route protection via `proxy.js`.
- Protected FastAPI `GET /api/v1/auth/me` and `POST /api/v1/analysis` with ES256 JWKS verification (returns `401` on invalid/missing/forged JWT, `503` on cold-start JWKS outage).
- Live Gemini (`gemini-3.1-flash-lite`) requirement analysis with strict `CONFIRMED` / `UNCLEAR` / `MISSING` classification and verbatim `source_excerpt` enforcement.
- Full `/create` → `/analysis` → `/brief` workflow with direct editing, `To Be Confirmed` defaults, deliverables CRUD (`AI-suggested` vs `User-created`), clarification questions CRUD/filtering/copying, live Markdown preview, `Copy Brief`, and `Export .md`.
- Owner-scoped `sessionStorage` draft isolation (unit-tested; preserves drafts on reload within the same tab).
- Tests previously verified: `37/37` backend `pytest`, `13/13` frontend `node --test`, Next.js production build `exit=0`, secret scanner `exit=0`.

### Pending / Open Items in Existing Foundation
- **Phase 4.4 live E2E coverage not yet finalized:** Two-user live browser isolation (`User A` vs `User B`), forgot-password/reset email round-trip, and final Phase 4.4 Git commit (`docs/phase4_4_live_e2e_report.md` remains partial).
- **Known bugs documented in `docs/briefready_complete_product_audit.md`:**
  - `B-01` / `B-02` (**High**): Stale Phase 2/3/4 status text on `/` and `/dashboard` contradicting live AI and Auth.
  - `B-03` (**High**): Google OAuth buttons appear enabled while `google_enabled: false`.
  - `B-04` (**Medium**): No automatic transient retry on upstream Gemini `504` timeout.
  - `B-05` (**Medium**): `/analysis` sample preview toggle mislabels live mode `"Live Mode (Empty)"` and retains live request header.
  - `B-06` (**Medium**): `/brief` `Features` defaulted to `To Be Confirmed` despite 4 explicit features in `Confirmed Requirements` / `Scope`.
  - `B-07` / `B-08` (**Low**): Landing preview count mismatch (`3/4/5` badges vs `3` rendered items); repeated `GET /health` polling on route transitions.
  - UX gaps: `Reset` / `Load Sample Structure` lack danger styling/guards; `/brief` lacks inline `source_excerpt` quotes and unified clarification priority/edit/copy controls; mobile tap targets `32–34px`.
- **Phase 4.5 (single-user Supabase persistence):** **NOT started** — paused pending alignment with the new Client–Freelancer data model so we do not prematurely commit to a single-owner-only repository design.

---

## 5. Deployment Status: **PAUSED**

Effective **2026-12-23**, all deployment and production-release work is **PAUSED** until product requirements are finalized:
- **Vercel frontend deployment:** PAUSED (not started / do not configure yet).
- **Python backend hosting setup (Render / Railway / Fly.io, etc.):** PAUSED.
- **Custom domain, DNS, SSL, and production CORS cutover:** PAUSED.
- **Production Supabase Auth redirect URLs & custom SMTP:** PAUSED (local `http://localhost:3000` setup remains intact).
- **CI/CD pipelines & production smoke tests:** PAUSED.
- Existing configuration files and templates (`next.config.mjs`, `.env.example`, `proxy.js`, `requirements.txt`) remain **intact and unmodified** so deployment can resume cleanly once development stabilizes.

---

## 6. New Product Direction (PROPOSED — Not Approved for Implementation)

BriefReady is exploring an evolution from a single-user AI project brief generator into an:

> **AI-Powered Client–Freelancer Project Collaboration Platform**

The existing AI requirement analysis engine (strict `CONFIRMED` / `UNCLEAR` / `MISSING` classification and verbatim traceability) remains the **core foundation** inside this larger vision rather than being replaced.

### Proposed Primary Interfaces

#### A. Client Interface *(Proposed)*
Clients may eventually be able to:
- Register and log in as a Client (or dual-role user — TBD).
- Create and submit detailed project requirements (feeding into BriefReady's AI analyzer).
- Specify project descriptions, deliverables, constraints, and expectations.
- Attach project-related information and reference materials.
- Share structured project requirements with suitable freelancers.

#### B. Freelancer Interface *(Proposed)*
Freelancers may eventually be able to:
- Register and create professional profiles.
- Submit certificates and qualifications.
- Provide portfolio links and experience evidence.
- Display skills and areas of expertise.
- Discover or access relevant client project briefs shared with them.

---

## 7. Proposed Feature Concept: Freelancer Certificate Verification

**Status:** **PROPOSED IDEA ONLY — DO NOT IMPLEMENT YET**

Under consideration for building trust on the Freelancer side:
- Accept certificate file uploads (PDF/images).
- Extract certificate metadata (issuer, holder name, credential title, issue date, credential ID/URL) via OCR.
- Check available issuing-organization verification methods (e.g., official verification URLs, badge registries, or credential APIs where legitimately available).
- Flag inconsistent, unreadable, expired, or incomplete certificate data.
- Support human/manual verification review workflows when automated verification is inconclusive.
- Display clear trust statuses such as **`Verified`**, **`Pending`**, and **`Unverified`**.

*(Important: Must avoid misleading verification claims — "Pending" or "Unverified" must never imply authenticity, and automated OCR text extraction alone is not proof of issuance.)*

---

## 8. Feature Status Register (Approved vs Proposed)

| Capability | Status | Notes |
| --- | --- | --- |
| AI requirement extraction (`CONFIRMED`/`UNCLEAR`/`MISSING` + verbatim excerpts) | **APPROVED & IMPLEMENTED** | Preserved core (Gemini primary, OpenAI optional). |
| Editable brief, deliverables checklist, clarification questions, Markdown copy/export | **APPROVED & IMPLEMENTED** | Preserved (`sessionStorage` today). |
| Email/password auth + FastAPI JWKS JWT protection | **APPROVED & IMPLEMENTED** | Uncommitted Phase 4.4 work; live 2-user E2E still pending. |
| Single-user Supabase migration (`briefready_initial_schema_v3`) | **APPROVED & APPLIED** | Must remain untouched until new requirements settle. |
| Bug fixes `B-01`–`B-08` & `/brief` UX polish (audit report) | **IDENTIFIED — AWAITING APPROVAL** | Low-risk improvements compatible with both directions. |
| Google OAuth login | **DEFERRED** | Buttons currently visible while disabled (`B-03`). |
| Cloud persistence for current workspace (Phase 4.5) | **PAUSED / AWAITING SCOPE ALIGNMENT** | Align data ownership with Client–Freelancer model before wiring. |
| Client Interface (requirements, materials, sharing) | **PROPOSED — NOT APPROVED** | Awaiting detailed functional specification. |
| Freelancer Interface (profile, skills, portfolio, project access) | **PROPOSED — NOT APPROVED** | Awaiting detailed functional specification. |
| Certificate Verification (uploads, OCR, issuer checks, manual review) | **PROPOSED — NOT APPROVED** | Concept only; high legal/security/privacy complexity. |
| Production deployment, hosting, custom domains | **PAUSED** | Resumes after product direction stabilizes. |

---

## 9. Features Awaiting Further Requirements

Before designing schemas or writing code for the new direction, the project owner needs to decide:
1. **Account & Role Model:** Can one user be *both* a Client and a Freelancer, or must roles be strictly separate? Can roles change after signup?
2. **Project Visibility & Sharing Model:** Is project sharing *private invite/link only*, *curated shortlist*, or a *public marketplace listing/bidding board*?
3. **Core Brief Ownership:** When a Client shares a brief with a Freelancer, can the Freelancer edit the brief directly, propose changes/questions, or view a read-only snapshot?
4. **Who Uses the AI Analyzer First:** Clients submitting requests, Freelancers clarifying incoming client messages (original BriefReady use case), or both?
5. **Reference Materials:** What file types, size limits, retention period, and access rules apply to client attachments and freelancer portfolios?
6. **Certificate Verification Scope & Legal Boundary:** Which issuing organizations/types matter first? Is an internal admin reviewer role planned? What exact disclaimer accompanies `Verified` vs `Pending` vs `Unverified`?
7. **Communication & Workflow:** Is messaging/Q&A inside BriefReady required, or is structured clarification Q&A + copy/share link sufficient initially?
8. **Monetization / Payments:** Is BriefReady strictly a collaboration/scoping tool (no payments/escrow), or are paid tiers / escrow / invoicing planned later?
9. **MVP Boundary:** Which exact slice launches first — e.g., (a) solo Freelancer brief persistence + shareable client link, (b) Client submits brief → invites Freelancer, or (c) full two-sided profiles + certificates?

---

## 10. Technical Decisions That Must NOT Be Made Prematurely

Do **not** lock in or install dependencies for any of the following until requirements in Section 9 are approved:
- **Database schema redesign / new migrations** (roles, freelancer profiles, certificates, project sharing/permissions, review queue, attachments).
- **RLS policy refactoring** (moving from single-owner `auth.uid() = user_id` to shared multi-party access).
- **OCR / document-parsing vendor or library** (cloud OCR API vs self-hosted, cost, privacy, regional data residency).
- **File storage architecture** (Supabase Storage buckets, signed URLs, malware scanning, EXIF/PII handling).
- **External issuer verification APIs or scraping** (terms of service, API availability, rate limits).
- **Matching / recommendation algorithms** (tags/filters vs embeddings/vector search).
- **Real-time chat / notification infrastructure** (WebSockets, email providers, queues, crons).
- **Payment / escrow providers** (Stripe, Razorpay, compliance/KYC).
- **Admin moderation portal architecture** (internal RBAC, audit trails for manual certificate reviews).
- **Production hosting & deployment topology** (Vercel vs alternatives, Python host, domain, CDN).

---

## 11. Architectural Considerations & Risks

| Risk / Conflict | Impact | Mitigation Before Coding |
| --- | --- | --- |
| **Single-Owner Schema Assumption (`briefready_initial_schema_v3`)** | Current 7 tables enforce strict `user_id = auth.uid()` ownership. Two-sided Client ↔ Freelancer collaboration requires explicit sharing/membership tables and carefully audited RLS so neither side leaks private drafts, client contact info, or internal notes. | Do **not** weaken existing RLS or run ad-hoc SQL. Draft an audited Phase 5 schema proposal once sharing rules are defined. |
| **Uncommitted Phase 4.4 Working Tree** | Phase 4.4 auth files and reports sit uncommitted on top of `38a60ec`. Building new experiments directly on top risks tangling verified auth code with unapproved prototypes. | Keep working tree clean; wait for owner approval before committing a Phase 4.4 checkpoint (no unnecessary commits in the meantime). |
| **Outdated Docs & UI Status Copy** | `README.md`, `docs/architecture.md`, `/`, and `/dashboard` contain stale Phase 1/2/3/4 text that contradicts the real codebase. | When approved, update UI status copy (`B-01`/`B-02`) and refresh `README.md` / `architecture.md` in one intentional documentation/polish pass. |
| **Certificate Verification Trust, Privacy & Liability** | Certificates contain PII (full names, dates, credential IDs, sometimes ID photos). Forged PDFs can fool OCR, and a false `"Verified"` badge carries reputational/legal risk. | Define explicit evidence standards, private-bucket storage, strict retention/deletion rules, malware scanning, and audit logs before accepting uploads. |
| **Scope Dilution / Loss of Core Differentiator** | Jumping straight to a broad freelance marketplace risks abandoning BriefReady's strongest moat: zero-hallucination requirement traceability (`CONFIRMED` / `UNCLEAR` / `MISSING`). | Anchor every new Client–Freelancer workflow around the verified brief, clear scope boundaries, and auditable clarification answers. |
| **Existing Gemini `504` Reliability & Lack of Persistence** | Live audit observed a `45s` upstream `504` on Gemini (retry took `7.08s`) and drafts disappear if a browser tab closes. | Prioritize transient retry handling (`B-04`) and aligned persistence once core role/ownership requirements are confirmed. |

---

## 12. Future Development Approach

As the project owner introduces ideas gradually:
1. Record each requirement in Section 8 (or a linked spec file) explicitly marked **PROPOSED** until approved.
2. Check every new idea against the existing architecture (`frontend/`, `backend/`, `briefready_initial_schema_v3`, zero-hallucination AI core) and log conflicts/risks here.
3. Keep implementation **strictly gated** on explicit approval — preserve the working Phase 1–4.4 foundation untouched until the next approved specification is ready.
