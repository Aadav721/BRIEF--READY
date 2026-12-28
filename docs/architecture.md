# BriefReady Architecture Overview

This document describes the live production architecture of **BriefReady** — the AI-Powered Client–Freelancer Project Collaboration Platform.

> **Production URLs:** Frontend `https://briefready-lime.vercel.app` · Backend `https://briefready-api-bi2w.onrender.com` · Source `https://github.com/Aadav721/BRIEF--READY`

## 1. High-Level System Architecture

```mermaid
flowchart LR
  User["Client / Freelancer / Visitor Browser"] --> Frontend["Next.js 16.5.3 App Router (Vercel)"]
  Frontend -->|"SSR Cookie Proxy + /api/demo-auth"| Auth["Supabase Auth (ES256/RS256 JWKS)"]
  Frontend -->|"HTTPS REST + SSE (Bearer JWT)"| Backend["FastAPI Python 3.13 (Render)"]
  Backend -->|"Server-Side Only"| AI["Google Gemini (gemini-3.1-flash-lite)"]
  Backend -->|"Caller-JWT PostgREST & RPC"| DB["Supabase PostgreSQL 17"]
  Frontend -->|"Realtime + Private Signed URLs"| DB
  DB --> Storage["5 Private Storage Buckets"]
```

### Architectural Layers

| Layer | Technology | Responsibility | Production Status |
| --- | --- | --- | --- |
| **Frontend** | Next.js 16.5.3, React 19, JavaScript, CSS3 | Cosmic 3D landing page, sequential brief builder, Client/Freelancer/Admin portals, Teams UI, `ProjectChatDrawer`, `NotificationBellDropdown`, unified `BRIEF-AI`, centralized API client (`frontend/lib/api.js`) | Live on Vercel |
| **Backend** | Python 3.13, FastAPI, Pydantic v2, Uvicorn | `126` OpenAPI paths (`147` HTTP handlers), JWKS JWT auth, RBAC guards, verbatim-excerpt validation, rate limiting, CORS lockdown, error sanitization | Live on Render |
| **AI Engine** | Google Gemini (`gemini-3.1-flash-lite`), optional OpenAI adapter | 7-stage `BRIEF-AI` SSE co-pilot, requirement classification (`CONFIRMED` / `UNCLEAR` / `MISSING`), cost estimator, AI deliverable verification, task & health recommendations | Live (server-side key only) |
| **Database & Auth** | Supabase PostgreSQL 17, Auth, Realtime | Strict RLS on all application/team/chat/notification tables, `AS RESTRICTIVE` Public Demo isolation policies, caller-JWT `SECURITY DEFINER` RPCs (`anon` revoked) | Live (`ap-south-1`, `0` advisor errors) |
| **File Storage** | Supabase Private Storage | Signed URL downloads (60s–120s TTL), server-side MIME/size checks, zero public buckets | Live (`5` private buckets) |

---

## 2. Frontend ↔ Backend Communication

- **Centralized API Client**: Requests flow through `frontend/lib/api.js` (plus domain modules such as `frontend/lib/projectChat.js`, `frontend/lib/teams.js`) with explicit timeouts (`NEXT_PUBLIC_API_TIMEOUT_MS`, `NEXT_PUBLIC_ANALYSIS_TIMEOUT_MS`), cold-start retry handling, and safe error parsing.
- **Health Monitoring**: `GET /health` verifies `{"status": "ok", "service": "briefready-api"}` independently from AI and Supabase status checks.
- **CORS & Redirect Safety**: `backend/app/main.py` allows only explicit origins from `CORS_ALLOWED_ORIGINS` (never wildcard `*` with credentials in production). Notification and auth redirects reject open-redirect targets.
- **Public Demo Session Boundary**: When `DEMO_LOGIN_MODE=true`, `/api/demo-auth` issues server-side Supabase Auth cookie sessions using Vercel sensitive credentials (never exposed in client JS or JSON bodies), with same-origin CSRF checks, IP rate limiting, and `HttpOnly; SameSite=Lax; Secure` demo session markers. See [DEMO_LOGIN_MODE_RESTORATION.md](DEMO_LOGIN_MODE_RESTORATION.md) to restore standard login/signup screens.

---

## 3. Core AI Integrity Design

BriefReady's core guarantee is that **assumptions or AI guesses are never presented as confirmed client requirements** and **AI never auto-approves deliverables or auto-verifies credentials**.

1. **Prompt Separation (`backend/app/services/ai/prompt_templates.py`)**: Isolates system instructions from untrusted `<client_request>` and submission text to reduce prompt-injection risk.
2. **Pydantic v2 Output Validation (`backend/app/schemas/`)**:
   - `CONFIRMED` requirements must include verbatim `source_excerpt` evidence.
   - `UNCLEAR` items must include an `uncertainty_reason`.
   - `MISSING` items must not fabricate a `source_excerpt`.
   - AI Deliverable Verification emits requirement-by-requirement rows (`PASS`, `NEEDS_REVIEW`, `MISSING`, `INCOMPLETE`) while keeping final approval strictly human-controlled.
3. **Fail-Closed Provider Factory (`backend/app/services/ai/factory.py`)**: Missing or invalid provider keys raise controlled errors instead of returning fabricated results.
4. **Latency Tuning**: Uses `thinking_budget=0`, cached schemas, loop-scoped warm HTTP client, parallel stages, and warmup pings.

---

## 4. Database, Migrations & Security Architecture

### Key Backend Route Groups (`backend/app/api/routes/`)
- `health.py`, `auth.py`, `analysis.py`, `copilot.py` — Health, session introspection, requirement analysis, and `BRIEF-AI` SSE co-pilot.
- `platform.py`, `collaboration.py` — Client projects, brief approvals, opportunities, direct accept RPC, project-scoped chat, private attachments, deliverables, AI deliverable verification, meetings, reviews, notifications, health monitor.
- `teams.py` — Freelancer collectives (`33` paths): creation, invitations, member consent, leadership transfer, internal tasks, private internal team chat/files, and separate Client ↔ Team Leader messaging.
- `certificates.py`, `trust.py`, `admin.py`, `calendar.py` — Certificate/trust verification APIs, DB-role-locked admin governance console, and `.ics` / optional Google Calendar OAuth integration.

### Ordered SQL Migrations (`docs/migrations/`)
1. `20261223_client_freelancer_platform.sql` — Core profiles, projects, briefs, documents, and initial RLS/storage.
2. `20261223_dual_login_opportunities.sql` — Dual portal opportunities & `profile-photos` bucket.
3. `20261223_fix_workflow_null_flag.sql` — Null-safe workflow flag patch.
4. `20261223_strict_role_workflow.sql` — Strict Client/Freelancer role isolation.
5. `20261224_complete_collaboration_platform.sql` — Collaboration tables, `project-attachments` bucket, notifications, reviews, meetings.
6. `20261224_round3_platform_upgrades.sql` — Admin audit logs, deliverable AI verification & submission revision columns, calendar metadata, FK indexes, role-escalation guard trigger.
7. `20261228_direct_accept_and_reminders_rpc.sql` — Atomic project acceptance & meeting reminder RPCs.
8. `20261229_freelancer_teams_system.sql` — Teams/collectives schema (12 RLS tables, 14 RPCs, Realtime, `team-internal-files` bucket).
9. `20261229_demo_workspace_isolation.sql` — Hard `AS RESTRICTIVE` demo firewall (`demo_iso_*`) separating Public Demo accounts from real-user data, RPC guards, and `[DEMO]` seed data.

*(Note: Production also carries `AS RESTRICTIVE` demo isolation policies on Round 3 execution tables applied during live deployment.)*

### Private Storage Buckets
| Bucket | Access Model | Purpose |
| --- | --- | --- |
| `certificates` | Private (owner/admin RLS, 5 MB PDF/PNG/JPEG) | Backend certificate upload & review storage |
| `project-documents` | Private (10 MB PDF/PNG/JPEG/TXT/MD) | Client brief attachments |
| `profile-photos` | Private (owner RLS, 2 MB PNG/JPEG/WEBP) | User avatars |
| `project-attachments` | Private (10 MB, project participant RLS) | Project-scoped chat & deliverable files |
| `team-internal-files` | Private (active team member RLS, zero client access) | Internal collective workspace files |

### Key Security Invariants
- **No `SUPABASE_SERVICE_ROLE_KEY` required on Render**: Cross-user atomic workflows execute through caller-JWT `SECURITY DEFINER` RPCs with explicit `auth.uid()` checks, locked `search_path = ''`, and `anon` revoked.
- **No secret leakage**: Backend secrets (`GEMINI_API_KEY`, `OPENAI_API_KEY`, calendar secrets) stay strictly server-side; `DEMO_*` credentials live only in Vercel sensitive server env vars.
- **Demo Account Guard**: Demo UUIDs are blocked (`403`) from `/admin` APIs and external Google Calendar OAuth flows, and firewalled from real-user rows via Postgres `AS RESTRICTIVE` RLS policies.

---

## 5. Intentional Product Scope Decisions

- **Legacy Milestones, Disputes & Standalone Execution Page**: Disconnected from the active frontend and OpenAPI surface (`0` active `/milestone`, `/dispute`, or `/execution` endpoints) to simplify the product around project briefs, AI Health Monitor, Work Planner, Team Internal Tasks, and Deliverable Verification.
- **Freelancer Certificate Upload UI**: Backend endpoints (`/api/v1/certificates/*`, `/api/v1/trust/*`, `/api/v1/admin/*`) are live and verified; the Freelancer Certificate Verification UI entry was intentionally streamlined out of the profile/sidebar/signup flow for simpler onboarding.
- **Google Calendar Live OAuth**: Optional and gated on owner Google Cloud OAuth credentials; universal `.ics` downloads and one-click *Add to Google Calendar* links work immediately.

---

## 6. Deployment Topology

- **Frontend (Vercel)**: Builds `frontend/` on pushes to `main` (`https://briefready-lime.vercel.app`). Houses dynamic SSR auth proxy (`frontend/proxy.js`) and `/api/demo-auth`.
- **Backend (Render)**: Runs `uvicorn app.main:app` (`https://briefready-api-bi2w.onrender.com`) with explicit `CORS_ALLOWED_ORIGINS` and server-side AI/Supabase config.
- **Database, Auth, Storage & Realtime (Supabase)**: Managed PostgreSQL 17 instance (`ap-south-1`).
- **Verification**: `101` backend pytest tests, `50` frontend Node unit/security tests, Next.js production build, and live demo Client ↔ Freelancer end-to-end checks.
