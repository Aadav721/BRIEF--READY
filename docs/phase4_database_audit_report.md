# BriefReady — Phase 4.2 Database Architecture & SQL Security Audit Report

> **Audit Scope**: Read-only technical review of [phase4_schema_design.sql](phase4_schema_design.sql), [phase4_schema_design_reviewed.sql](phase4_schema_design_reviewed.sql), [phase4_schema_design_final_candidate.sql](phase4_schema_design_final_candidate.sql), [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql), and [phase4_database_architecture.md](phase4_database_architecture.md) against PostgreSQL 15+, Supabase architecture/security practices, `backend/app/schemas/brief.py`, `backend/app/core/config.py`, `backend/app/db/supabase.py`, `frontend/components/providers/WorkspaceProvider.js`, and `frontend/lib/briefFormatter.js`.
> **Execution Status**: **Audit only.** No Supabase connection made, no SQL executed against Supabase, no dependencies added to `backend/.venv` or `frontend/`, and no application code or Gemini config modified. All three prior SQL files ([phase4_schema_design.sql](phase4_schema_design.sql), [phase4_schema_design_reviewed.sql](phase4_schema_design_reviewed.sql), and [phase4_schema_design_final_candidate.sql](phase4_schema_design_final_candidate.sql)) are preserved untouched; latest hardened proposal is saved separately as [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql).

---

## 1. Executive Summary

The original Phase 4.2 proposal establishes a **strong foundational architecture** — normalized 7-table design, UUID keys, composite ownership foreign keys `(project_id, user_id)`, PostgreSQL 15+ column-list `ON DELETE SET NULL`, `(select auth.uid())` RLS caching, non-exposed `private` schema, `SET search_path = ''`, and DB-level anti-hallucination `CHECK` constraints mirroring Phase 3's `ProjectBriefOutput`.

However, line-by-line auditing uncovered **1 CRITICAL**, **3 HIGH**, **8 MEDIUM**, and **5 LOW** findings in the original proposal that should be fixed **before** running the migration on Supabase:

| Severity | Count | Summary |
| --- | --- | --- |
| **CRITICAL** | 1 | `private.handle_new_user()` copies unvalidated `raw_user_meta_data.avatar_url` into a `CHECK`-constrained column, allowing malformed signup metadata or unusual OAuth payloads to abort `auth.users` insertion (`Database error saving new user`). |
| **HIGH** | 3 | (1) `timezone('utc', now())` assigned to `timestamptz` silently shifts timestamps under non-UTC session timezones; (2) missing `REVOKE ALL ... FROM authenticated` leaves Supabase default `TRUNCATE` (bypasses RLS!), `REFERENCES`, and `TRIGGER` privileges exposed; (3) direct Data API write grants allow authenticated users to forge `analysis_history` audit rows, delete audit history, forge `origin='ai'` items with fabricated excerpts, and overwrite `created_at`. |
| **MEDIUM** | 8 | JSONB element shape validation & byte-size bounds; unnecessary `pgcrypto` in `public`; missing `profiles` backfill; `deliverables.completed_at` inconsistency; loose `requirements` unused-column checks; `pending_clarifications` duplication risk; `run_number` concurrency; Auth JWKS algorithm/DoS + `/auth/callback` open-redirect guidance. |
| **LOW** | 5 | `profiles.display_name` whitespace check; `original_request` total-length vs `btrim()` mismatch; `clarification_questions` alphabetical priority ordering caveat; active-project partial index; `backend/app/db/supabase.py` `PLANNED_ENTITIES` sync note & `origin='user'` default. |
| **PASS** | 11 | Composite ownership FKs, PG 15+ column-list syntax, idempotent `DROP/CREATE` & `DO $$` guards, RLS enabled on all 7 tables, `anon`/`PUBLIC` revoked, `TO authenticated` scoping, `(select auth.uid())` caching, `WITH CHECK` on `INSERT`/`UPDATE`, `private` schema isolation, Phase 3 field coverage, and Gemini/OpenAI secret separation. |

---

## 2. Detailed Findings

### SQL Syntax, Migration Safety & Data Integrity

| ID | Severity | Finding & Impact | Resolution (in Reviewed SQL / Docs) |
| --- | --- | --- | --- |
| **F-02** | **HIGH** | **`timezone('utc', now())` assigned to `timestamptz` columns** (lines 38, 118–119, 138–139, 166, 213–214, 244–245, 294–295, 323–324). In PostgreSQL, `timezone('utc', now())` returns **`timestamp without time zone`**. Storing it into `timestamptz` re-interprets the UTC wall clock as the session's local `TimeZone`. Works only by coincidence when `TimeZone = 'UTC'`; silently shifts timestamps by local offset on any non-UTC session (e.g., `Asia/Kolkata` +05:30). | Replace every `timezone('utc', now())` with `now()` (and `pg_catalog.now()` inside `private.set_updated_at()`). |
| **F-06** | **MEDIUM** | **Unnecessary `create extension if not exists pgcrypto;` in `public`** (line 22). `gen_random_uuid()` is built into PostgreSQL 13+ core (`pg_catalog`). Installing `pgcrypto` without `WITH SCHEMA extensions` triggers Supabase Security Advisor `0014` (`extension_in_public`). | Remove `create extension if not exists pgcrypto;`. (If cryptographic helpers are ever needed later, install `with schema extensions`.) |
| **F-07** | **MEDIUM** | **No backfill for pre-existing `auth.users` rows**. `trg_auth_users_create_profile` only fires on future `INSERT`s. If the migration runs on a Supabase project with existing test users, those users will lack `profiles` rows and have no `INSERT` policy to self-heal. | Add idempotent `insert into public.profiles (...) select ... from auth.users on conflict (id) do nothing;` right after creating the trigger. |
| **F-08** | **MEDIUM** | **`deliverables_completed_at_consistency` permits `status = 'completed'` with `completed_at IS NULL`** (lines 302–304). | Tighten `CHECK` to `(status = 'completed' and completed_at is not null) or (status = 'pending' and completed_at is null)` and add `private.sync_deliverable_completed_at()` trigger. |
| **F-09** | **MEDIUM** | **Loose unused-column checks in `requirements_classification_evidence_check`** (lines 252–274). Allows non-null `issue` on `CONFIRMED`/`MISSING` and non-null `reason` on `CONFIRMED`/`UNCLEAR`. | Require `issue is null and reason is null` for `CONFIRMED`, `reason is null` for `UNCLEAR`, and `issue is null` for `MISSING`. |
| **F-10** | **LOW** | **Minor length/whitespace mismatches**: `profiles.display_name` (line 113) omits `btrim()`, allowing `"   "`; `projects.original_request` (line 131) and `analysis_history.original_request_snapshot` (line 154) check `char_length(btrim(...)) between 10 and 20000`, allowing >20,000 total characters while Pydantic `ProjectRequestInput` enforces total `max_length=20000`. | Enforce `char_length(btrim(display_name)) between 1 and 120` and `char_length(original_request) <= 20000 and char_length(btrim(original_request)) >= 10`. |
| **F-12** | **PASS** | **PostgreSQL 15+ column-list `ON DELETE SET NULL (<col>)` syntax** (lines 186, 221, 251, 301, 330). Verified valid on PostgreSQL 15+ (Supabase default). Composite FKs `(latest_analysis_id, id, user_id)` and `(analysis_id, project_id, user_id)` selectively null only the pointer column while preserving `NOT NULL` ownership columns. When a parent `projects` row is deleted, cascading deletion of `analysis_history` triggers the `SET NULL` on the already-deleting `projects` row cleanly as a no-op. *(Requires PG 15+; fails on PG 14 or older.)* | Document PG 15+ minimum clearly. Keep intact. |
| **F-13** | **PASS** | **UUID PKs, composite ownership FKs, and migration idempotency**. All 7 tables use UUID PKs, `create table if not exists`, `create index if not exists`, `do $$` `pg_constraint` guards, `drop trigger if exists`, `drop policy if exists`, and `create or replace function`. *(Standard imperative-migration caveat: `create table if not exists` does not alter existing columns if schema drifts; use versioned Supabase CLI migrations for future changes in Phase 4.3+.)* | Keep intact. |
| **F-14** | **PASS** | **Foreign-key and RLS index coverage**. Every FK column and `user_id` column across all 7 tables is indexed (or is the leading column of a composite/unique index). | Keep intact; add partial active-project index (`status <> 'archived'`). |

---

### Security, Triggers & Row Level Security (RLS) Findings

| ID | Severity | Finding & Impact | Resolution (in Reviewed SQL / Docs) |
| --- | --- | --- | --- |
| **F-01** | **CRITICAL** | **`private.handle_new_user()` can break ALL new user signups** (lines 73–98 & 114–117). The trigger inserts `raw_user_meta_data ->> 'avatar_url'` verbatim into `public.profiles.avatar_url`, which enforces `CHECK (char_length <= 1000 AND avatar_url ~* '^https?://')`. Any client-supplied malformed metadata (e.g., `javascript:...`, relative path, >1000 chars) or unexpected OAuth avatar URL throws a `CHECK` violation inside the `AFTER INSERT ON auth.users` trigger, rolling back signup with `Database error saving new user`. | Sanitize both `display_name` (control-char stripping, `btrim`, `left(..., 120)`, `nullif`) and `avatar_url` (accept only 8..1000-char `^https?://` URLs, otherwise `NULL`) via pure `IMMUTABLE` helper functions inside `private.handle_new_user()`. |
| **F-03** | **HIGH** | **Missing `REVOKE ALL ... FROM authenticated` before scoped `GRANT`s** (lines 464–483). Supabase's default privileges on `public` often grant `TRUNCATE`, `REFERENCES`, and `TRIGGER` to both `anon` and `authenticated`. Because the proposal only ran `revoke all ... from anon, public;`, **`authenticated` could retain `TRUNCATE` — which bypasses PostgreSQL RLS completely** — as well as `REFERENCES` / `TRIGGER`. | Explicitly run `revoke all on table public.<t> from public, anon, authenticated;` on all 7 tables **before** granting only the minimum required table/column privileges. |
| **F-04** | **HIGH** | **Direct Supabase Data API forgery of AI audit records, `origin='ai'`, fabricated excerpts, and `created_at`**. With `grant insert, delete on analysis_history to authenticated` and table-level `grant insert, update on requirements/deliverables/clarification_questions/projects to authenticated`, any logged-in user holding the public publishable key + their JWT can call PostgREST directly (bypassing FastAPI!) to: (a) insert forged `analysis_history` rows claiming `provider='gemini', excerpt_validation_passed=true`, (b) delete audit history rows (contradicting "append-only audit log"), (c) stamp `origin='ai'` on fabricated `source_excerpt` items, and (d) overwrite `created_at` or `is_ai_generated`. | (1) Make `analysis_history` **`SELECT`-only for `authenticated`** (written exclusively by trusted FastAPI backend after JWT + verbatim excerpt verification; deleted only via project `ON DELETE CASCADE`) + add hard `BEFORE UPDATE` trigger `prevent_analysis_history_mutation()`. (2) Use **column-level `GRANT INSERT (...)` and `GRANT UPDATE (...)`** excluding `id`, `user_id`, `project_id`, `created_at`, `origin`, `analysis_id`, `source_analysis_id`, `latest_analysis_id`, `last_analyzed_at`, `is_ai_generated`. (3) Change `origin` column default on `requirements` and `clarification_questions` from `'ai'` to `'user'`. (4) Add `prevent_project_move()`, `prevent_origin_escalation()`, and `prevent_created_at_change()` triggers. |
| **F-15** | **MEDIUM** | **Unbounded JSONB payload sizes & missing array-element validation**. `analysis_history` (`warnings`, `brief_snapshot`, `analysis_snapshot`) and `project_briefs` (`scope`, `features`, `content_requirements`, `acceptance_criteria`, `pending_clarifications`) only check `jsonb_typeof(...)`, allowing huge storage-DoS payloads or malformed elements (e.g., `[123, null, {"origin": "sample"}]`). | Add `pg_column_size(...)` caps (`16KB` warnings, `64KB` arrays/brief snapshot, `256KB` analysis snapshot) and a `BEFORE INSERT OR UPDATE` trigger (`private.validate_project_brief_jsonb()`) enforcing `{id, text, origin}` objects (`origin in ('ai','user')`, max 100 items, text ≤2000 chars) while keeping `private` closed to API roles. |
| **F-16** | **PASS** | **RLS enabled on all 7 tables, `anon`/`PUBLIC` revoked, `TO authenticated` scoped, `(select auth.uid())` cached**. Uses zero deprecated `auth.role()`, zero `user_metadata` authorization decisions, pairs `USING` + `WITH CHECK` on all `UPDATE`s, and prevents ownership reassignment via both RLS and `prevent_owner_change()` / `prevent_profile_id_change()` triggers. | Keep intact. |
| **F-17** | **PASS** | **Private schema & `SECURITY DEFINER` safety**. Trigger helpers live in non-exposed `private` schema with `SET search_path = ''`, explicit `pg_catalog.` qualifiers (in reviewed SQL), and `EXECUTE` revoked from `PUBLIC`, `anon`, and `authenticated`. *(Also added `ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE ALL ON FUNCTIONS`.)* | Verify in Phase 4.3 that `trg_auth_users_create_profile` fires properly under Supabase's `supabase_auth_admin` role. |
| **F-18** | **MEDIUM** | **Direct `DELETE` on `analysis_history` vs `projects.status` / `last_analyzed_at` drift**. Under the original SQL, deleting an individual `analysis_history` row nulled `projects.latest_analysis_id` while leaving `status='analyzed'` and `last_analyzed_at` populated. | Resolved by **F-04** (`authenticated` cannot directly delete `analysis_history`; only parent project deletion cascades). |

---

### Authentication Security Audit (`docs/phase4_database_architecture.md`)

| ID | Severity | Finding & Impact | Recommended Resolution (for Phase 4.4) |
| --- | --- | --- | --- |
| **F-19** | **MEDIUM** | **JWKS verification details need stricter guardrails**. The architecture doc mentions caching JWKS and checking `iss`/`aud`/`exp`/`sub`, but does not specify: (a) strict asymmetric algorithm allowlist (`["ES256", "RS256"]`, never `"none"` or mixing symmetric HS256 with JWKS keys — algorithm confusion attack), (b) `require=["exp", "iss", "aud", "sub"]`, (c) exact `iss` match (`{SUPABASE_URL.rstrip('/')}/auth/v1`), (d) rate-limited refresh on unknown `kid` (prevents JWKS-endpoint DoS via random `kid` headers), and (e) never calling `service_role` bypass blindly inside user routes. | Document and implement all five checks in `backend/app/core/auth.py` during Phase 4.4 using `PyJWT[crypto]` (`PyJWKClient`). |
| **F-20** | **MEDIUM** | **Open-redirect risk on `/auth/callback` & `/auth/reset-password`**. Architecture doc does not mention sanitizing post-login `next` query parameters. | Allow only relative single-slash paths (`next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")`), defaulting to `/dashboard`. Configure strict exact redirect URL allowlists in the Supabase dashboard. |
| **F-21** | **LOW** | **`config.py` `is_supabase_configured` ambiguity**. Currently returns `True` if *either* `SUPABASE_PUBLISHABLE_KEY` or `SUPABASE_SERVICE_ROLE_KEY` is non-placeholder. Phase 4.4 auth verification only needs `SUPABASE_URL`, while server-side analysis writes explicitly require `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_DB_URL`). | Split `is_supabase_auth_configured`, `is_supabase_admin_configured`, and `is_supabase_db_configured` properties in Phase 4.4 (do not modify `config.py` in this audit). |
| **F-22** | **PASS** | **Auth flow & credential isolation**. Email/password, PKCE Google OAuth, email confirmation, password reset, logout with `sessionStorage` draft clearing, Next.js 16 `proxy.ts` refresh (`getClaims()`/`getUser()`, not raw `getSession()`), publishable-key-only frontend, and Bearer JWT headers (compatible with `CORS_ALLOW_CREDENTIALS=False`) are properly designed. | Keep intact. |

---

### Phase 3 Compatibility & Database Design Quality Audit

| ID | Severity | Finding & Impact | Resolution |
| --- | --- | --- | --- |
| **F-23** | **PASS** | **100% Phase 3 `ProjectBriefOutput` coverage**. Every field from `backend/app/schemas/brief.py` maps cleanly: `project_title`, `project_summary`, `original_request`, `confirmed_requirements`, `unclear_requirements`, `missing_requirements` (`source_excerpt: None`, `status_label: "To Be Confirmed"`), `deliverables` (`status`, `origin`), `clarification_questions` (`priority`, `related_requirement`, `origin`), `project_brief` (all 9 fields defaulting to `"To Be Confirmed"`), and `metadata` (`provider`, `model`, `prompt_version`, `excerpt_validation_passed`, `regeneration_attempted`, `warnings`). Gemini implementation needs **zero** changes. | Confirmed. |
| **F-24** | **MEDIUM** | **Duplication / drift between `project_briefs.pending_clarifications` and `requirements`/`clarification_questions`**. Editing a missing requirement or question will not automatically sync `project_briefs.pending_clarifications`. Also, backend `ProjectBriefDetails` uses `list[str]` while frontend `WorkspaceProvider` uses `[{ id, text, origin }]`. | Standardize DB storage on `[{ id, text, origin }]` (matching `WorkspaceProvider` & preserving origin tags), treat `pending_clarifications` strictly as editable brief notes (do not overwrite silently on question edit), and map cleanly in Phase 4.5 serializers. |
| **F-25** | **MEDIUM** | **Concurrent `run_number` race on `analysis_history`**. `UNIQUE (project_id, run_number)` prevents duplicates, but two simultaneous re-analysis requests computing `MAX(run_number) + 1` without locking will collide. | Serialize inside a transaction using `SELECT id FROM public.projects WHERE id = $1 FOR UPDATE` before inserting `analysis_history`. |
| **F-26** | **LOW** | **Alphabetical `priority` index order**. `clarification_questions_project_prio_sort_idx` indexes `text` (`'high'`, `'low'`, `'medium'`), so `ORDER BY priority` puts `low` before `medium`. | Sort semantically in FastAPI/SQL via `CASE priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END`. |
| **F-27** | **LOW** | **User-added `CONFIRMED` requirement UX alignment & stale `PLANNED_ENTITIES`**. `BriefEditor.js` currently accepts free-text confirmed requirements without a separate `source_excerpt` input — Phase 4.6 must add a required excerpt input (or classify unquoted manual notes separately) so DB `CHECK` constraints pass without weakening BriefReady's core rule. Also update `PLANNED_ENTITIES` in `backend/app/db/supabase.py` during Phase 4.5. | Track for Phase 4.5 / 4.6. |
| **F-28** | **LOW** | **Editable `projects.original_request` vs historical excerpts**. Editing `projects.original_request` after running analysis does not re-validate old `requirements.source_excerpt` rows (they remain verbatim against `analysis_history.original_request_snapshot`). | Surface a `"Request edited since last analysis"` indicator in the UI when `projects.original_request <> latest_analysis.original_request_snapshot`. |

---

## 3. Seven-Table Sufficiency Assessment

The 7 proposed tables (`profiles`, `projects`, `project_briefs`, `requirements`, `deliverables`, `clarification_questions`, `analysis_history`) are **well-normalized and sufficient** for Phase 4 multi-user SaaS requirements — no additional tables are needed.
- **No unnecessary tables**: Consolidating `confirmed_requirements`, `unclear_requirements`, and `missing_requirements` into `requirements` with strict bucket-specific `CHECK` constraints simplifies queries while preserving 100% evidence integrity.
- **Future scalability**: When teams/workspaces or shared read-only client links are introduced in a later milestone, a `workspace_members` table or share-token table can be layered on cleanly without breaking existing `user_id` ownership.
- **Transaction safety**: Saving a full Gemini analysis result touches 6 tables (`projects`, `analysis_history`, `project_briefs`, `requirements`, `deliverables`, `clarification_questions`) — **must** run inside a single PostgreSQL transaction (direct pooled Postgres via `psycopg` or a restricted backend RPC), never 6 independent HTTP calls.

---

## 4. Verification Note: PostgREST & Data API Behavior

- Newly created tables in Supabase may require explicit Data API exposure and `GRANT`s; both are addressed cleanly in the reviewed SQL with `REVOKE ALL ... FROM public, anon, authenticated` followed by minimal `GRANT`s to `authenticated` only.
- Note on **direct frontend writes vs FastAPI writes**: The reviewed SQL locks `analysis_history` to `SELECT`-only for `authenticated` and omits `origin`, `analysis_id`, `source_analysis_id`, `latest_analysis_id`, `last_analyzed_at`, and `is_ai_generated` from `authenticated` `INSERT`/`UPDATE` column grants. **FastAPI must write AI-generated runs strictly server-side using the backend-only trusted role (`service_role` / DB pool) after verifying the caller's Bearer JWT and checking `project.user_id == verified_jwt.sub`.** User edits to briefs, titles, deliverables, and user-created items execute cleanly under the user's JWT with RLS enforced.

---

## 5. Summary of Changes in `docs/phase4_schema_design_reviewed.sql`

- Removed `create extension if not exists pgcrypto;` (`F-06`).
- Replaced every `timezone('utc', now())` with `now()` / `pg_catalog.now()` (`F-02`).
- Added `alter default privileges in schema private revoke all on functions ...` and explicit `pg_catalog.` qualifiers (`F-17`).
- Added `private.sanitize_profile_display_name()` and `private.sanitize_profile_avatar_url()`, updated `private.handle_new_user()`, and added idempotent `auth.users` → `profiles` backfill (`F-01`, `F-07`).
- Added `private.prevent_project_move()`, `private.prevent_created_at_change()`, `private.prevent_origin_escalation()`, `private.prevent_analysis_history_mutation()`, `private.sync_deliverable_completed_at()`, and `private.validate_project_brief_jsonb()` + `private.validate_brief_item_array()` (`F-04`, `F-05`, `F-08`).
- Tightened `profiles.display_name` (`btrim`), `projects.original_request` / `analysis_history.original_request_snapshot` (total `<= 20000`), `requirements_classification_evidence_check` (unused columns `IS NULL`), `deliverables_completed_at_consistency`, and JSONB `pg_column_size()` caps (`F-05`, `F-08`, `F-09`, `F-10`).
- Changed `origin` default on `requirements` and `clarification_questions` to `'user'` (`F-04`).
- Added partial index `projects_user_active_updated_idx` (`F-14`).
- Replaced `revoke all ... from anon, public` with `revoke all ... from public, anon, authenticated`, replaced table-level `GRANT INSERT/UPDATE` with minimal column-level grants, and restricted `analysis_history` to `SELECT`-only for `authenticated` (`F-03`, `F-04`, `F-18`).

*Superseded historical baseline for original `phase4_schema_design.sql`: 1 CRITICAL (`F-01`), 3 HIGH (`F-02`–`F-04`), 8 MEDIUM, 5 LOW, 11 PASS. See **Section 7 (Re-Audit of `phase4_schema_design_reviewed.sql` & Final Candidate)** below for the newly uncovered `F-29` (HIGH), `F-30` (CRITICAL), `F-31` (LOW), residual defense-in-depth notes `F-32`–`F-34`, `pglast` validation results/limitations, and updated final decision.*

---

## 6. Historical Decision — Original `phase4_schema_design.sql`

**C. NOT READY — CRITICAL ISSUES FOUND** *(applies to the original `docs/phase4_schema_design.sql` only — superseded by Section 7 for `phase4_schema_design_final_candidate.sql`)*

**Evidence**:
1. **CRITICAL (`F-01`)**: `private.handle_new_user()` inserts unsanitized `raw_user_meta_data.avatar_url` directly into a `CHECK`-constrained column, which can abort `auth.users` signups and lock users out of registration.
2. **HIGH (`F-02`)**: Using `timezone('utc', now())` for `timestamptz` columns produces a naive `timestamp` that corrupts stored times under non-UTC session timezones.
3. **HIGH (`F-03`)**: Omitting `REVOKE ALL ... FROM authenticated` leaves Supabase default `TRUNCATE` (RLS-bypassing), `REFERENCES`, and `TRIGGER` privileges intact.
4. **HIGH (`F-04`)**: Granting `authenticated` direct `INSERT`/`DELETE` on `analysis_history` and unguarded `origin='ai'` / `created_at` writes allows bypassing FastAPI to forge audit logs and fabricated `CONFIRMED` source excerpts.

---

## 7. Follow-Up Re-Audit of `phase4_schema_design_reviewed.sql` & Final Candidate

Following an independent review that flagged `pg_catalog.nullif()`, a complete re-audit of the entire `docs/phase4_schema_design_reviewed.sql` was performed (not just the flagged line). Both [phase4_schema_design.sql](phase4_schema_design.sql) and [phase4_schema_design_reviewed.sql](phase4_schema_design_reviewed.sql) remain **untouched** (SHA-256 of `reviewed.sql` matches the copy inside `PHASE_4_2_SECURITY_REVIEW/`). All SQL fixes were written to the new file [phase4_schema_design_final_candidate.sql](phase4_schema_design_final_candidate.sql).

### 7.1 New Findings Discovered in `phase4_schema_design_reviewed.sql`

| ID | Severity | Finding & Evidence | Status / Resolution (in `final_candidate.sql`) |
| --- | --- | --- | --- |
| **F-29** | **HIGH** | **Invalid `pg_catalog.nullif(...)` special-expression syntax** in `private.sanitize_profile_display_name()` (L249) and `private.sanitize_profile_avatar_url()` (L278). `NULLIF` is a PostgreSQL special SQL grammar construct (`A_Expr` kind `AEXPR_NULLIF`), **not** a `pg_proc` function. AST verification with `pglast` proved `pg_catalog.nullif('a', '')` parses as `<FuncCall funcname=('pg_catalog', 'nullif')>`, which fails at `CREATE FUNCTION` / runtime because no `pg_proc` entry exists. *(All other `pg_catalog.*` calls in the file — `btrim`, `char_length`, `jsonb_array_elements`, `jsonb_array_length`, `jsonb_typeof`, `left`, `now`, `regexp_replace` — are genuine `pg_proc` functions.)* | **FIXED**: Replaced both calls with unqualified `nullif(...)` (verified as `AEXPR_NULLIF` AST nodes). Also added outer `pg_catalog.btrim(...)` around `pg_catalog.left(..., 120)` in `sanitize_profile_display_name()` so truncation at a word boundary cannot leave trailing spaces. |
| **F-30** | **CRITICAL** | **`SECURITY INVOKER` trigger calling locked `private` helper function** (`private.validate_project_brief_jsonb()` → `private.validate_brief_item_array()`). Because `REVOKE ALL ON SCHEMA private FROM public, anon, authenticated;` and `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA private FROM public, anon, authenticated;` remove schema `USAGE` and `EXECUTE` from `authenticated`, calling a helper function inside a `SECURITY INVOKER` trigger executes under the caller's role and would fail every authenticated `INSERT`/`UPDATE` on `public.project_briefs` with `ERROR: permission denied for schema private`. | **FIXED**: Inlined the JSONB array validation loop directly inside `private.validate_project_brief_jsonb()` (keeping it `SECURITY INVOKER` with **zero** cross-function `private.*` calls) and added `drop function if exists private.validate_brief_item_array(jsonb, text);`. `private.handle_new_user()` remains the sole `SECURITY DEFINER` function calling `private.sanitize_*`. |
| **F-31** | **LOW** | **Confusing `origin DEFAULT 'ai'` overridden later by `ALTER TABLE ... SET DEFAULT 'user'`**. `reviewed.sql` declared `default 'ai'` inside `CREATE TABLE` for `requirements` and `clarification_questions`, then altered both to `'user'` further down the file. | **FIXED**: Set `origin text not null default 'user'` directly inside both `CREATE TABLE` statements while keeping the idempotent `ALTER TABLE ... SET DEFAULT 'user'` statements for upgrade safety from earlier drafts. |

### 7.2 Newly Identified Residual Defense-in-Depth Items (Not SQL Execution Blockers)

| ID | Severity | Finding & Impact | Recommended Handling |
| --- | --- | --- | --- |
| **F-32** | **MEDIUM** | **`project_briefs` JSONB array `origin` values are user-writable via direct PostgREST `UPDATE`**. `validate_project_brief_jsonb()` enforces `origin in ('ai', 'user')` (blocking `'sample'`), but unlike `requirements`, `deliverables`, and `clarification_questions` (which omit `origin` from direct column grants and lock it with `prevent_origin_escalation()`), an authenticated caller can stamp `"origin": "ai"` onto a manually added item inside `scope`, `features`, `content_requirements`, `acceptance_criteria`, or `pending_clarifications`. | Open — enforce server-side in FastAPI (Phase 4.5) by stripping/overwriting client-supplied `origin` on edits, or add a JSONB diff/trigger check if strict DB-level provenance on brief bullets is required. |
| **F-33** | **LOW** | **User edits to AI-origin rows retain `origin='ai'` / `analysis_id`; `projects` `INSERT` grants `status`**. Authenticated users can edit wording/`source_excerpt` on existing `origin='ai'` rows without flipping `origin` to `'user'` or clearing `analysis_id`, and can directly insert a project with `status='analyzed'` (though `is_ai_generated` remains `false`, `latest_analysis_id` stays `null`, and `last_analyzed_at` stays `null`). | Open — acceptable for editable briefs if UI/API tracks `"Edited"` state or routes writes through FastAPI (Phase 4.5); consider removing `status` from `projects` `INSERT` grant if strict `'draft'` creation is desired. |
| **F-34** | **LOW** | **Minor sanitizer/JSONB strictness edges**. `sanitize_profile_avatar_url()` allows bare `'https://'` (8 chars, matching `^https?://` with no hostname), and `validate_project_brief_jsonb()` ignores unknown extra keys alongside `id`, `text`, and `origin`. | Open — optional polish (e.g., require `^https?://[^[:space:]/]+` or exact-key validation) if desired during Phase 4.3+. |

### 7.3 Static Parser Validation Results & Explicit Limitations

**Tooling available locally**: No local PostgreSQL server (`psql`, `postgres`, `initdb`), Docker, or Podman is installed on this machine. To validate syntax without touching Supabase or `backend/.venv`, **`pglast==v8.9`** (embedding PostgreSQL `libpg_query` `(18, 6)`) was installed in an isolated scratch directory outside the project and executed read-only against [phase4_schema_design_final_candidate.sql](phase4_schema_design_final_candidate.sql):

| Check | Result |
| --- | --- |
| Outer SQL parse (`pglast.parse_sql`) | **PASS** — `181` statements, `0` syntax errors |
| SQL function bodies (`pglast.parse_sql`) | **PASS** — `2` functions (`sanitize_profile_display_name`, `sanitize_profile_avatar_url`) |
| PL/pgSQL function bodies (`pglast.parse_plpgsql`, typed `RETURNS trigger`) | **PASS** — `10` functions, `0` errors |
| `DO $$` block (`pglast.parse_plpgsql`) | **PASS** — `1` block, `0` errors |
| Function metadata (`SET search_path = ''`, `SECURITY DEFINER`) | **PASS** — `12/12` set `search_path = ''`; only `private.handle_new_user` is `SECURITY DEFINER` |
| AST `NULLIF` verification | **PASS** — `0` non-comment `pg_catalog.nullif` / `pg_catalog.coalesce`; both sanitizer functions emit `A_Expr(AEXPR_NULLIF)` |
| `pg_catalog.*` allowlist scan (non-comment) | **PASS** — strictly `btrim`, `char_length`, `jsonb_array_elements`, `jsonb_array_length`, `jsonb_typeof`, `left`, `now`, `regexp_replace` |
| `SECURITY INVOKER` cross-schema `private.*` calls | **PASS** — `0` (`validate_brief_item_array` appears only in header comment and `DROP FUNCTION IF EXISTS`) |
| Legacy defects (`timezone('utc')`, `pgcrypto`) | **PASS** — `0` non-comment occurrences |
| RLS coverage & scoping | **PASS** — `7/7` public tables revoked from `public, anon, authenticated` & RLS enabled; `23/23` policies scoped strictly `TO authenticated`, all `UPDATE` policies pair `USING` + `WITH CHECK`, all `INSERT` policies have `WITH CHECK` |
| Column-level grants & triggers | **PASS** — `0` missing granted columns; `29/29` triggers point to defined functions; `5/5` PG 15+ `ON DELETE SET NULL (<col>)` clauses present |
| Phase 3 `backend/app/schemas/brief.py` parity | **PASS** — all fields, lengths, enums, `To Be Confirmed` defaults, and metadata preserved (with intentional empty `description` allowance for user deliverables) |

> **Validation Limitations (Important)**: `pglast` (`libpg_query` **18.6**) is a **syntax and AST grammar parser only** — it is **NOT** a live PostgreSQL **15+** server. It does **NOT** verify:
> 1. `pg_proc` catalog resolution or type checking (proven by the fact that invalid `pg_catalog.nullif(...)` itself passed `parse_sql` grammar parsing!).
> 2. PG 15 vs PG 18 behavioral or grammar differences (target is Supabase PG 15+).
> 3. Runtime execution of `CHECK` constraints, composite FKs, `ON DELETE SET NULL (<col>)` cascades, JSONB trigger loops, or `deliverables.completed_at` sync.
> 4. Live Supabase behavior: `trg_auth_users_create_profile` firing under `supabase_auth_admin`, Supabase default privileges, PostgREST Data API column-level grant error handling, and real two-user cross-tenant RLS isolation tests.
>
> All four must be smoke-tested on a live Supabase / isolated PostgreSQL 15+ instance during **Phase 4.3** before production traffic.

### 7.4 Unresolved / Deferred Items Summary (with Severity)

| ID | Severity | Area | Status |
| --- | --- | --- | --- |
| **F-19** | **MEDIUM** | Phase 4.4 Backend Auth — JWKS algorithm allowlist (`["ES256","RS256"]`), `require=["exp","iss","aud","sub"]`, exact `iss`, rate-limited unknown-`kid` refresh | Deferred to Phase 4.4 |
| **F-20** | **MEDIUM** | Phase 4.4 Frontend Auth — sanitize `/auth/callback` `next` query param against open redirect | Deferred to Phase 4.4 |
| **F-24** | **MEDIUM** | Phase 4.5 API/UI — `project_briefs.pending_clarifications` sync rule & `list[str]` ↔ `[{id,text,origin}]` mapping | Deferred to Phase 4.5 |
| **F-25** | **MEDIUM** | Phase 4.5 Backend Writes — serialize `run_number` via `SELECT ... FROM projects WHERE id = $1 FOR UPDATE` inside single DB transaction | Deferred to Phase 4.5 |
| **F-32** | **MEDIUM** | Defense-in-depth — `project_briefs` JSONB elements allow user-writable `"origin": "ai"` on direct PostgREST `UPDATE` | Open (Phase 4.3–4.5 decision) |
| **F-21** | **LOW** | Phase 4.4 Config — split `is_supabase_configured` in `backend/app/core/config.py` | Deferred to Phase 4.4 |
| **F-26** | **LOW** | Phase 4.5 Querying — semantic `CASE` ordering for `priority` (`high` → `medium` → `low`) | Deferred to Phase 4.5 |
| **F-27** | **LOW** | Phase 4.5 / 4.6 — user-added `CONFIRMED` req `source_excerpt` UX & sync `PLANNED_ENTITIES` in `supabase.py` | Deferred to Phase 4.5–4.6 |
| **F-28** | **LOW** | Phase 4.6 UI — stale-analysis banner if `projects.original_request` is edited after analysis | Deferred to Phase 4.6 |
| **F-33** | **LOW** | Defense-in-depth — edits to AI-origin rows keep `origin='ai'` / `analysis_id`; `projects` `INSERT` includes `status` | Open (Phase 4.5 UX/grant decision) |
| **F-34** | **LOW** | Minor polish — `avatar_url` accepts bare `'https://'`; `validate_project_brief_jsonb()` allows extra object keys | Open (optional hardening) |

*(Note: `PHASE_4_2_SECURITY_REVIEW.zip` still holds the earlier pre-re-audit `phase4_schema_design_reviewed.sql` and report, intentionally left untouched.)*

---

## 8. Historical Decision — `phase4_schema_design_final_candidate.sql` (v1)

**A. READY FOR HUMAN APPROVAL** *(superseded by Section 9–10 after hardening `F-32`, `F-33`, and `F-34` into [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql))*

---

## 9. v2 Security Hardening Audit (`F-32`, `F-33`, `F-34`) & Full Regression Results

Following the v1 candidate review, `F-32` (MEDIUM), `F-33` (LOW — upgraded to address core provenance integrity), and `F-34` (LOW) were resolved directly at the database layer in [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql). All prior files remain untouched (`phase4_schema_design.sql`, `phase4_schema_design_reviewed.sql`, `phase4_schema_design_final_candidate.sql`, and `PHASE_4_2_SECURITY_REVIEW.zip`).

### 9.1 Fixes Applied in `phase4_schema_design_final_candidate_v2.sql`

| ID | Original Severity | Resolution & Design Rationale | Known Limitations |
| --- | --- | --- | --- |
| **F-32** | **MEDIUM** | **RESOLVED** — Hardened `private.validate_project_brief_jsonb()` (`SECURITY INVOKER`, self-contained, zero cross-function `private.*` calls) to check `current_user in ('authenticated', 'anon')`: on `INSERT`, any `origin='ai'` element is rejected (`42501`); on `UPDATE`, an `origin='ai'` element is accepted **only** if an exact `(id, text, origin='ai')` match already existed in `OLD.<same_field>`. Also rejects duplicate trimmed `id` values inside any array field for **all** roles (stops cloning/duplicating AI ids). Legitimate user additions (`origin='user'`), deletions, reorders of untouched AI items, and user edits flipped to `origin='user'` all succeed without weakening RLS or ownership checks. | (1) If FastAPI ever proxies a *user-initiated* edit via `service_role` / DB pool instead of the user's JWT, FastAPI must enforce the same rule server-side because the trigger trusts non-API roles. (2) Untouched AI matching uses exact `(id, text)` comparison (even whitespace edits require flipping `origin='user'`). (3) Worst-case loop is `100 × 100` comparisons per array when `UPDATE` keeps AI items (negligible for typical <20-item briefs; a few ms at max cap). |
| **F-33a** | **LOW** *(provenance-integrity fix)* | **RESOLVED** — Replaced `private.prevent_origin_escalation()` with three self-contained `SECURITY INVOKER` `BEFORE UPDATE` triggers: `private.enforce_requirement_provenance()`, `private.enforce_deliverable_provenance()`, and `private.enforce_question_provenance()` (dropping the three old `trg_*_immutable_origin` triggers **before** `drop function if exists private.prevent_origin_escalation()`). Escalating `'user' -> 'ai'` remains unconditionally forbidden (`42501`). When `current_user in ('authenticated', 'anon')` edits substantive content on an `origin='ai'` row, the trigger **automatically downgrades `origin = 'user'` and clears `analysis_id = null`** (one-way). Toggling `deliverables.status`/`completed_at` or reordering `sort_order` alone preserves AI origin and `analysis_id`. Direct `origin` changes without substantive edits are rejected (`42501`). | (1) Callers must read the returned row (`Prefer: return=representation` / `RETURNING *`) to observe the downgraded `origin='user'` and `analysis_id=null` immediately. (2) If FastAPI ever applies user edits via `service_role` / DB pool, it must perform the same downgrade. (3) `projects.is_ai_generated` / `project_briefs.is_ai_generated` intentionally stay `true` to record that an AI baseline ran (immutable `analysis_history` preserves the original snapshot). |
| **F-33b** | **LOW** | **RESOLVED** — Removed `status` from `GRANT INSERT` on `public.projects` so newly created projects always start at default `status='draft'`. Added `private.enforce_project_status()` (`BEFORE UPDATE`, `SECURITY INVOKER`) blocking `authenticated`/`anon` from setting `status='analyzed'` while `latest_analysis_id IS NULL` (`42501`). Allows `draft <-> archived` and `analyzed <-> archived` without introducing a `CHECK` constraint that could conflict with privileged `ON DELETE SET NULL (latest_analysis_id)` maintenance. | Backend `service_role` / DB pool writes remain trusted to set `status='analyzed'` together with `latest_analysis_id` in the same transaction. |
| **F-34a** | **LOW** | **RESOLVED** — Tightened both `private.sanitize_profile_avatar_url()` and `public.profiles.avatar_url` `CHECK` identically to require `char_length between 10 and 1000`, `~* '^https?://[^[:space:]/\\?#]+([:/?#][^[:space:]]*)?$'`, and `!~ '[[:cntrl:]]'`. Rejects bare `'https://'`, `'http://'`, `'https://a'`, `'https:///path'`, `'https://?x=1'`, embedded whitespace, and control chars while still allowing standard OAuth/CDN/localhost URLs and ensuring `handle_new_user()` cannot throw a `CHECK` violation. | Syntactically valid short strings like `'https://a.b'` or `'https://[::1]/a.png'` remain accepted; full DNS/FQDN validation is intentionally omitted to avoid rejecting valid intranet/localhost URLs (`avatar_url` is never fetched server-side). POSIX/ARE regex behavior must be confirmed on live PG 15+ in Phase 4.3. |
| **F-34b** | **LOW** | **RESOLVED** — Added exact-key check `(v_elem - 'id' - 'text' - 'origin') <> '{}'::jsonb` inside `private.validate_project_brief_jsonb()`, rejecting any unknown extra keys beyond canonical `{id, text, origin}` (matching `frontend/components/providers/WorkspaceProvider.js`). | Future schema extensions adding a new key to brief bullet objects will require updating this trigger in a versioned migration. |

### 9.2 Full `pglast` Regression Audit Results (`phase4_schema_design_final_candidate_v2.sql`)

Executed read-only using `pglast==v8.9` (`libpg_query` `(18, 6)`) in an isolated scratch directory outside the repo and outside `backend/.venv`:

| Check | Result |
| --- | --- |
| Outer SQL parse (`pglast.parse_sql`) | **PASS** — `190` statements, `0` syntax errors |
| SQL function bodies (`pglast.parse_sql`) | **PASS** — `2` functions |
| PL/pgSQL function bodies (`pglast.parse_plpgsql`, typed `RETURNS trigger`) | **PASS** — `13` functions (`15` total functions), `0` errors |
| `DO $$` block (`pglast.parse_plpgsql`) | **PASS** — `1` block, `0` errors |
| Function security metadata | **PASS** — `15/15` set `search_path = ''`; only `private.handle_new_user` is `SECURITY DEFINER` |
| `SECURITY INVOKER` cross-function `private.*` calls | **PASS** — `0` |
| `pg_catalog.*` allowlist scan (non-comment) | **PASS** — strictly `array_append`, `btrim`, `char_length`, `jsonb_array_elements`, `jsonb_array_length`, `jsonb_typeof`, `left`, `now`, `regexp_replace` |
| Special-expression safety | **PASS** — `0` non-comment `pg_catalog.nullif`, `pg_catalog.coalesce`, `pg_catalog.current_user`; `A_Expr(AEXPR_NULLIF)` present in both sanitizer functions |
| `current_user` guard coverage | **PASS** — verified in all 5 guarded triggers (`enforce_project_status`, `enforce_requirement_provenance`, `enforce_deliverable_provenance`, `enforce_question_provenance`, `validate_project_brief_jsonb`) |
| `OLD` access safety on `INSERT` | **PASS** — `validate_project_brief_jsonb()` guards `OLD.*` strictly inside `if tg_op = 'UPDATE' then` |
| Upgrade `DROP` ordering | **PASS** — all 3 `DROP TRIGGER ... immutable_origin` precede `DROP FUNCTION ... prevent_origin_escalation` |
| `avatar_url` regex parity & vector test | **PASS** — AST regex identical between `sanitize_profile_avatar_url()` and `public.profiles.avatar_url` `CHECK`; `15/15` Python-translated URL vectors matched expected pass/reject |
| Legacy defects (`timezone('utc')`, `pgcrypto`) | **PASS** — `0` non-comment occurrences |
| Tables, RLS, grants, triggers & FKs | **PASS** — `7/7` public tables revoked from `public, anon, authenticated` & RLS enabled; `23/23` policies strictly `TO authenticated` (`0` bad `UPDATE`/`INSERT`, `0` duplicates); `30/30` triggers point to defined functions (`0` duplicates); `5/5` PG 15+ `ON DELETE SET NULL (<col>)`; `0` missing granted columns; `projects.status` **absent** from `INSERT` grant; `origin`/`analysis_id` **absent** from direct grants; `analysis_history` read-only for `authenticated` |
| Phase 3 `backend/app/schemas/brief.py` parity | **PASS** — all fields, lengths, enums, `'To Be Confirmed'` defaults, and metadata preserved |

> **Validation Limitations (Unchanged — Must Disclose Honestly)**: No local PostgreSQL 15+ server, Docker, or Podman is installed, and Supabase was **not** contacted. `pglast` (`libpg_query` `18.6`) verifies **syntax/AST grammar only** — **NOT** runtime execution, `pg_proc` catalog resolution, PG 15 vs PG 18 differences, POSIX/ARE regex execution, `array_append` typing, `CHECK`/FK/trigger execution, `trg_auth_users_create_profile` under `supabase_auth_admin`, Supabase default privileges, or live cross-user RLS / PostgREST behavior. All runtime behavior must be verified live in **Phase 4.3**.

### 9.3 All Remaining Open / Deferred Issues (with Severity)

*No unresolved SQL syntax, privilege, or provenance-forgery issues remain in `phase4_schema_design_final_candidate_v2.sql`.* All remaining open items are Phase 4.4–4.6 application/auth/UI tasks or minor operational notes:

| ID | Severity | Area | Status |
| --- | --- | --- | --- |
| **F-19** | **MEDIUM** | Phase 4.4 Backend Auth — JWKS algorithm allowlist (`["ES256","RS256"]`), `require=["exp","iss","aud","sub"]`, exact `iss`, rate-limited unknown-`kid` refresh | Deferred to Phase 4.4 |
| **F-20** | **MEDIUM** | Phase 4.4 Frontend Auth — sanitize `/auth/callback` `next` query param against open redirect | Deferred to Phase 4.4 |
| **F-24** | **MEDIUM** | Phase 4.5 API/UI — `project_briefs.pending_clarifications` sync rule & `list[str]` ↔ `[{id,text,origin}]` mapping | Deferred to Phase 4.5 |
| **F-25** | **MEDIUM** | Phase 4.5 Backend Writes — serialize `run_number` via `SELECT ... FROM projects WHERE id = $1 FOR UPDATE` inside single DB transaction | Deferred to Phase 4.5 |
| **F-21** | **LOW** | Phase 4.4 Config — split `is_supabase_configured` in `backend/app/core/config.py` | Deferred to Phase 4.4 |
| **F-26** | **LOW** | Phase 4.5 Querying — semantic `CASE` ordering for `priority` (`high` → `medium` → `low`) | Deferred to Phase 4.5 |
| **F-27** | **LOW** | Phase 4.5 / 4.6 — user-added `CONFIRMED` req `source_excerpt` UX & sync `PLANNED_ENTITIES` in `supabase.py` | Deferred to Phase 4.5–4.6 |
| **F-28** | **LOW** | Phase 4.6 UI — stale-analysis banner if `projects.original_request` is edited after analysis | Deferred to Phase 4.6 |

*(Operational reminders tracked for Phase 4.3–4.5, not SQL defects: if FastAPI ever writes user-initiated edits via `service_role`/DB pool rather than the user's JWT, mirror `F-32`/`F-33` checks in Python; request `Prefer: return=representation` on edits to see trigger-downgraded `origin='user'` / `analysis_id=null` immediately; run the full live PG 15+ smoke test suite on Supabase during Phase 4.3.)*

---

## 10. Final Decision for `phase4_schema_design_final_candidate_v2.sql`

**A. READY FOR HUMAN APPROVAL**

**Basis**: Every blocking and defense-in-depth SQL issue identified across the initial audit, the independent `NULLIF` review, and the v2 hardening pass (`F-01`–`F-10`, `F-14`, `F-15`, `F-18`, `F-29`, `F-30`, `F-31`, `F-32`, `F-33a`, `F-33b`, `F-34a`, `F-34b`) is resolved in [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql) and passes all `pglast` v8.9 static/AST regression checks (`190` statements, `15` functions, `30` triggers, `23` RLS policies, `0` errors).

**Condition before production use**: Live PostgreSQL 15+ / Supabase runtime verification has **not** yet been performed and is mandatory upon entering **Phase 4.3** (test `auth.users` signup trigger under `supabase_auth_admin`, `avatar_url` regex edge cases, `project_briefs` JSONB provenance blocking & exact-key rejection, `requirements`/`deliverables`/`clarification_questions` edit-triggered `origin` downgrade vs `status`/`sort_order` preservation, `projects.status` guard, `deliverables.completed_at` sync, `analysis_history` immutability, two-user RLS isolation, and Supabase Security/Performance Advisors).

*Stopped as requested — awaiting explicit human approval before starting Phase 4.3.*
