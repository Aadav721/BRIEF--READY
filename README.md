# BriefReady

**AI-Powered Client–Freelancer Project Collaboration Platform**

> "From unclear requests into verified project delivery."

BriefReady transforms rough client emails, chat threads, and project ideas into structured, quote-verified project briefs — isolating verbatim **CONFIRMED** facts from **UNCLEAR** and **MISSING** gaps — then connects clients with individual freelancers or collaborative collectives through project-scoped chat, private file sharing, AI-assisted deliverable verification, and human-controlled approvals.

---

## Live Production Links

| Service | URL |
| --- | --- |
| **Live Web App (Vercel)** | https://briefready-lime.vercel.app |
| **Public Demo Access** | https://briefready-lime.vercel.app/login |
| **Backend API Health (Render)** | https://briefready-api-bi2w.onrender.com/health |
| **Backend OpenAPI Spec** | https://briefready-api-bi2w.onrender.com/openapi.json |
| **Public Source Repository** | https://github.com/Aadav721/BRIEF--READY |

> **Public Demo Login Mode:** Temporarily enabled via the centralized `DEMO_LOGIN_MODE` flag so anyone can click **Continue as Client** or **Continue as Freelancer** without registering. Demo sessions are independent, server-issued Supabase Auth cookie sessions strictly firewalled from real-user data via PostgreSQL `AS RESTRICTIVE` RLS policies. The full original authentication system (email/password, signup, email confirmation, OTP password reset, Google OAuth PKCE) remains preserved — see [docs/DEMO_LOGIN_MODE_RESTORATION.md](docs/DEMO_LOGIN_MODE_RESTORATION.md) to disable demo mode and restore standard auth.

---

## Core Features

### Public Landing & Unified `BRIEF-AI` Co-Pilot
- Cosmic 3D live WebGL landing page (`CosmicScene3D` + `CursorGlow`).
- Unified **BRIEF-AI** mounted on the homepage hero and top-right header of both portals: 7-stage SSE idea analysis with verbatim source-excerpt checking, numbered clarification wizard, editable plans, and Markdown export.
- Latency-tuned Gemini pipeline (`thinking_budget=0`, cached schemas, loop-scoped warm client, parallel stages, warmup ping).

### Client Workspace (`/client/*`, `/create`, `/freelancers`)
- **Sequential New Project flow (`/create`)**: `01 Project Information` → `02 Review & Edit` → `03 Structured Brief` (optional technical toggle weighted 90% core / 10% optional, open *Project’s Brief* Markdown preview) → `05 Save, Approve & Publish`. Workspace auto-clears after publishing while saved projects remain in **My Projects**.
- **My Projects (`/client/projects`)**: View/manage projects, lock brief editing once a freelancer is invited/assigned, approve or request revisions on submitted deliverables, review freelancer technical proposals, and launch **Chat with Freelancer** / **Chat with Team** slide-over drawers.
- **Deliverables, Verification & Timeline (`/client/deliverables`)**: **AI Verify Deliverable**, **Quick Check**, **Compare Submission Revisions**, requirement-by-requirement evidence tables (`PASS` / `NEEDS_REVIEW` / `MISSING` / `INCOMPLETE`), stored AI review history, and portfolio permission approvals. AI never auto-approves deliverables.
- **AI Cost Estimator (`/client/estimator`)**, **Find Freelancers (`/freelancers`)** & **AI Recommendations (`/client/recommendations`)**, **Find Teams (`/client/teams`)**, **Meetings (`/client/meetings`)**, **Reviews (`/client/reviews`)**, **Project History (`/client/history`)**, and **Client Profile (`/client/profile`)**.

### Freelancer Workspace (`/freelancer/*`)
- **Active Projects (`/freelancer/projects`)**: Filter open opportunities (skill, category, complexity, budget, duration), bookmark listings, inspect approved briefs, accept open projects directly (notifying the client atomically), track 0–99% progress, submit deliverables, propose optional technical details, and open project-specific **Chat**.
- **My Teams (`/freelancer/teams`)**: Create/manage freelancer collectives (not legally incorporated companies), invite/accept/decline members without exposing emails, atomic leadership transfer requiring target acceptance, safe archive/soft-delete, independent member consent on team projects, internal tasks, **strictly private Realtime internal team chat & attachments**, and separate Client ↔ Team Leader channel.
- **Project Assistant (`/freelancer/assistant`)**, **Work Planner (`/freelancer/planner`)** (with AI task suggestions), **Meetings**, **Portfolio Builder**, **Performance**, **Reviews**, **Project History**, and **My Profile**.

### Shared Collaboration & Security
- **Project-Specific Chat Drawer (`ProjectChatDrawer`)**: Replaces standalone sidebar *Messages & Files* links. Appears beside accepted/active/completed projects only; includes Realtime messaging, read receipts (`Sent` / `Read`), and private ≤10 MB file sharing via 60s signed URLs.
- **Top-Right Notification Bell Dropdown (`NotificationBellDropdown`)**: Single primary notification entry point with live unread badge, Realtime sync, mark read, mark all read, open-redirect-safe links, and full-history page links.
- **Meeting Scheduler & Reviews**: Templates, quick slots, dual timezones, conflict detection, one-click Google Calendar links, universal `.ics` export, reminders, star picker, category ratings, and rating distribution chart.
- **Admin Governance Console (`/admin`)**: Strictly role-locked to database `account_role = 'admin'`; zero public admin signup; demo accounts explicitly blocked.

### Transparent Feature Status Notes
- **Standalone Execution page & Milestone Management**: Intentionally simplified/removed after Round 2 usability review (legacy milestone/dispute routes return `404`/`405`). Core execution intelligence runs via the **AI Project Health Monitor**, **Work Planner**, **Project Assistant**, **Team Internal Tasks**, and deliverable approval workflow.
- **Certificate Verification UI**: Backend upload/OCR/hash/expiry/SSRF/trust endpoints (`/api/v1/certificates/*`, `/api/v1/trust/*`, `/api/v1/admin/*`) are live in OpenAPI; the Freelancer Certificate Verification UI entry was intentionally streamlined out of the profile/sidebar/signup wizard to keep onboarding simple.
- **Google Calendar Live OAuth**: Requires owner Google Cloud OAuth credentials; universal `.ics` export and one-click *Add to Google Calendar* links work out of the box.

---

## Architecture & Tech Stack

```text
Browser ──► Next.js 16.5.3 (React 19, Vercel)
              ├─ SSR Cookie Proxy (frontend/proxy.js)
              ├─ Server-only Demo Auth (/api/demo-auth)
              └─ Client/Freelancer/Admin Portals
                    │
                    ├──► FastAPI (Python 3.13, Render) ──► Google Gemini (gemini-3.1-flash-lite)
                    │      ├─ ES256/RS256 JWKS JWT Auth (zero service_role key required)
                    │      ├─ Pydantic v2 Strict Validation + Verbatim Excerpt Checking
                    │      └─ 126 OpenAPI Paths / 147 HTTP Handlers
                    │
                    └──► Supabase PostgreSQL 17 + Auth + Realtime + Private Storage
                           ├─ RLS enabled on all application/team/chat/notification tables
                           ├─ 8 AS RESTRICTIVE policies isolating Public Demo accounts
                           ├─ Least-privilege SECURITY DEFINER RPCs (anon revoked)
                           └─ 5 private buckets (60s–120s signed URLs only)
```

---

## Repository Structure

```text
BRIEF--READY/
├── frontend/
│   ├── app/
│   │   ├── api/demo-auth/route.js   # Server-only concurrent demo auth endpoint
│   │   ├── client/                  # Client dashboard, projects, deliverables, teams, etc.
│   │   ├── freelancer/              # Freelancer dashboard, projects, planner, teams, etc.
│   │   ├── admin/                   # Admin governance console (DB admin role only)
│   │   ├── create/                  # Sequential New Project workflow
│   │   ├── freelancers/             # Public/client talent discovery & comparison
│   │   ├── login/, signup/, auth/   # Demo toggle + preserved original Supabase Auth flows
│   │   └── page.js                  # Public Cosmic 3D landing page + BRIEF-AI Co-Pilot
│   ├── components/                  # Auth, brief, collaboration, copilot, layout, project, teams, visual
│   ├── lib/                         # API clients, demoMode flag, navigation, projectChat, Supabase SSR
│   ├── tests/                       # 50 Node unit & static security tests (node --test)
│   ├── proxy.js                     # SSR session refresh & demo-mode auth-route gating
│   └── .env.example
├── backend/
│   ├── app/
│   │   ├── api/routes/              # admin, analysis, auth, calendar, certificates, collaboration,
│   │   │                            # copilot, health, platform, teams, trust
│   │   ├── core/                    # config, JWKS auth + demo user guard, logging
│   │   ├── db/                      # Supabase REST client (caller-JWT scoped)
│   │   ├── schemas/                 # Strict Pydantic v2 request/response contracts
│   │   ├── services/ai/             # Gemini & OpenAI adapters, copilot, platform AI
│   │   └── main.py
│   ├── tests/                       # 101 pytest unit, auth, RBAC & isolation tests
│   ├── requirements.txt
│   └── .env.example
├── docs/
│   ├── DEMO_LOGIN_MODE_RESTORATION.md
│   └── migrations/                  # Ordered SQL migrations for Supabase PostgreSQL 17
└── README.md
```

---

## Local Setup (Clone & Run)

### Prerequisites
- **Python 3.13** (64-bit)
- **Node.js 20+** and **npm**
- A **Supabase PostgreSQL 17** project with Auth enabled
- A **Google Gemini API key** (for AI analysis, `BRIEF-AI`, cost estimates, deliverable checks)

### 1. Clone & Configure Environment Files

```bash
git clone https://github.com/Aadav721/BRIEF--READY.git
cd BRIEF--READY
```

Copy the example environment templates (never commit `.env` or `.env.local`):

**Windows PowerShell:**
```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

**macOS / Linux:**
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

#### Backend Variables (`backend/.env`)
| Variable | Purpose |
| --- | --- |
| `APP_ENV`, `HOST`, `PORT`, `LOG_LEVEL` | Runtime mode and server binding (default `127.0.0.1:8000`) |
| `CORS_ALLOWED_ORIGINS` | Allowed frontend origin(s), e.g. `http://localhost:3000` |
| `AI_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL` | Primary AI engine (`gemini`, `gemini-3.1-flash-lite`) — server-side only |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Optional alternative AI provider adapter |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Supabase project URL and publishable key |
| `SUPABASE_JWT_AUDIENCE`, `SUPABASE_JWT_ALGORITHMS` | JWT verification (`authenticated`, `ES256,RS256`) |
| `GOOGLE_CALENDAR_*`, `CALENDAR_TOKEN_ENCRYPTION_KEY` | Optional Google Calendar OAuth sync |

#### Frontend Variables (`frontend/.env.local`)
| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | FastAPI origin (e.g. `http://127.0.0.1:8000`) |
| `NEXT_PUBLIC_API_TIMEOUT_MS`, `NEXT_PUBLIC_ANALYSIS_TIMEOUT_MS` | API and AI analysis timeouts (ms) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public Supabase Auth settings (**never** `service_role`) |
| `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED` | `"true"` only after Google OAuth is configured in Supabase |
| `DEMO_LOGIN_MODE` | `"true"` enables one-click demo access; `"false"` restores full auth |
| `DEMO_CLIENT_EMAIL`, `DEMO_CLIENT_PASSWORD`, `DEMO_FREELANCER_EMAIL`, `DEMO_FREELANCER_PASSWORD` | Server-only demo credentials for `/api/demo-auth` (never `NEXT_PUBLIC_*`) |

### 2. Apply Supabase Migrations
In your Supabase SQL Editor (or via Supabase CLI), run the SQL files under `docs/migrations/` in chronological order:
1. Initial platform, collaboration, and RPC migrations (already applied on the live production project through `direct_accept_and_reminders_rpc`)
2. `docs/migrations/20261224_round3_platform_upgrades.sql` (Round 3 admin audit logs, deliverable AI verification columns, calendar integration metadata, FK indexes)
3. `docs/migrations/20261229_freelancer_teams_system.sql` (Freelancer Teams/Collectives, private `team-internal-files` bucket, 12 RLS tables, 14 RPCs)
4. `docs/migrations/20261229_demo_workspace_isolation.sql` (`AS RESTRICTIVE` demo RLS firewall, RPC guards, `[DEMO]` seed)

### 3. Start the Backend (FastAPI)

**Windows PowerShell:**
```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**macOS / Linux:**
```bash
cd backend
python3.13 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Health check: `http://127.0.0.1:8000/health` → `{"status":"ok","service":"briefready-api"}`

### 4. Start the Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## Testing & Verification

```bash
# Backend unit, auth, RBAC, AI validation & security tests (101 tests)
cd backend
./.venv/Scripts/python -m pytest   # Windows: .\.venv\Scripts\python.exe -m pytest

# Frontend unit & static security tests (50 tests)
cd frontend
node --test tests/*.test.mjs

# Production Next.js build
cd frontend
npm run build
```

---

## Additional Documentation
- [docs/DEMO_LOGIN_MODE_RESTORATION.md](docs/DEMO_LOGIN_MODE_RESTORATION.md) — Procedure to disable Public Demo Login Mode and restore full authentication.
- [docs/architecture.md](docs/architecture.md) — Core architecture and security boundaries.
