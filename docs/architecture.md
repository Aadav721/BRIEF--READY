# BriefReady Architecture Overview

This document describes how the BriefReady frontend, backend, AI analysis engine, and Supabase/PostgreSQL database are structured and how they will communicate as development progresses from Phase 1 through Phase 6.

## 1. High-Level System Architecture

```mermaid
flowchart LR
  User["Client / Freelancer Browser"] --> Frontend["Next.js App Router (Frontend)"]
  Frontend -->|"HTTPS REST (NEXT_PUBLIC_API_BASE_URL)"| Backend["FastAPI REST API (Backend)"]
  Backend -->|"Phase 3: Server-Side Only"| AI["Configurable LLM Provider"]
  Backend -->|"Phase 4: Service Role / DB Pool"| Supabase["Supabase / PostgreSQL"]
```

### Architectural Boundaries

| Layer | Technology | Responsibility | Current Status (Phase 1) |
| --- | --- | --- | --- |
| Frontend | Next.js (App Router), React, JavaScript, CSS3 | Presentation, responsive UI, centralized API calls (`lib/api.js`), live health status check | Initialized (files created; runtime depends on Node.js installation) |
| Backend | Python 3.13, FastAPI, Pydantic v2, Uvicorn | REST API, input/output validation, CORS, error safety, logging, orchestration | Initialized (`GET /health` active) |
| AI Engine | Configurable LLM provider (`RequirementAnalysisProvider`) | Prompt construction, requirement classification (`CONFIRMED`, `UNCLEAR`, `MISSING`), structured output validation | Prepared (interface, prompt template, schemas only — **not connected**) |
| Database | Supabase / PostgreSQL (`SupabaseClientManager`) | Persistent storage for users, requests, briefs, classified requirements, and clarification questions | Prepared (config & boundary only — **not connected**) |

## 2. Frontend ↔ Backend Communication

- **Single API Module**: All requests go through `frontend/lib/api.js` (`apiRequest` and `checkBackendHealth`). UI components never call `fetch` directly.
- **Environment-Driven Base URL**: `NEXT_PUBLIC_API_BASE_URL` supplies the FastAPI origin. No deployment URLs are hardcoded.
- **Failure Handling**: `apiRequest` handles missing config, network failures, non-2xx status codes, non-JSON responses, invalid JSON, and request timeouts via `AbortController` (`NEXT_PUBLIC_API_TIMEOUT_MS`).
- **Contract Verification**: `checkBackendHealth` verifies `payload.status === "ok"` and `payload.service === "briefready-api"` before reporting `Connected`.
- **CORS**: The backend (`backend/app/main.py`) allows only explicit origins from `CORS_ALLOWED_ORIGINS`. Wildcard `*` is rejected when credentials are enabled or in `production`.

## 3. Core AI Integrity Design (Phase 3 Plan)

BriefReady's core promise is that **assumptions or AI guesses are never presented as confirmed client requirements**.

That guarantee is enforced in three places:

1. **Prompt Rules (`backend/app/services/ai/prompt_templates.py`)**: Separates system instructions from untrusted `<client_request>` data (reducing prompt-injection risk) and instructs the model to quote verbatim excerpts for `CONFIRMED` items.
2. **Pydantic Output Validation (`backend/app/schemas/brief.py`)**:
   - `CONFIRMED` items **must** contain a non-empty `source_excerpt`.
   - `UNCLEAR` items **must** contain an `uncertainty_reason`.
   - `MISSING` items **must not** contain a `source_excerpt`.
   - `ProjectBriefOutput` verifies that every requirement sits in the list matching its `status`.
3. **Fail-Closed Factory (`backend/app/services/ai/factory.py`)**: When no real provider credentials are configured, `UnconfiguredAIProvider` raises `AIProviderNotConfiguredError`. No hardcoded or fabricated analysis results are ever returned.

### Provider Configurability

Future providers (`openai`, `anthropic`, `gemini`, `custom`) implement `RequirementAnalysisProvider` (`analyze_request(payload) -> ProjectBriefOutput`). Switching vendors only requires implementing/selecting an adapter and updating `AI_PROVIDER`, `AI_MODEL`, and `AI_API_KEY` on the server side.

## 4. Planned Database Schema (Phase 4 Plan)

No tables or live Supabase connections exist in Phase 1. When Phase 4 begins, the schema will support these seven entities:

```mermaid
erDiagram
  USERS ||--o{ PROJECT_REQUESTS : submits
  PROJECT_REQUESTS ||--o| PROJECT_BRIEFS : produces
  PROJECT_BRIEFS ||--o{ CONFIRMED_REQUIREMENTS : includes
  PROJECT_BRIEFS ||--o{ UNCLEAR_REQUIREMENTS : includes
  PROJECT_BRIEFS ||--o{ MISSING_REQUIREMENTS : includes
  PROJECT_BRIEFS ||--o{ CLARIFICATION_QUESTIONS : includes
```

Planned tables:
1. `users`
2. `project_requests`
3. `project_briefs`
4. `confirmed_requirements`
5. `unclear_requirements`
6. `missing_requirements`
7. `clarification_questions`

### Supabase Security Rules (Planned for Phase 4)

- Enable Row Level Security (RLS) on every table in the `public` schema, pairing `TO authenticated` with ownership predicates (never `auth.role()` or `user_metadata`).
- Use explicit `USING` and `WITH CHECK` clauses on `UPDATE` policies.
- Keep `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` strictly on the FastAPI backend. Never expose them in `NEXT_PUBLIC_*` variables.
- Prefer publishable keys for any browser-side Supabase usage and pin SDK versions in lockfiles.

## 5. Security Boundaries

- **Secrets Isolation**: `.env` and `.env.*` (except `.env.example`) are excluded via `.gitignore`. Only placeholder templates are committed.
- **No Secret Leakage**: Backend `SecretStr` fields are never logged or serialized. Startup logs record only configuration status (`not configured` / `configured`).
- **Safe Error Responses**: Global exception handlers return generic JSON messages on `500` and `422` responses without exposing stack traces.
- **Input Validation**: Incoming data is validated via Pydantic v2 (`min_length`, `max_length`, blank-text checks, strict enums).

## 6. Deployment Topology (Phase 6 Plan)

- **Frontend**: Vercel (sets `NEXT_PUBLIC_API_BASE_URL` to the deployed FastAPI URL).
- **Backend**: Compatible Python host (e.g., Render, Railway, or Fly.io) running `uvicorn app.main:app` with `CORS_ALLOWED_ORIGINS` locked to the deployed frontend domain and all AI/Supabase secrets stored server-side.
- **Database**: Supabase (managed PostgreSQL with RLS).
