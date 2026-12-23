# BriefReady — Phase 4.3 Live Database Preflight Report

> **Target Project:** `BriefReady` (`mtrryzpwamgavhxagxur`) — Organization `Aadav` (`fmlvhqycmjdeswofwtte`), Region `ap-south-1` (Mumbai)
> **Approved Candidate Reviewed:** [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql)
> **Execution Mode:** **STRICTLY READ-ONLY.** Only `SELECT` queries and read-only MCP metadata inspections were executed. Zero `CREATE`, `ALTER`, `DROP`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `GRANT`, or `REVOKE` statements were run. Auth settings, project config, and `.env` files were untouched. Zero credentials or secrets were exposed.

---

## 1. Executive Summary

The newly created **`BriefReady`** project (`mtrryzpwamgavhxagxur`) is **clean, empty, healthy, and fully compatible** with [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql) for a fresh single-transaction migration.

- **Conflicts found:** **None (`0`)**
- **PostgreSQL compatibility:** **Confirmed (`PostgreSQL 17.12`, `server_version_num = 170012`)**
- **PG 17 catalog & regex checks:** **Passed (`12/12` `pg_catalog`/`auth` functions exist; `nullif`/`coalesce` confirmed absent from `pg_proc`; `18/18` live regex vectors passed)**
- **Security Advisors:** **`0` lints** (Security, Performance, Health)
- **Migration runner privileges:** **Confirmed** (`postgres` can create schemas, create in `public`, and attach triggers on `auth.users`)
- **Recommendation:** Ready to request explicit user approval for **Phase 4.3B** migration execution (single atomic `BEGIN; ... COMMIT;` transaction + post-migration smoke tests).

---

## 2. Actual Live Inspection Results

### 2.1 Engine, Settings & Runner Capabilities

| Check | Live Value | Assessment |
| --- | --- | --- |
| `version()` | `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit` | **PASS** — exceeds PG 15+ minimum |
| `server_version_num` | `170012` | **PASS** |
| `standard_conforming_strings` | `on` | **PASS** — required for `avatar_url` regex literal |
| `TimeZone` (session) | `UTC` | **PASS** *(and `v2.sql` already uses `now()` / `pg_catalog.now()` so non-UTC sessions are safe too)* |
| `current_database()` / `current_user` / `session_user` | `postgres` / `postgres` / `postgres` | **PASS** |
| `can_create_schema` (`CREATE` on db) | `true` | **PASS** — can create `private` schema |
| `can_create_in_public` | `true` | **PASS** |
| `can_trigger_auth_users` | `true` | **PASS** — can attach `trg_auth_users_create_profile` on `auth.users` |
| `can_select_auth_users` | `true` | **PASS** — can run idempotent `profiles` backfill |

### 2.2 Existing Schemas, Objects & Migrations (Conflict Check)

| Object Type | Count / Live State | Conflict with `v2.sql`? |
| --- | --- | --- |
| Non-system schemas | `auth`, `extensions`, `graphql`, `graphql_public`, `pgbouncer`, `public`, `realtime`, `storage`, `vault` (`private` does **not** exist) | **None** |
| Tables in `public` / `private` | **`0`** | **None** |
| Views in `public` / `private` | **`0`** | **None** |
| Sequences in `public` / `private` | **`0`** | **None** |
| Functions in `private` or colliding names in `public` | **`0`** | **None** |
| Triggers on `auth.users`, `public.*`, `private.*` | **`0`** | **None** |
| RLS policies on `public.*`, `private.*` | **`0`** | **None** |
| Applied Supabase migrations (`list_migrations`) | **`0`** | **None** |
| `auth` schema tables / `auth.schema_migrations` | `27` tables / `85` migrations | **Healthy & initialized** |
| `auth.users` rows | **`0`** | **Clean** — backfill inserts `0` rows |
| Installed extensions | `plpgsql` (`1.0`, `pg_catalog`), `supabase_vault` (`0.3.2`, `vault`), `pgcrypto` (`1.3`, `extensions`), `pg_stat_statements` (`1.11`, `extensions`), `uuid-ossp` (`1.1`, `extensions`) | **None** — `pgcrypto` is already in `extensions` (matches `F-06` removing `create extension pgcrypto` from `public`) |
| Advisors (`security` / `performance` / `health`) | `0` / `0` / `0` lints | **Clean baseline** |

### 2.3 Database Roles & Schema Privileges

| Role | `rolsuper` | `rolbypassrls` | `rolcanlogin` | `rolinherit` | `public` `USAGE` | `public` `CREATE` | `auth` `USAGE` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `anon` | `false` | `false` | `false` | `true` | `true` | `false` | `true` |
| `authenticated` | `false` | `false` | `false` | `true` | `true` | `false` | `true` |
| `authenticator` | `false` | `false` | `true` | `false` | `true` | `false` | `false` |
| `postgres` | `false` | `true` | `true` | `true` | `true` | `true` | `true` |
| `service_role` | `false` | `true` | `false` | `true` | `true` | `false` | `true` |
| `supabase_admin` | `true` | `true` | `true` | `true` | `true` | `true` | `true` |
| `supabase_auth_admin` | `false` | `false` | `true` | `false` | `true` | `false` | `true` |

### 2.4 Data API Default Grants (`pg_default_acl` on `public`)

Live query returned active default ACLs for both `postgres` and `supabase_admin` in schema `public`:

| Creator Role | Object Type | Default ACL |
| --- | --- | --- |
| `postgres` | Tables (`r`) | `{postgres=arwdDxtm/postgres, anon=arwdDxtm/postgres, authenticated=arwdDxtm/postgres, service_role=arwdDxtm/postgres}` |
| `postgres` | Functions (`f`) | `{postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres}` |
| `postgres` | Sequences (`S`) | `{postgres=rwU/postgres, anon=rwU/postgres, authenticated=rwU/postgres, service_role=rwU/postgres}` |
| `supabase_admin` | Tables (`r`) | `{postgres=arwdDxtm/supabase_admin, anon=arwdDxtm/supabase_admin, authenticated=arwdDxtm/supabase_admin, service_role=arwdDxtm/supabase_admin}` |
| `supabase_admin` | Functions (`f`) | `{postgres=X/supabase_admin, anon=X/supabase_admin, authenticated=X/supabase_admin, service_role=X/supabase_admin}` |
| `supabase_admin` | Sequences (`S`) | `{postgres=rwU/supabase_admin, anon=rwU/supabase_admin, authenticated=rwU/supabase_admin, service_role=rwU/supabase_admin}` |

**Key security insights from live `pg_default_acl`:**
1. **`F-03` confirmed essential on this exact project:** Newly created `public` tables **DO** receive default `arwdDxtm` (`INSERT`, `SELECT`, `UPDATE`, `DELETE`, **`TRUNCATE`**, `REFERENCES`, `TRIGGER`, PG 17 **`MAINTAIN`**) for **`anon`**, **`authenticated`**, and **`service_role`**. `v2.sql`'s `REVOKE ALL ON TABLE public.<t> FROM public, anon, authenticated;` cleanly removes every one of those excessive privileges (including `TRUNCATE`, which bypasses RLS, and PG 17 `MAINTAIN`).
2. **`service_role` currently receives default grants on this project** (contrary to the worst-case opt-out assumption noted earlier, this specific project's `pg_default_acl` still includes `service_role=arwdDxtm`). Still, verify `has_table_privilege('service_role', ...)` immediately post-migration, and consider adding explicit least-privilege `service_role` grants in a future migration if migrating to another project with automatic Data API exposure turned off. *(Note: `service_role` also gets default `MAINTAIN`/`TRUNCATE`/`UPDATE` on `analysis_history`, though `trg_analysis_history_no_update` blocks `UPDATE` even for privileged roles.)*

### 2.5 Live PostgreSQL 17.12 Catalog & Regex Verification (`SELECT` Only)

- **Catalog function check (`pg_proc`):** All **12** referenced built-in / Supabase functions exist on PG `17.12`:
  - `auth.uid` (`1` overload)
  - `pg_catalog.array_append` (`1`), `btrim` (`3`), `char_length` (`2`), `gen_random_uuid` (`1`), `jsonb_array_elements` (`1`), `jsonb_array_length` (`1`), `jsonb_typeof` (`1`), `left` (`1`), `now` (`1`), `pg_column_size` (`1`), `regexp_replace` (`5`)
  - `nullif` and `coalesce` confirmed **absent** from `pg_proc` (confirming `F-29` unqualified syntax fix is required on PG `17.12`).
- **Live `avatar_url` regex test (`F-34a`) using the exact `v2.sql` expression:**
  - Batch 1 (`15` URL vectors: `https://`, `http://`, `https://a`, `https:///path`, `https://?x=1`, `https://#frag`, `javascript:alert(1)`, space, newline, normal `https://example.com/a.png`, Google/GitHub avatar URLs, `http://localhost:3000/avatar.png`, `https://[::1]/a.png`, `https://a.b`): **`15 / 15` PASSED**
  - Batch 2 (`3` backslash/control vectors: `https://example.com\evil`, `https://bad\host.com/a.png`, `https://example.com/\x01a.png`): **`3 / 3` REJECTED (`matches: false`)**
  - **Total: `18 / 18` live PG `17.12` regex assertions passed.** *(Note: `current_setting('regex_flavor', true)` returned `null` because the legacy GUC does not exist in PG 17 — PG 17 defaults to ARE.)*

---

## 3. Migration Compatibility & Permission Requirements

- **Compatibility:** **`v2.sql` is 100% compatible** with this project's `PostgreSQL 17.12` engine, `standard_conforming_strings = 'on'`, `extensions` layout, and empty `public`/`private` schemas.
- **No `pgcrypto` conflict:** Already installed in `extensions`; `v2.sql` does not install anything into `public`.
- **Execution strategy:** Safe as a **fresh database migration** wrapped in a single atomic transaction (or via Supabase `apply_migration` once explicitly approved, so migration history tracks it cleanly!).
- **Permission requirements satisfied:**
  - `postgres` has `CREATE` on database `postgres` (`private` schema), `CREATE` on `public`, `TRIGGER` on `auth.users`, and `SELECT` on `auth.users`.
  - `private.handle_new_user()` will be owned by `postgres` (`SECURITY DEFINER`, `SET search_path = ''`), and `supabase_auth_admin` has `USAGE` on `auth` and `public`.
  - `private` schema and functions will have `ALL` / `EXECUTE` revoked from `public`, `anon`, and `authenticated`.

---

## 4. Unverified Assumptions (Cannot Confirm Without Executing DDL / Auth Flow)

Because this preflight ran strictly read-only `SELECT` statements:

1. **Actual runtime firing of `trg_auth_users_create_profile`** during a real Supabase Auth signup executed by `supabase_auth_admin` (including malformed `raw_user_meta_data` handling).
2. **Actual `CREATE TABLE` / `CREATE TRIGGER` / `DO $$` execution** of `v2.sql` end-to-end on PG `17.12` (including `ON DELETE SET NULL (<col>)` cascade execution).
3. **Live PostgREST behavior** under `anon` JWT, User A JWT, and User B JWT (column-level grant errors, `project_briefs` JSONB `F-32`/`F-34b` rejections, `F-33a` auto-downgrade with `Prefer: return=representation`, `F-33b` `status='analyzed'` guard, `deliverables.completed_at` sync, and cross-user isolation).
4. **Live `supabase_admin` / Dashboard Auth settings** (Email/Password signup enabled, email confirmation setting, Google OAuth, password reset redirect URLs, Data API `Automatically expose new tables` UI toggle).
5. **Whether `apply_migration` vs `BEGIN; ... COMMIT;` via `execute_sql` fits your migration workflow:** Note the Supabase skill guidance (`apply_migration` records a permanent entry in `supabase_migrations.schema_migrations` — ideal once ready to finalize, while `v2.sql` itself is already audited and ready for either `execute_sql` inside a transaction or `apply_migration` followed by live smoke tests and Advisors).
6. **Hardening option for `service_role`:** Consider later whether `service_role` should stay with default table grants or explicitly lose `UPDATE`/`DELETE`/`TRUNCATE` on `analysis_history` (even though `trg_analysis_history_no_update` already blocks `UPDATE`).

---

## 5. Recommended Next Steps

1. **Review and approve executing [phase4_schema_design_final_candidate_v2.sql](phase4_schema_design_final_candidate_v2.sql)** on **`BriefReady` (`mtrryzpwamgavhxagxur`)**.
   - **Recommended approach:** Apply `v2.sql` cleanly as the initial schema migration (`briefready_initial_schema_v2`), **do not** modify `v2.sql`, and **immediately run** the Section 4 post-migration live smoke tests in [phase4_3_migration_checklist.md](phase4_3_migration_checklist.md) (object counts, `service_role` privilege check, `anon`/`authenticated` denials, 2-user RLS test, `auth.users` trigger test, `F-32`/`F-33`/`F-34` attack simulation, and `get_advisors` security/performance check).
2. **After verification passes:** Clean up any disposable test users/rows and update local `.env` / `.env.local` in **Phase 4.4** (never committing secrets or pasting them in chat).

*Stopped cleanly as requested — no migration or mutating SQL was executed.*
