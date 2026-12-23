# BriefReady — Phase 4.2 Database & Authentication Architecture

> **Status**: Architecture & schema **proposal only**. No dependencies installed, no Supabase project connected, and no SQL executed. Proposed migration: [phase4_schema_design.sql](phase4_schema_design.sql).

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "auto-created by trigger"
  AUTH_USERS ||--o{ PROJECTS : "owns (user_id)"
  PROJECTS ||--o| PROJECT_BRIEFS : "has 1 editable brief"
  PROJECTS ||--o{ ANALYSIS_HISTORY : "logs every AI run"
  PROJECTS ||--o{ REQUIREMENTS : "CONFIRMED / UNCLEAR / MISSING"
  PROJECTS ||--o{ DELIVERABLES : "tracks checklist"
  PROJECTS ||--o{ CLARIFICATION_QUESTIONS : "prioritised follow-ups"
  ANALYSIS_HISTORY ||--o| PROJECT_BRIEFS : "source_analysis_id (optional)"
  ANALYSIS_HISTORY ||--o{ REQUIREMENTS : "analysis_id (optional)"
  ANALYSIS_HISTORY ||--o{ DELIVERABLES : "analysis_id (optional)"
  ANALYSIS_HISTORY ||--o{ CLARIFICATION_QUESTIONS : "analysis_id (optional)"
```

### Key Integrity Pattern: Composite Ownership Foreign Keys
`public.projects` defines `UNIQUE (id, user_id)`, and every child table (`analysis_history`, `project_briefs`, `requirements`, `deliverables`, `clarification_questions`) declares:

```sql
FOREIGN KEY (project_id, user_id)
  REFERENCES public.projects (id, user_id)
  ON DELETE CASCADE
```

`analysis_history` additionally defines `UNIQUE (id, project_id, user_id)` so optional `analysis_id` / `latest_analysis_id` / `source_analysis_id` links use `ON DELETE SET NULL (<col>)` (PostgreSQL 15+). This guarantees at the database layer that **no child row or analysis pointer can ever attach to another user's project**, even if application code has a bug.

---

## 2. Table Structures & Phase 3 Field Mapping

| Table | Role | Key Fields & Constraints | Phase 3 Mapping |
| --- | --- | --- | --- |
| `public.profiles` | 1-to-1 extension of `auth.users` | `id` PK/FK → `auth.users`, `display_name` (1–120), `avatar_url` (HTTP/S only), `created_at`, `updated_at` | Avoids duplicating `email` in `public` (canonical in `auth.users`). Authorization never reads `profiles` or `user_metadata`. |
| `public.projects` | Root user-owned project | `id` UUID, `user_id` FK → `auth.users`, `title` (2–200), `original_request` (10–20,000), `context_notes` (≤5,000), `project_summary` (≤4,000), `status` (`draft`/`analyzed`/`archived`), `is_ai_generated`, `latest_analysis_id`, `last_analyzed_at`, `created_at`, `updated_at` | `ProjectRequestInput`, `ProjectBriefOutput.project_title`, `project_summary`, `original_request`, Dashboard Recent Projects |
| `public.analysis_history` | Append-only audit log of every live AI run | `id`, `project_id`, `user_id`, `run_number` (`UNIQUE (project_id, run_number)`), `original_request_snapshot`, `project_title_snapshot`, `project_summary_snapshot`, `provider`, `model`, `prompt_version`, `excerpt_validation_passed`, `regeneration_attempted`, `warnings` (JSONB array), `brief_snapshot` (JSONB object), `analysis_snapshot` (JSONB object), `duration_ms`, `created_at` | Full `AnalysisMetadata` + immutable snapshot of each AI run |
| `public.project_briefs` | 1-to-1 editable brief per project | `id`, `project_id` UNIQUE, `user_id`, `source_analysis_id`, `overview`, `objective`, `target_audience`, `deadline`, `constraints`, `responsibilities` (all defaulting to `'To Be Confirmed'`), `scope`, `features`, `content_requirements`, `acceptance_criteria`, `pending_clarifications` (JSONB arrays), `is_ai_generated`, `created_at`, `updated_at` | Exact 1-to-1 match with `ProjectBriefDetails` and frontend `briefDraft` (`{ id, text, origin }` items) |
| `public.requirements` | Unified classified items | `id`, `project_id`, `user_id`, `analysis_id`, `classification` (`CONFIRMED`/`UNCLEAR`/`MISSING`), `requirement` (2–2,000), `source_excerpt`, `issue`, `reason`, `importance` (`high`/`medium`/`low`), `status_label` (`Confirmed`/`Unclear`/`To Be Confirmed`), `origin` (`ai`/`user`), `sort_order`, `created_at`, `updated_at` | `ConfirmedRequirement`, `UnclearRequirement`, `MissingRequirement` with DB-level anti-hallucination `CHECK` |
| `public.deliverables` | Interactive checklist | `id`, `project_id`, `user_id`, `analysis_id`, `title` (2–200), `description` (≤1,500), `status` (`pending`/`completed`), `origin` (`ai`/`user`), `sort_order`, `completed_at` (must be null unless completed), `created_at`, `updated_at` | `DeliverableItem` + frontend checklist completion state |
| `public.clarification_questions` | Prioritised follow-up questions | `id`, `project_id`, `user_id`, `analysis_id`, `question` (5–800), `priority` (`high`/`medium`/`low`), `related_requirement`, `rationale`, `origin` (`ai`/`user`), `sort_order`, `created_at`, `updated_at` | `ClarificationQuestion` + editable user-created questions |

### Anti-Hallucination Constraints Enforced in PostgreSQL
`requirements_classification_evidence_check` enforces at write time:
- **`CONFIRMED`**: non-blank `source_excerpt` required, `status_label = 'Confirmed'`.
- **`UNCLEAR`**: non-blank `source_excerpt` **and** `issue` (≥3 chars) required, `status_label = 'Unclear'`.
- **`MISSING`**: `source_excerpt IS NULL` **strictly**, `reason` (≥3 chars) required, `status_label = 'To Be Confirmed'`.

Exact substring verification (`source_excerpt in original_request`) stays enforced in `backend/app/services/ai/validator.py` before saving so subsequent edits to a project's live request text do not invalidate historical `CONFIRMED` rows.

### Note on Existing `PLANNED_ENTITIES`
Phase 1's stub in `backend/app/db/supabase.py` listed 7 entity names (`users`, `project_requests`, `project_briefs`, `confirmed_requirements`, `unclear_requirements`, `missing_requirements`, `clarification_questions`). This Phase 4.2 design consolidates the 3 requirement tables into a single normalized `requirements` table with strict `CHECK` constraints, delegates `users` to Supabase's `auth.users` + `public.profiles`, folds `project_requests` into `projects`, and adds `deliverables` + `analysis_history` to capture every Phase 3 field.

---

## 3. Row Level Security (RLS) & Privilege Design

- **RLS enabled** on all 7 tables in `public`.
- **Zero `anon` / `PUBLIC` access**: `REVOKE ALL ON TABLE ... FROM anon, public`.
- **Role-scoped policies**: Every policy specifies `TO authenticated` (never deprecated `auth.role()`).
- **Performance optimization**: Every predicate wraps `(select auth.uid())` so Postgres evaluates the user ID once per query instead of per row. All `user_id` and FK columns have explicit B-tree indexes.
- **No ownership reassignment**:
  - Every `INSERT` uses `WITH CHECK ((select auth.uid()) = user_id)`.
  - Every `UPDATE` uses both `USING ((select auth.uid()) = user_id)` and `WITH CHECK ((select auth.uid()) = user_id)`.
  - Defense-in-depth `BEFORE UPDATE` triggers (`private.prevent_owner_change`, `private.prevent_profile_id_change`) raise SQLSTATE `42501` if any update attempts to alter `user_id` or `profiles.id`.
- **Least-privilege table grants**:
  - `profiles`: `SELECT`, `UPDATE` only (inserted by `private.handle_new_user()` trigger on `auth.users`; deleted via cascade on `auth.users` deletion).
  - `analysis_history`: `SELECT`, `INSERT`, `DELETE` only — **no `UPDATE` grant or policy**, keeping audit metadata immutable.
  - `projects`, `project_briefs`, `requirements`, `deliverables`, `clarification_questions`: `SELECT`, `INSERT`, `UPDATE`, `DELETE`.
- **Privileged trigger schema**: All trigger helper functions live in the non-exposed `private` schema with `SET search_path = ''` and `EXECUTE` revoked from `PUBLIC`, `anon`, and `authenticated`.
- **Service-role isolation**: `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` remain **backend-only** (never in `NEXT_PUBLIC_*`). Even when present on the server, normal user CRUD endpoints should forward the caller's verified JWT so Postgres RLS enforces isolation in depth.

---

## 4. Authentication Architecture

```mermaid
sequenceDiagram
  actor User
  participant Browser as Next.js (Client + SSR)
  participant SupaAuth as Supabase Auth
  participant API as FastAPI Backend
  participant DB as Supabase Postgres (RLS)

  User->>Browser: Sign up / Sign in / Google OAuth
  Browser->>SupaAuth: supabase.auth (publishable key only)
  SupaAuth-->>Browser: Access JWT + Refresh token (cookies via @supabase/ssr)
  Browser->>API: Authorization: Bearer <access_jwt>
  API->>SupaAuth: Verify JWT signature (JWKS) + aud/iss/exp
  API->>DB: Query with caller's JWT (RLS enforced as authenticated)
  DB-->>API: Rows where user_id = auth.uid()
  API-->>Browser: Validated Pydantic response
```

### Planned Auth Flows
1. **Email/Password Registration**: `supabase.auth.signUp({ email, password, options: { emailRedirectTo } })`. Triggers `private.handle_new_user()` to insert the `profiles` row. Note: if email confirmation is enabled, no usable session is issued until confirmed.
2. **Email/Password Login**: `supabase.auth.signInWithPassword({ email, password })`. Clears any anonymous `sessionStorage` draft only after explicit prompt/import decision so drafts never leak between accounts.
3. **Google OAuth Login**: `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: "<origin>/auth/callback" } })` using PKCE flow. Next.js Route Handler `/auth/callback` calls `exchangeCodeForSession(code)`. Requires configuring Google OAuth client ID/secret in the Supabase dashboard and allowed redirect URLs.
4. **Email Confirmation**: Redirects to `/auth/callback` (verifies `token_hash`/PKCE code via Supabase Auth) and shows clear confirmed/expired states.
5. **Password Reset**: `resetPasswordForEmail(email, { redirectTo: "<origin>/auth/reset-password" })` → user arrives on reset page → `updateUser({ password })`.
6. **Logout**: `supabase.auth.signOut()` (revokes refresh session, clears SSR cookies) **plus** clears `briefready_phase3_session_v1` in `sessionStorage` so a subsequent user on the same browser never sees the prior user's draft.
7. **Session Refresh**: `@supabase/ssr` server/browser clients + Next.js request proxy (`proxy.ts` in Next.js 16) refreshes expiring tokens safely on every navigation; never trust `getSession()` alone for server authorization — validate via `getClaims()` / `getUser()`.
8. **FastAPI JWT Verification**:
   - Dedicated auth dependency `get_current_user(authorization)` in `backend/app/core/auth.py` (Phase 4.4).
   - Verifies Bearer token signature against Supabase's project JWKS endpoint (`{SUPABASE_URL}/auth/v1/.well-known/jwks.json`, cached with TTL) — checking `iss`, `aud="authenticated"`, `exp`, and `sub` (UUID).
   - Returns `AuthenticatedUser(id: UUID, email: str | None)`. Never falls back to decoding unverified JWT claims and never trusts `user_metadata` for authorization.
   - Because `CORS_ALLOW_CREDENTIALS` is currently `False`, Bearer tokens in the `Authorization` header work cleanly across `localhost:3000` → `127.0.0.1:8000` without widening CORS credentials.

---

## 5. Planned FastAPI CRUD API Architecture (Phase 4.5)

All routes under `/api/v1/projects` require a valid Supabase Bearer JWT (`Depends(get_current_user)`). `GET /health` remains public.

| Method & Path | Purpose | Ownership / Validation |
| --- | --- | --- |
| `GET /health` | Liveness check (existing) | Public; exact contract preserved |
| `POST /api/v1/analysis` | Run Gemini/OpenAI analysis (existing) | Keep backward-compatible; optionally require auth (recommended before public deploy to protect free-tier quota) and optionally accept `project_id` to persist run into `analysis_history` + child tables atomically |
| `GET /api/v1/projects` | List authenticated user's projects (`limit`, `cursor`/`offset`, `status`) | RLS + `user_id = current_user.id`; returns title, status, counts, `last_analyzed_at`, `updated_at` |
| `POST /api/v1/projects` | Create project (optionally saving a live `analysisResult` + `briefDraft` in one transaction/RPC) | Pydantic validated; sets `user_id = current_user.id` server-side |
| `GET /api/v1/projects/{project_id}` | Fetch project + `project_brief` + `requirements` + `deliverables` + `clarification_questions` + latest metadata | RLS; returns `404` if missing or owned by another user |
| `PATCH /api/v1/projects/{project_id}` | Update `title`, `original_request`, `context_notes`, `status` | Cannot modify `user_id` |
| `DELETE /api/v1/projects/{project_id}` | Delete project (cascades all child tables) | RLS; returns `204` |
| `PUT /api/v1/projects/{project_id}/brief` | Save editable `project_briefs` fields | Enforces `'To Be Confirmed'` fallback for blank scalar fields |
| `POST / PATCH / DELETE /api/v1/projects/{project_id}/requirements[/{id}]` | CRUD for requirements | Enforces evidence rules matching DB `CHECK` constraints |
| `POST / PATCH / DELETE /api/v1/projects/{project_id}/deliverables[/{id}]` | CRUD + toggle completion (`completed_at`) | Tracks `origin` (`ai` / `user`) |
| `POST / PATCH / DELETE /api/v1/projects/{project_id}/questions[/{id}]` | CRUD for clarification questions | Tracks `priority` and `origin` |
| `GET /api/v1/projects/{project_id}/analyses` | List immutable `analysis_history` runs | Read-only; ordered by `run_number desc` |

> **Atomicity recommendation**: When saving a complete AI analysis into `projects` + `analysis_history` + `project_briefs` + `requirements` + `deliverables` + `clarification_questions`, prefer a single Postgres transaction (via SQLAlchemy/psycopg pool or a `private`/restricted RPC function checked with `auth.uid()`) instead of 6 separate non-atomic PostgREST HTTP calls, so partial failures never leave corrupt half-saved projects.

---

## 6. Potential Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| **Partial multi-table writes on save** | Use a Postgres transaction or atomic RPC when persisting a full AI analysis result across tables. |
| **Re-running analysis overwrites user edits** | Keep `analysis_history` immutable, and on re-analysis let the user choose whether to replace/merge AI-origin rows while preserving `origin = 'user'` items. |
| **Deleting a user invalidates tokens slowly** | Supabase access tokens stay valid until expiry after user deletion; keep JWT expiry short (default 1h) and check `auth.sessions` for sensitive operations if needed. |
| **Cross-account `sessionStorage` draft leak** | Clear `briefready_phase3_session_v1` on logout and verify account match before restoring unsaved drafts. |
| **Gemini Free Tier privacy** | Warn users before saving real client briefs if `AI_PROVIDER=gemini` runs on Google's Free Tier (prompts/outputs may be used to improve Google products). |
| **Unprotected AI endpoint quota abuse** | Require Supabase JWT on `POST /api/v1/analysis` once Phase 4.4 auth is live, plus per-user rate limiting (Phase 5). |
| **PostgREST Data API exposure settings** | Newer Supabase projects may not auto-expose new tables — explicit `GRANT` statements to `authenticated` + `REVOKE` from `anon, public` are included in the SQL proposal. |
| **JWKS key rotation / algorithm drift** | Verify JWTs with asymmetric JWKS (ES256/RS256) rather than hardcoding legacy HS256 shared secrets, with cache-refresh on unknown `kid`. |
| **No Git repo yet** | Initialize Git and commit the verified Phase 3 baseline before applying migrations in Phase 4.3. |
| **Connection pooling limits** | If FastAPI connects directly via `SUPABASE_DB_URL`, use Supabase's transaction/session pooler URL (port `6543` with prepared statements disabled for transaction mode) and keep pool sizes conservative. |

---

## 7. Recommended Implementation Sequence

1. **Pre-flight**: Initialize Git (`git init`) and commit the Phase 3 baseline so every Phase 4 change is reversible (backup already exists outside the repo).
2. **Phase 4.3 — Supabase Project & Migration**: Create/link the Supabase project, populate real `SUPABASE_*` vars locally (`backend/.env` and publishable-only `frontend/.env.local`), review/apply [phase4_schema_design.sql](phase4_schema_design.sql), and run Supabase security/performance advisors.
3. **Phase 4.4 — Auth Foundation**: Install pinned `@supabase/supabase-js` + `@supabase/ssr` (frontend) and JWT verification + Supabase client deps (backend); implement sign-up/sign-in/Google OAuth/reset/logout, `/auth/callback`, `proxy.ts` refresh, and FastAPI `get_current_user` dependency.
4. **Phase 4.5 — Persistence & CRUD API**: Build repository/service layer under `backend/app/db/` and `/api/v1/projects` routes with atomic analysis save + unit/ownership tests.
5. **Phase 4.6 — Frontend Wiring**: Replace `AuthInfoModal` placeholder with real auth routes, wire `/dashboard` Recent Projects to live API, wire save/load/delete/auto-save across `/create`, `/analysis`, `/brief`, handle `sessionStorage` cleanup on logout, and update stale Phase 2 status labels.
6. **Phase 4.7 — Verification & Cross-User RLS Audit**: Run automated tests, verify User A cannot read/update/delete User B's rows via **both** FastAPI and direct PostgREST with User A's JWT, run `npm.cmd run build`, and verify all flows in browser.
