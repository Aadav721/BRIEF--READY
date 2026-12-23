# BriefReady — Phase 4.3B Migration Execution Checklist

> **Target SQL File:** [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql)
> **Status:** **PREPARATION ONLY — DO NOT EXECUTE YET.** Complete Section 1–2 and obtain explicit approval before running Section 3.
> **Rollback Reference:** [phase4_3_rollback_plan.md](phase4_3_rollback_plan.md)

---

## Section 1 — Pre-Migration Access & Safety Checks

- [ ] Dedicated Supabase dev/staging project confirmed (not an unrelated production database).
- [ ] Backup verified: if the database holds any existing data or tables, take a manual backup / verify Dashboard backup availability before running any DDL.
- [ ] Confirm **no** secrets (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, DB password) are pasted into chat, docs, or committed files.
- [ ] Confirm `.gitignore` excludes `.env` and `.env.*`.
- [ ] Confirm Supabase **Authentication** is enabled (Dashboard → Authentication).
- [ ] Record whether **Integrations → Data API → Automatically expose new tables** is **ON** or **OFF**. *(Default since May 30, 2026 / enforced globally Oct 30, 2026 is **OFF** — requires explicit `GRANT ... TO service_role` if FastAPI uses the Data API.)*
- [ ] Keep [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql) unmodified as the audited baseline; record any approved post-preflight delta (such as `service_role` grants) as a separate audited snippet or `v3` file.

---

## Section 2 — Read-Only Preflight Discovery SQL (Run First, Safe to Execute When Connected)

Run these **read-only** queries against the target Supabase database and review all outputs before approving execution:

```sql
-- 1. Confirm PostgreSQL version (MUST be 15.0 or higher; 17+ is current default)
select version(), current_setting('server_version_num')::int as server_version_num;

-- 2. Check existing tables in public or private schemas (conflict check)
select table_schema, table_name, table_type
from information_schema.tables
where table_schema in ('public', 'private')
order by table_schema, table_name;

-- 3. Check existing functions in private schema or matching BriefReady names
select n.nspname as schema_name, p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'private'
   or (n.nspname = 'public' and p.proname in (
        'set_updated_at', 'prevent_owner_change', 'prevent_project_move',
        'prevent_created_at_change', 'prevent_profile_id_change',
        'prevent_analysis_history_mutation', 'enforce_project_status',
        'enforce_requirement_provenance', 'enforce_deliverable_provenance',
        'enforce_question_provenance', 'sync_deliverable_completed_at',
        'validate_project_brief_jsonb', 'sanitize_profile_display_name',
        'sanitize_profile_avatar_url', 'handle_new_user'
      ))
order by 1, 2;

-- 4. Check existing triggers on auth.users or target public tables
select event_object_schema, event_object_table, trigger_name, action_timing, event_manipulation
from information_schema.triggers
where (event_object_schema = 'auth' and event_object_table = 'users')
   or (event_object_schema = 'public' and event_object_table in (
        'profiles', 'projects', 'analysis_history', 'project_briefs',
        'requirements', 'deliverables', 'clarification_questions'
      ))
order by 1, 2, 3;

-- 5. Check existing RLS policies on target public tables
select schemaname, tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles', 'projects', 'analysis_history', 'project_briefs',
    'requirements', 'deliverables', 'clarification_questions'
  )
order by 1, 2, 3;

-- 6. Check existing auth.users count (backfill impact)
select count(*) as existing_auth_users from auth.users;

-- 7. Check default privileges on public tables for API roles
select
  r.rolname,
  defaclobjtype,
  defaclacl
from pg_default_acl d
join pg_namespace n on n.oid = d.defaclnamespace
join pg_roles r on r.oid = d.defaclrole
where n.nspname = 'public'
order by 1, 2;

-- 8. Confirm standard_conforming_strings is ON (required for avatar_url regex literal)
select current_setting('standard_conforming_strings') as standard_conforming_strings;
```

### Preflight Decision Gate

- [ ] `server_version_num >= 150000` (if `< 150000`, **STOP** — column-list `ON DELETE SET NULL (<col>)` will fail).
- [ ] `standard_conforming_strings = 'on'`.
- [ ] **Fresh database path:** Query 2 returns `0` rows matching the 7 BriefReady tables and `private` schema is absent → safe to execute `v2.sql` as a single transaction.
- [ ] **Existing database path:** If **any** of the 7 tables or `private` functions already exist → **STOP**. Do **not** blindly run `v2.sql`; review existing columns/data/constraints and author an explicit incremental upgrade migration first.
- [ ] Note `existing_auth_users` count: if `> 0`, confirm backfilling `public.profiles` with sanitized `display_name`/`avatar_url` is expected.

---

## Section 3 — Migration Execution Steps (Only After Explicit Approval)

- [ ] Execute [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql) wrapped in an explicit transaction (`begin;` ... `<full v2.sql>` ... `commit;`) via Supabase SQL Editor or approved CLI/MCP workflow. *(All statements in `v2.sql` are transactional in PostgreSQL 15+.)*
- [ ] Confirm zero SQL errors or warnings.
- [ ] **Check `service_role` privileges** (2026 Supabase breaking change):

```sql
select
  table_name,
  has_table_privilege('service_role', 'public.' || table_name, 'SELECT') as sr_select,
  has_table_privilege('service_role', 'public.' || table_name, 'INSERT') as sr_insert,
  has_table_privilege('service_role', 'public.' || table_name, 'UPDATE') as sr_update,
  has_table_privilege('service_role', 'public.' || table_name, 'DELETE') as sr_delete
from (values
  ('profiles'), ('projects'), ('analysis_history'), ('project_briefs'),
  ('requirements'), ('deliverables'), ('clarification_questions')
) as t(table_name);
```

- [ ] If any required `service_role` privilege is `false` **and** FastAPI (Phase 4.5) will write via the Supabase Data API, review and approve adding minimal explicit grants:

```sql
-- Optional patch ONLY if preflight shows service_role lacks grants AND FastAPI uses Data API
grant select on table public.profiles to service_role;
grant select, insert on table public.analysis_history to service_role; -- omit UPDATE (append-only)
grant select, insert, update, delete on table public.projects to service_role;
grant select, insert, update, delete on table public.project_briefs to service_role;
grant select, insert, update, delete on table public.requirements to service_role;
grant select, insert, update, delete on table public.deliverables to service_role;
grant select, insert, update, delete on table public.clarification_questions to service_role;
```

- [ ] Confirm `anon` and `PUBLIC` have **zero** privileges on all 7 tables and `private` schema.

---

## Section 4 — Post-Migration Live Smoke Tests (Mandatory Before Phase 4.4)

Run with **two disposable test users** (User A and User B) and delete test records afterward:

- [ ] **Object counts:** Verify `7` tables in `public`, `15` functions in `private` (`1` `SECURITY DEFINER`: `handle_new_user`), `30` triggers (`1` on `auth.users`, `29` on `public.*`), `23` RLS policies (`TO authenticated`), `5` `ON DELETE SET NULL (<col>)` FKs.
- [ ] **Signup trigger (`F-01`, `F-29`):** Create User A with normal metadata and User B with malformed `raw_user_meta_data` (`avatar_url: "javascript:alert(1)"`, `"https://"`, `"https:///bad"`, and >1,000-char string; `display_name` with control chars). Both signups must succeed; malformed `avatar_url` must become `NULL` in `public.profiles`.
- [ ] **`avatar_url` regex runtime (`F-34a`):** Directly verify `~* '^https?://[^[:space:]/\\?#]+([:/?#][^[:space:]]*)?$'` accepts `https://example.com/a.png` & `https://lh3.googleusercontent.com/a/x=s96-c` and rejects `https://`, `https://a`, `https:///path`, `https://example.com\evil`, and `https://example.com/a b`.
- [ ] **Cross-user RLS isolation:** With User B's JWT, `SELECT`, `UPDATE`, and `DELETE` against User A's `projects`, `project_briefs`, `requirements`, `deliverables`, `clarification_questions`, `analysis_history`, and `profiles` must return `0` rows / fail. Attempt attaching User B's child record to User A's `project_id` → must fail composite FK.
- [ ] **Privilege checks (`F-03`, `F-04`, `F-33b`):**
  - `anon` JWT cannot read or write any table (`42501`).
  - `authenticated` cannot `TRUNCATE` any table (`42501`).
  - `authenticated` cannot `INSERT`, `UPDATE`, or `DELETE` `analysis_history` (`42501`).
  - `authenticated` cannot `INSERT` `projects` with `status = 'analyzed'` (`42501`).
  - `authenticated` cannot `UPDATE` `projects.status = 'analyzed'` when `latest_analysis_id IS NULL` (`42501`).
  - `authenticated` cannot set `origin` or `analysis_id` directly on `requirements`, `deliverables`, or `clarification_questions` (`42501`).
- [ ] **`project_briefs` JSONB trigger (`F-30`, `F-32`, `F-34b`):**
  - Authenticated `INSERT` with `scope: [{"id":"u1","text":"Home page","origin":"user"}]` → **SUCCEEDS** (proves zero `permission denied for schema private`!).
  - Authenticated `INSERT` with `origin: "ai"` → **FAILS (`42501`)**.
  - Authenticated `UPDATE` adding extra key `{"id":"u2","text":"X","origin":"user","extra":1}` → **FAILS (`22023`)**.
  - Authenticated `UPDATE` duplicating an `id` → **FAILS (`22023`)**.
  - Seed an `origin: "ai"` bullet via trusted backend/`postgres`: authenticated `UPDATE` keeping it verbatim → **SUCCEEDS**; reordering it → **SUCCEEDS**; deleting it → **SUCCEEDS**; modifying its `text` while keeping `origin: "ai"` → **FAILS (`42501`)**; modifying its `text` and flipping `origin: "user"` → **SUCCEEDS**.
- [ ] **Substantive edit downgrade (`F-33a`):** Seed an `origin: "ai"` requirement, deliverable, and clarification question via `postgres`:
  - Toggle `deliverables.status` (`pending` → `completed`) → `completed_at` auto-populates (`F-08`), `origin` **stays `'ai'`**, `analysis_id` preserved.
  - Edit `deliverables.title` as User A → `origin` auto-flips to `'user'`, `analysis_id` becomes `NULL`.
  - Edit `requirements.requirement` or `clarification_questions.question` as User A → `origin` auto-flips to `'user'`, `analysis_id` becomes `NULL`.
  - Update `sort_order` only as User A → `origin` **stays `'ai'`**.
- [ ] **Anti-hallucination evidence constraints (`F-09`):** `MISSING` with non-null `source_excerpt` → fails CHECK; `CONFIRMED` with blank `source_excerpt` or non-null `issue`/`reason` → fails CHECK; `UNCLEAR` with blank `issue` → fails CHECK.
- [ ] **Supabase Advisors:** Run **Security Advisor** and **Performance Advisor** (Dashboard or `get_advisors` MCP / `supabase db advisors`) and resolve any newly flagged findings (expect `0` critical/error warnings).
- [ ] **Baseline migration record:** If adopting Supabase CLI migrations, capture/sync the applied state cleanly in Phase 4.3/4.4 so future changes remain versioned.
- [ ] **Clean up disposable smoke-test users/projects.**
