# BriefReady — Phase 4.3A Supabase Inspection & Readiness Report

> **Phase Scope:** Inspection and preparation **only**. No Supabase connection was made, no SQL was executed, no tables/policies/triggers were modified, no environment files were changed, and no secrets were printed.
> **Approved SQL Candidate Reviewed:** [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql) (`1,300` lines, `56,436` bytes)

---

## 1. Executive Summary

BriefReady is **not yet connected to a live Supabase project**. All local Supabase environment variables are still template placeholders, the frontend `.env.local` has no Supabase variables yet, no Supabase/PostgreSQL client packages or CLI tools are installed locally, and the Antigravity Supabase MCP plugin is not signed in.

Consequently:
- **Local configuration & SQL design inspection:** **Completed**
- **Live Supabase database, PostgreSQL version, Auth, Data API & conflict inspection:** **NOT VERIFIED — blocked pending Supabase credentials / plugin sign-in**
- **Phase 4.3B SQL execution readiness:** **HOLD (Not Yet Ready to Execute)** until a real Supabase project is connected, the read-only preflight queries pass, and the newly identified `service_role` explicit-grant gap (below) is evaluated.

---

## 2. Environment & Configuration Inspection (Phase 4.3A)

*Values of API keys, passwords, tokens, and connection strings were never printed or recorded.*

### 2.1 Backend Environment (`backend/.env` vs `backend/.env.example`)

| Variable | Status in `backend/.env` | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | **Placeholder** (`len=36`) | Template `https://your-project-ref.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | **Placeholder** (`len=29`) | Template string |
| `SUPABASE_SERVICE_ROLE_KEY` | **Placeholder** (`len=30`) | Template string |
| `SUPABASE_DB_URL` | **Placeholder** (`len=81`) | Template `postgresql://postgres:your-password@db.your-project-ref.supabase.co:5432/postgres` |
| `AI_PROVIDER` / `GEMINI_API_KEY` / `GEMINI_MODEL` | **Configured (untouched)** | Gemini Phase 3 config preserved; value redacted |
| `CORS_ALLOWED_ORIGINS` / `CORS_ALLOW_CREDENTIALS` | **Set** | Phase 1–3 local dev config preserved |

### 2.2 Frontend Environment (`frontend/.env.local` vs `frontend/.env.example`)

| Variable | Status in `frontend/.env.local` | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | **Set** (non-placeholder, `len=21`) | Points to FastAPI backend |
| `NEXT_PUBLIC_API_TIMEOUT_MS` | **Set** (non-placeholder, `len=4`) | Existing Phase 1–3 config |
| `NEXT_PUBLIC_ANALYSIS_TIMEOUT_MS` | **Missing in `.env.local`** | Present in `frontend/.env.example` (minor) |
| `NEXT_PUBLIC_SUPABASE_URL` | **Not present** | Required in Phase 4.4 when frontend Auth is wired |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Not present** | Required in Phase 4.4 (publishable key only — never secret/service-role) |

### 2.3 Application & Security Boundary Inspection

- [config.py](file:///c:/Users/user/Downloads/BRIEF%20READY/backend/app/core/config.py): `is_supabase_configured` returns `False` because all Supabase values match `_PLACEHOLDER_MARKERS`. *(Phase 4.4 note `F-21`: split into auth/admin/db properties.)*
- [supabase.py](file:///c:/Users/user/Downloads/BRIEF%20READY/backend/app/db/supabase.py): Stub manager only (`status()` returns `"unconfigured"`, `get_client()` raises `DatabaseNotConfiguredError`). `PLANNED_ENTITIES` still lists conceptual Phase 1 names (`users`, `project_requests`, `confirmed_requirements`, `unclear_requirements`, `missing_requirements`) instead of the approved 7 tables.
- `.gitignore`: Correctly excludes `.env` and `.env.*` while preserving `.env.example` and `*/.env.example`.
- Git repository: **Not initialized** (no `.git` directory in workspace root).
- Existing `supabase/` CLI directory or `config.toml`: **None** — this project currently uses imperative SQL proposals under `docs/`.

### 2.4 Local Tooling & Dependencies

| Component | Status | Detail |
| --- | --- | --- |
| `supabase` CLI | Not installed | Not in `PATH` |
| `psql` / `pg_dump` / `docker` | Not installed | Not in `PATH` |
| Supabase Python SDK (`supabase`, `psycopg`, `PyJWT`) | Not installed | Absent from `backend/requirements.txt` and `backend/.venv` |
| Supabase JS SDK (`@supabase/supabase-js`, `@supabase/ssr`) | Not installed | Absent from `frontend/package.json` |
| Antigravity `supabase` plugin MCP (`supabase_mcp`) | **Needs sign-in** | Listed by `list_plugin_accounts` as awaiting user sign-in |

---

## 3. Live Supabase Account & Project Inspection (Updated After MCP Sign-In)

Connected via `supabase_mcp` (read-only metadata inspection only — **no** project created, restored, paused, modified, or queried via SQL):

- **Organization:** `Aadav` (`fmlvhqycmjdeswofwtte`)
- **Projects found (`2`, both `INACTIVE` / paused; neither is named BriefReady):**

| Project Name | Ref / ID | Region | Status | PostgreSQL Version | Created (UTC) |
| --- | --- | --- | --- | --- | --- |
| `Aadav721's Project` | `cthbojhagwjdwzeqpfov` | `eu-central-1` | `INACTIVE` (paused) | **PostgreSQL `17.11.0.011`** (`ga`) | `2026-11-03` |
| `alpha-sos` | `exrbvmfojtymybvwjikn` | `ap-south-1` | `INACTIVE` (paused) | **PostgreSQL `17.12.0.000`** (`ga`) | `2026-11-19` |

**Key live findings:**
- **PostgreSQL 17 confirmed** on both existing projects (and on any newly created Supabase project) — **compatible** with `v2.sql`'s PostgreSQL 15+ requirement (`ON DELETE SET NULL (<col>)`, `gen_random_uuid()`, `array_append`).
- **2026 Data API breaking change CONFIRMED relevant:** Both projects were created in **November 2026** (after the May 30 default / October 30, 2026 global enforcement). Any newly created project will also have automatic Data API exposure disabled by default — confirming that **explicit `GRANT ... TO service_role` statements will be required** if FastAPI (Phase 4.5) writes via the Data API rather than direct `SUPABASE_DB_URL` Postgres.
- **Database contents, Auth settings, Data API toggle, `auth.users` count, and existing conflicts:** **STILL NOT VERIFIED** because both projects are `INACTIVE` (paused) and no dedicated BriefReady project has been selected or created yet. Do **not** restore or alter `Aadav721's Project` or `alpha-sos` without explicit user instruction.

---

## 4. Compatibility & Security Review of `phase4_schema_design_final_candidate_v2.sql`

### 4.1 New Important Platform Finding — Explicit `service_role` Grants (Supabase 2026 Breaking Change)

Per Supabase's 2026 changelog update ("Tables not exposed to Data and GraphQL API automatically"; default opt-out from **May 30, 2026**, enforced globally on existing projects on **October 30, 2026**):

- Newly created tables in `public` **no longer automatically grant privileges to `anon`, `authenticated`, or `service_role`**.
- [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql) explicitly grants minimum privileges to `authenticated` and revokes `public, anon, authenticated`, **but relies on an outdated comment assuming `service_role` retains platform-managed default grants**.
- **Impact:** If the target Supabase project has `Automatically expose new tables` disabled (default on modern projects), FastAPI backend writes using `supabase-py` + `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret_*`) will fail with **`42501 permission denied for table`** unless explicit `GRANT ... TO service_role` statements are applied (or FastAPI writes exclusively over a direct `postgres` DB connection pool via `SUPABASE_DB_URL`).
- **Action:** Check `has_table_privilege('service_role', ...)` during Phase 4.3B preflight. If absent and FastAPI will use the Data API, apply minimal explicit `service_role` grants (e.g., `SELECT` on `profiles`; `SELECT, INSERT` on `analysis_history` — omit `UPDATE` for extra immutability; `SELECT, INSERT, UPDATE, DELETE` on `projects`, `project_briefs`, `requirements`, `deliverables`, `clarification_questions`). Do **not** alter `v2.sql` silently without approval.

### 4.2 Fresh Database vs Existing Database Safety

- **Fresh database (empty `public` schema, no `private` schema):** `v2.sql` is **safe and fully transactional** (no `CREATE INDEX CONCURRENTLY`, no `VACUUM`, no `ALTER SYSTEM`). Wrapping it in `BEGIN; ... COMMIT;` ensures atomic rollback on any failure.
- **Existing database (occupied `public` or `private` schema):**
  - `CREATE TABLE IF NOT EXISTS` does **not** upgrade columns or `CHECK` constraints on pre-existing tables with colliding names.
  - `CREATE OR REPLACE FUNCTION`, `DROP TRIGGER IF EXISTS`, `DROP POLICY IF EXISTS`, and `REVOKE ALL` **will overwrite** existing objects sharing the same names and reset grants on colliding tables.
  - `INSERT INTO public.profiles ... SELECT ... FROM auth.users ON CONFLICT (id) DO NOTHING` safely backfills pre-existing users without modifying `auth.users`.
  - **Rule:** Never run `v2.sql` against an occupied database without first running conflict detection queries and reviewing any collisions.

### 4.3 Phase 4.3C Safety Verification Matrix

| Verification Item | Static / Design Check (`pglast` v8.9) | Live Supabase Check |
| --- | --- | --- |
| All 7 intended `public` tables (`profiles`, `projects`, `analysis_history`, `project_briefs`, `requirements`, `deliverables`, `clarification_questions`) | **PASS** — defined with UUID PKs & constraints | **PENDING** |
| `private` schema & 15 functions (`search_path = ''`, only `handle_new_user` is `SECURITY DEFINER`, `0` cross-function `private.*` calls in `SECURITY INVOKER`) | **PASS** — syntax/AST verified | **PENDING** |
| Foreign keys, composite `(project_id, user_id)` ownership FKs & 5 PG 15+ `ON DELETE SET NULL (<col>)` clauses | **PASS** — syntax/AST verified | **PENDING** |
| RLS enabled on `7/7` tables; `23/23` policies strictly `TO authenticated`, `(select auth.uid())` cached, `USING` + `WITH CHECK` on all `UPDATE`s | **PASS** — static verified | **PENDING** (2-user live test) |
| `REVOKE ALL ... FROM public, anon, authenticated` + column-level `GRANT`s (`projects.status` excluded from `INSERT`; `origin`/`analysis_id` excluded; `analysis_history` `SELECT`-only for `authenticated`) | **PASS** — static verified | **PENDING** (+ **`service_role` grant check flagged above**) |
| `auth.users` signup trigger (`trg_auth_users_create_profile`) & `avatar_url` / `display_name` sanitizers | **PASS** — `AEXPR_NULLIF` & regex parity verified | **PENDING** (`supabase_auth_admin` execution + regex runtime check) |
| AI provenance protection (`F-32` JSONB guard, `F-33a` auto-downgrade triggers, `F-33b` `status='analyzed'` guard, `analysis_history` immutability) | **PASS** — static verified | **PENDING** (live PostgREST attack-simulation tests) |
| Ownership isolation (`user_id` immutable, `project_id` immutable, composite FKs) | **PASS** — static verified | **PENDING** (cross-user JWT test) |
| PostgreSQL 15+ version compatibility | **PASS** — PG 15+ compatible features only (`gen_random_uuid()`, `array_append`, column-list `ON DELETE SET NULL`) | **PENDING** (`SELECT version();` on target project) |

---

## 5. Required Manual Actions Before Phase 4.3B Execution

1. **Create or select a dedicated Supabase project** (ideally a dev/staging project first, separate from any future production DB) running **PostgreSQL 15+** (default is PG 17).
2. **Connect access securely** via one of:
   - Signing in to the Antigravity **Supabase plugin** (`supabase_mcp`) — recommended for safe read-only preflight inspection and running Supabase Advisors without pasting passwords into chat; **or**
   - Running the read-only preflight queries yourself in the **Supabase Dashboard → SQL Editor** and sharing only non-secret outputs (table/policy/trigger names and PG version).
3. **Never paste** `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, database passwords, or classic Personal Access Tokens into chat, docs, or Git.
4. **Confirm Dashboard settings**:
   - Auth enabled (Email/Password; Google OAuth deferred to Phase 4.4 with strict redirect URL allowlist).
   - Note whether **Integrations → Data API → Automatically expose new tables** is enabled or disabled.
   - Verify whether any tables/data already exist in `public` or `private`.
5. **Decide on `service_role` grants** if FastAPI (Phase 4.5) will write analysis runs via the Supabase Data API instead of direct `SUPABASE_DB_URL` Postgres connection.
6. *(Optional best practice)* Initialize Git and commit the Phase 3 + Phase 4.2 baseline (verifying `.env` and `.env.local` are ignored) before beginning Phase 4.3B/4.4.

---

## 6. Readiness Conclusion

- **Can Phase 4.3B migration execution safely proceed right now?** **NO — pending live target inspection.**
- **Why:** No Supabase project is currently linked or accessible, so PostgreSQL version, existing object conflicts, Auth/Data API settings, and `service_role` default grants could not be verified live. Once the manual actions above are completed and the read-only preflight checklist in [phase4_3_migration_checklist.md](phase4_3_migration_checklist.md) returns clean (no unexpected conflicts, PG 15+), Phase 4.3B execution can safely be approved.
