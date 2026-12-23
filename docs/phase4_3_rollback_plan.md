# BriefReady — Phase 4.3 Rollback Plan

> **Scope:** Recovery procedures for [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql).
> **Golden Rule:** Never run destructive `DROP` statements against a database containing real user data without first taking and verifying a backup. `auth.users` rows are **never** deleted by any rollback procedure below.

---

## Scenario 1 — Failure During Migration Execution (Atomic Transaction Rollback)

Because every statement in [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql) is transactional in PostgreSQL 15+ (no `CREATE INDEX CONCURRENTLY`, no `VACUUM`, no `ALTER SYSTEM`), wrap execution inside:

```sql
begin;
-- <contents of phase4_schema_design_final_candidate_v2.sql>
commit;
```

- **If any statement fails:** Execute `rollback;` (or let the SQL client abort the transaction automatically).
- **Result:** Zero partial tables, triggers, policies, functions, or grants remain in the database. No cleanup needed.

---

## Scenario 2 — Rollback After Successful Execution on a Fresh / Test Database (Zero Real User Data)

Use **only** when:
1. All 7 tables and the `private` schema were newly created by `v2.sql` (verified by preflight queries returning `0` pre-existing objects), **AND**
2. Zero production/real user data exists in the 7 tables (disposable smoke-test rows only).

```sql
-- WARNING: DESTRUCTIVE TO BRIEFREADY PUBLIC TABLES ONLY (does NOT touch auth.users).
-- Run ONLY after confirming zero real user data exists and verifying table names.

begin;

-- 1. Remove trigger on auth.users (leaves auth.users accounts completely untouched)
drop trigger if exists trg_auth_users_create_profile on auth.users;

-- 2. Break circular FK before dropping projects & analysis_history
alter table if exists public.projects
  drop constraint if exists projects_latest_analysis_fkey;

-- 3. Drop child tables first, then parent tables (no blind CASCADE)
drop table if exists public.clarification_questions;
drop table if exists public.deliverables;
drop table if exists public.requirements;
drop table if exists public.project_briefs;
drop table if exists public.analysis_history;
drop table if exists public.projects;
drop table if exists public.profiles;

-- 4. Drop BriefReady private functions (only those created by v2.sql)
drop function if exists private.handle_new_user();
drop function if exists private.sanitize_profile_avatar_url(jsonb);
drop function if exists private.sanitize_profile_display_name(jsonb);
drop function if exists private.validate_project_brief_jsonb();
drop function if exists private.sync_deliverable_completed_at();
drop function if exists private.enforce_question_provenance();
drop function if exists private.enforce_deliverable_provenance();
drop function if exists private.enforce_requirement_provenance();
drop function if exists private.enforce_project_status();
drop function if exists private.prevent_analysis_history_mutation();
drop function if exists private.prevent_profile_id_change();
drop function if exists private.prevent_created_at_change();
drop function if exists private.prevent_project_move();
drop function if exists private.prevent_owner_change();
drop function if exists private.set_updated_at();

-- Also drop superseded draft helpers if they ever existed
drop function if exists private.validate_brief_item_array(jsonb, text);
drop function if exists private.prevent_origin_escalation();

-- 5. Drop private schema ONLY if completely empty (fails safely if other objects exist)
drop schema if exists private restrict;

commit;
```

**Post-rollback verification:** Re-run preflight queries 2–5 from [phase4_3_migration_checklist.md](phase4_3_migration_checklist.md) and confirm `0` BriefReady objects remain while `auth.users` count is unchanged.

---

## Scenario 3 — Rollback After Real User Data Exists (Non-Destructive)

If users have already saved projects, briefs, requirements, deliverables, clarification questions, or analysis history:

1. **Do NOT execute Scenario 2 (`DROP TABLE`).**
2. **Immediately halt writes** (disable API routes / maintenance flag in app) and **freeze direct API access if security-critical**:
   ```sql
   revoke insert, update, delete on table
     public.profiles, public.projects, public.project_briefs,
     public.requirements, public.deliverables, public.clarification_questions
   from authenticated;
   ```
   *(Preserves `SELECT` if read-only access is safe, or revoke `SELECT` too during incident containment.)*
3. **Export a verified backup** (`pg_dump` or Supabase Dashboard backup/snapshot) before altering schema or data.
4. **Choose the least destructive recovery path:**
   - **Targeted bug in a trigger/function/policy:** Deploy a **forward-fix SQL patch** (`CREATE OR REPLACE FUNCTION`, `ALTER POLICY` / `DROP POLICY` + `CREATE POLICY`) tested on staging first — zero data loss.
   - **Severe corruption / unwanted data mutation:** Restore to a pre-migration timestamp via **Supabase Point-in-Time Recovery (PITR)** (if enabled on the plan) or restore the pre-migration Dashboard backup into a separate recovery project and reconcile rows.
5. **Re-run smoke tests and Supabase Advisors** before re-enabling write privileges.

---

## Scenario 4 — Irreversible Actions / Limitations to Keep in Mind

| Action | Reversible Without Backup? | Notes |
| --- | --- | --- |
| DDL failure inside `BEGIN; ... COMMIT;` | **Yes** | Automatic atomic rollback |
| Overwriting a pre-existing function, trigger, or policy on an occupied DB | **No** | Prevented only by running read-only preflight queries first and backing up definitions |
| `DROP TABLE` on populated tables | **No** | Requires Dashboard backup / `pg_dump` / PITR |
| `DELETE` / `TRUNCATE` of rows | **No** | `authenticated` has no `TRUNCATE`, and no `DELETE` on `analysis_history`, but privileged mistakes require backups |
| `auth.users` signup trigger backfilling `public.profiles` | **Yes (on fresh DB)** | Only touches `public.profiles`; `auth.users` is never altered |
| Dropping `trg_auth_users_create_profile` while keeping app open | **Partial** | New signups after drop won't auto-create `public.profiles` rows; re-running the idempotent backfill restores missing rows |

---

## Emergency Contacts & Evidence Preservation

Before executing any rollback on an incident, save:
1. Exact PostgreSQL error code (`SQLSTATE`, e.g., `42501`, `22023`, `23503`) and message (never log JWTs, API keys, or connection strings).
2. Supabase Dashboard Logs Explorer snapshot around the failing timestamp.
3. Current counts across `auth.users` and all 7 `public` tables (`SELECT count(*)`).
