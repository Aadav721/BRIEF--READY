# BriefReady

**AI-Powered Project Requirement Analysis**

> "Turn unclear project requests into clear, actionable project briefs."

## 1. Project Introduction

BriefReady is an AI-powered web application built for freelancers and small development teams who receive vague, incomplete, or ambiguous project requests over email and chat. It transforms raw client requests into structured, editable project briefs so misunderstandings are caught before development begins.

## 2. Project Objective

BriefReady strictly separates every project detail into three categories:

1. **CONFIRMED** — Explicitly provided by the client (must be backed by a verbatim excerpt).
2. **UNCLEAR** — Mentioned by the client but vague, ambiguous, or needing clarification.
3. **MISSING** — Important project information omitted from the original request.

BriefReady **never** presents assumptions or AI-generated guesses as confirmed client requirements.

## 3. Features Planned

- Paste raw client requests (emails, chat messages, notes).
- AI-powered requirement extraction and `CONFIRMED` / `UNCLEAR` / `MISSING` classification.
- Structured, editable project brief generation.
- Deliverables checklist generation.
- Prioritized clarification questions to send back to the client.
- Persistent user accounts and project brief history via Supabase/PostgreSQL.

> **Current Phase**: **Phase 1 — Initialization**. Only the project structure, configuration boundaries, Next.js initialization screen, FastAPI `/health` endpoint, documentation, and Phase 1 tests are implemented. The AI engine and Supabase connection are intentionally prepared but **not connected** yet.

## 4. Technology Stack

- **Frontend**: Next.js (App Router), React, JavaScript, HTML5, CSS3
- **Backend**: Python 3.13 (64-bit recommended), FastAPI, Pydantic v2, Uvicorn
- **AI Layer (Phase 3)**: Configurable LLM provider behind `RequirementAnalysisProvider`
- **Database (Phase 4)**: Supabase / PostgreSQL
- **Testing**: `pytest` + `httpx` (FastAPI `TestClient`)
- **Planned Hosting (Phase 6)**: Vercel (frontend), Python hosting platform (backend), Supabase (database)

## 5. Project Folder Structure

```text
BRIEF READY/
├── frontend/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.js
│   │   └── page.js
│   ├── components/
│   │   ├── common/
│   │   │   └── StatusBadge.js
│   │   ├── dashboard/
│   │   │   └── BackendStatusCard.js
│   │   └── layout/
│   │       └── AppShell.js
│   ├── lib/
│   │   └── api.js
│   ├── public/
│   │   └── .gitkeep
│   ├── .env.example
│   ├── jsconfig.json
│   ├── next.config.mjs
│   └── package.json
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   └── routes/
│   │   │       └── health.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   └── logging_config.py
│   │   ├── db/
│   │   │   └── supabase.py
│   │   ├── schemas/
│   │   │   ├── brief.py
│   │   │   └── health.py
│   │   ├── services/
│   │   │   └── ai/
│   │   │       ├── base.py
│   │   │       ├── factory.py
│   │   │       └── prompt_templates.py
│   │   └── main.py
│   ├── tests/
│   │   └── test_health.py
│   ├── .env.example
│   ├── pytest.ini
│   └── requirements.txt
├── docs/
│   └── architecture.md
├── .gitignore
└── README.md
```

## 6. Installation Instructions (Windows PowerShell)

### Prerequisites

- **Python 3.13 (64-bit)** via the Windows `py` launcher (`py -3.13`)
- **Node.js LTS (20+ or 22+)** and `npm` (required to install, run, and build `frontend/`)
- **Git** (optional for local development, required for version control / GitHub)

### Backend Setup

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

> If PowerShell blocks script activation, you can invoke the virtual environment directly without changing execution policy:
> `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`

### Frontend Setup

```powershell
cd frontend
npm install
```

## 7. Environment Variable Setup

Copy the example templates and adjust values only when needed. Never commit `.env` or `.env.local`.

```powershell
# Backend (optional for Phase 1; defaults work locally without AI/Supabase keys)
Copy-Item backend\.env.example backend\.env

# Frontend (required so Next.js knows the FastAPI URL)
Copy-Item frontend\.env.example frontend\.env.local
```

### Frontend Variables (`frontend/.env.local`)

| Variable | Purpose | Phase |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | FastAPI backend origin (e.g. `http://127.0.0.1:8000`) | Phase 1 |
| `NEXT_PUBLIC_API_TIMEOUT_MS` | Request timeout in milliseconds (default `5000`) | Phase 1 |
| `NEXT_PUBLIC_SUPABASE_URL` | Planned Supabase project URL (commented placeholder) | Phase 4 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Planned public Supabase publishable key (never `service_role`) | Phase 4 |

### Backend Variables (`backend/.env`)

| Variable | Purpose | Phase |
| --- | --- | --- |
| `APP_NAME`, `APP_ENV`, `APP_VERSION`, `HOST`, `PORT`, `LOG_LEVEL` | Core runtime configuration | Phase 1 |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed frontend origins | Phase 1 |
| `CORS_ALLOW_CREDENTIALS` | Boolean (`false` by default in Phase 1) | Phase 1 |
| `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_API_BASE_URL`, `AI_TIMEOUT_SECONDS` | Server-side AI configuration | Phase 3 |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` | Server-side Supabase configuration | Phase 4 |

## 8. Running the Backend (Windows PowerShell)

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Verify the health endpoint:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/health"
```

Expected response:

```json
{
  "status": "ok",
  "service": "briefready-api"
}
```

## 9. Running the Frontend (Windows PowerShell)

Start the Next.js development server in a second terminal:

```powershell
cd frontend
npm run dev
```

Open `http://localhost:3000`. The initialization screen checks `GET /health` against the running backend and reports `Connected`, `Connecting`, or `Backend unavailable`.

To test a production build:

```powershell
cd frontend
npm run build
npm run start
```

## 10. Testing Instructions

### Backend Automated Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
```

### Integration Check (Manual)

1. Start only the frontend → verify the status badge displays **Backend unavailable**.
2. Start the FastAPI backend on `http://127.0.0.1:8000` and click **Retry check** → verify the status badge updates to **Connected**.
3. Stop the backend and click **Retry check** → verify the status badge returns to **Backend unavailable** without throwing unhandled errors.

## 11. Development Roadmap

- **Phase 1 — Initialization** *(Current)*: Workspace inspection, folder architecture, Next.js initialization screen, FastAPI `/health`, API layer, AI/Supabase prep boundaries, security config, documentation, and Phase 1 tests.
- **Phase 2 — Professional UI Development**: Landing page, navigation, project input interface, analysis view, results dashboard, and editable project brief.
- **Phase 3 — AI Engine**: Prompt engineering, provider adapter integration, requirement extraction/classification, clarification question generation, and strict output validation.
- **Phase 4 — Database Integration**: Live Supabase connection, schema migrations with RLS, project persistence, and user data management.
- **Phase 5 — Complete Application**: End-to-end integration, full workflow polish, automated tests, error handling, and performance improvements.
- **Phase 6 — Deployment**: GitHub repository setup, Vercel frontend deployment, backend deployment, production Supabase configuration, and live smoke tests.

See [docs/architecture.md](docs/architecture.md) for detailed architecture and security boundaries.
