# BriefReady — Phase 4.3B Migration Execution & Live Verification Report

> **Target Project:** `BriefReady` (`mtrryzpwamgavhxagxur`) — Organization `Aadav` (`fmlvhqycmjdeswofwtte`), Region `ap-south-1` (Mumbai)
> **PostgreSQL Engine:** `17.12.0.012`
> **Applied Migration:** `20261223075242` — `briefready_initial_schema_v3`
> **SQL Files:** [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql) (untouched historical baseline), [phase4_schema_design_final_candidate_v3.sql](phase4_schema_design_final_candidate_v3.sql) (applied — single `F-35` fresh-DB guard fix)
> **Application / Env / Other Projects:** Untouched. Zero secrets printed.

---

## 1. Execution Summary

- **Attempt 1 (`v2.sql`):** Atomically rolled back with **`ERROR: 42P01: relation "public.requirements" does not exist`** (`migrations: []`, `private` schema absent).
  - **Root cause (`F-35`):** Lines 93–95 of `v2.sql` ran `drop trigger if exists trg_*_immutable_origin on public.<table>;` **before** `create table if not exists`. In PostgreSQL, `DROP TRIGGER IF EXISTS` still fails with `42P01` when the target table itself does not exist yet on a fresh DB (a runtime quirk `pglast` syntax parsing cannot catch).
  - **Minimal fix:** Preserved `v2.sql` untouched and created [phase4_schema_design_final_candidate_v3.sql](phase4_schema_design_final_candidate_v3.sql) wrapping only those 3 legacy `DROP TRIGGER IF EXISTS` lines in a `pg_catalog.to_regclass(...)` `DO $$` guard (zero schema, RLS, grant, or trigger-logic changes).
- **Attempt 2 (`v3.sql`):** **SUCCEEDED** (`{"success": true}`, recorded in `supabase_migrations.schema_migrations` as version `20261223075242`, name `briefready_initial_schema_v3`).

---

## 2. Live Object Count Verification

| Object | Expected | Live Value | Status |
| --- | :---: | :---: | :---: |
| `public` base tables | `7` | **`7`** | **PASS** |
| `public` tables with RLS enabled | `7` | **`7`** | **PASS** |
| `private` schema functions | `15` | **`15`** | **PASS** |
| `SECURITY DEFINER` functions in `private` | `1` (`handle_new_user`) | **`1`** | **PASS** |
| Triggers (`auth.users` + `public.*`) | `30` | **`30`** | **PASS** |
| RLS policies (`public.*`) | `23` | **`23`** | **PASS** |
| PG 15+ column-list `ON DELETE SET NULL (<col>)` FKs | `5` | **`5`** | **PASS** |

---

## 3. Live Privilege Verification

### 3.1 Table-Level Matrix

| Table | `anon` `SELECT` | `authenticated` `SELECT` | `authenticated` `TRUNCATE` | `authenticated` table-level `INSERT` | `authenticated` `DELETE` | `service_role` `S/I/U/D` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| `analysis_history` | `false` | `true` | `false` | `false` | `false` | `true/true/true/true` |
| `clarification_questions` | `false` | `true` | `false` | `false` | `true` | `true/true/true/true` |
| `deliverables` | `false` | `true` | `false` | `false` | `true` | `true/true/true/true` |
| `profiles` | `false` | `true` | `false` | `false` | `false` | `true/true/true/true` |
| `project_briefs` | `false` | `true` | `false` | `false` | `true` | `true/true/true/true` |
| `projects` | `false` | `true` | `false` | `false` | `true` | `true/true/true/true` |
| `requirements` | `false` | `true` | `false` | `false` | `true` | `true/true/true/true` |

### 3.2 Private Schema & Column-Level Denial Checks

| Privilege Check | Live Value | Expected |
| --- | :---: | :---: |
| `has_schema_privilege('anon', 'private', 'USAGE')` | `false` | `false` |
| `has_schema_privilege('authenticated', 'private', 'USAGE')` | `false` | `false` |
| `has_function_privilege('authenticated', 'private.handle_new_user()', 'EXECUTE')` | `false` | `false` |
| `has_function_privilege('anon', 'private.sanitize_profile_avatar_url(jsonb)', 'EXECUTE')` | `false` | `false` |
| `has_column_privilege('authenticated', 'public.projects', 'status', 'INSERT')` | `false` | `false` |
| `has_column_privilege('authenticated', 'public.requirements', 'origin', 'UPDATE')` | `false` | `false` |
| `has_column_privilege('authenticated', 'public.requirements', 'analysis_id', 'UPDATE')` | `false` | `false` |

---

## 4. Live Runtime Security & Functional Smoke Tests (PostgreSQL 17.12)

Executed inside a single self-cleaning `DO $$` block using two disposable test users (`00000000-0000-4000-8000-0000000000a1` and `...00b2`) with `SET LOCAL ROLE anon` / `authenticated` and `request.jwt.claims`. **Every assertion passed:**

1. **`F-01` / `F-29` / `F-34a` (`auth.users` signup trigger):** Normal metadata sanitized (`'  Alice\t\nTest  '` → `'Alice Test'`, valid `https://example.com/a.png` kept); malformed metadata (`'   \t\r\n   '`, bare `'https://'`) sanitized cleanly to `NULL` without aborting signup.
2. **`F-02` (non-UTC timezone safety):** Under `TimeZone = 'Asia/Kolkata'`, `created_at` matched `pg_catalog.now()` within 5 seconds.
3. **`anon` denial:** `SELECT` on `public.projects` failed with `42501`.
4. **`F-03` (`TRUNCATE` denial):** `authenticated` `TRUNCATE public.projects` failed with `42501`.
5. **`F-04` (`analysis_history` immutability):** `authenticated` `SELECT` returned `1` own row; `INSERT` and `DELETE` failed `42501`; `postgres` `UPDATE` failed `42501` via trigger.
6. **`F-09` (evidence `CHECK` constraints):** `MISSING` with `source_excerpt` failed `23514`; `CONFIRMED` with non-null `issue` failed `23514`.
7. **`F-30` (`SECURITY INVOKER` JSONB trigger):** Authenticated `INSERT` and `UPDATE` on `public.project_briefs` succeeded with **zero** `permission denied for schema private` error.
8. **`F-32` / `F-34b` (JSONB provenance forgery & exact keys):**
   - Authenticated `INSERT` with `origin='ai'` → **FAIL (`42501`)**
   - Reordering untouched AI items + adding `'user'` item → **PASS**
   - Altering AI bullet text keeping `origin='ai'` → **FAIL (`42501`)**
   - Forging new `origin='ai'` bullet → **FAIL (`42501`)**
   - Duplicate element `id` → **FAIL (`22023`)**
   - Extra unknown key → **FAIL (`22023`)**
   - Editing AI bullet text flipped to `origin='user'` → **PASS**
9. **`F-33a` / `F-08` (auto-downgrade & `completed_at` sync):**
   - Toggling `deliverables.status` (`pending` → `completed` → `pending`) auto-set/cleared `completed_at` and **preserved** `origin='ai'` and `analysis_id`.
   - Updating `requirements.sort_order` alone **preserved** `origin='ai'` and `analysis_id`.
   - Editing `deliverables.title`, `requirements.requirement`, or `clarification_questions.question` automatically downgraded `origin` to `'user'` and cleared `analysis_id` to `NULL`.
   - Direct `UPDATE` setting `origin='ai'` → **FAIL (`42501`)**.
10. **`F-33b` (`projects.status` guard):**
    - Authenticated `INSERT` with `status='analyzed'` → **FAIL (`42501`)**.
    - Authenticated `UPDATE` setting `status='analyzed'` when `latest_analysis_id IS NULL` → **FAIL (`42501`)**.
    - `draft` → `archived` → `draft` → **PASS**.
11. **Cross-user RLS & composite FK isolation:** User B saw `1` own project and `0` of User A's `analysis_history` rows; `UPDATE`/`DELETE` on User A's project affected `0` rows; inserting a deliverable referencing User A's `project_id` failed with `23503`.
12. **Cleanup cascade verification:** Deleting User A and User B from `auth.users` cascaded cleanly across all 7 tables. Post-test counts verified **`0`** across `auth.users`, `profiles`, `projects`, `analysis_history`, `project_briefs`, `requirements`, `deliverables`, and `clarification_questions`.

---

## 5. Post-Migration Supabase Advisors

- **Security Advisor:** **`0` lints** ✅
- **Health Advisor:** **`0` lints** ✅
- **Performance Advisor (`INFO` level only — non-blocking):**
  - `10` **`unindexed_foreign_keys`** notices ([remediation](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys)) on composite FKs (`*_project_owner_fkey`, `*_analysis_fkey`, `projects_latest_analysis_fkey`) because single-column / partial indexes do not cover the full multi-column FK order (`(project_id, user_id)` and `(analysis_id, project_id, user_id)`). Safe to leave as-is at early scale; revisit if project-delete cascade volume grows.
  - `17` **`unused_index`** notices ([remediation](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index)) — expected on a brand-new database with zero application queries executed yet.

---

## 6. Remaining Notes & Next Step

1. **Still to verify in Phase 4.4 (once Auth & SDKs are wired):** One genuine end-to-end Supabase Auth HTTP signup (executed directly by `supabase_auth_admin`) and real HTTP PostgREST round-trip with publishable key + user JWT (`Prefer: return=representation`).
2. **Optional Git commit:** `docs/phase4_schema_design_final_candidate_v3.sql` and Phase 4.3 reports (`git_baseline`, `final_safety_check`, `migration_execution`) are currently untracked on disk so baseline commit `742bc97` stays untouched; commit them when starting Phase 4.4.
3. **Existing projects untouched:** `Aadav721's Project` and `alpha-sos` were not modified.

**Phase 4.3B schema migration & live database verification are complete.** Ready for explicit approval to start **Phase 4.4** (Supabase Auth, Next.js SSR/PKCE session setup, FastAPI JWKS JWT verification, and `.env`/`.env.local` wiring).
