-- ============================================================================
-- BriefReady — Phase 4.2 FINAL CANDIDATE Supabase / PostgreSQL Schema Migration
-- ============================================================================
-- STATUS: FINAL CANDIDATE PROPOSAL — DO NOT EXECUTE UNTIL PHASE 4.3 APPROVAL.
-- Target: Supabase PostgreSQL 15+ (uses PG 15 column-list ON DELETE SET NULL).
--
-- Preserved Prior Versions:
--   - Original proposal: docs/phase4_schema_design.sql           (untouched)
--   - Reviewed proposal: docs/phase4_schema_design_reviewed.sql  (untouched)
--   - Audit report:      docs/phase4_database_audit_report.md    (updated)
--
-- Corrections Included (cumulative from original + re-audit):
--   [F-01 CRITICAL] Sanitize raw_user_meta_data (avatar_url / display_name) in
--                   private.handle_new_user() so malformed signup metadata can
--                   never abort INSERT INTO auth.users.
--   [F-02 HIGH]     Replace timezone('utc', now()) with now() / pg_catalog.now()
--                   across all timestamptz defaults and set_updated_at().
--   [F-03 HIGH]     REVOKE ALL FROM public, anon, authenticated BEFORE scoped
--                   GRANTs to remove default TRUNCATE / REFERENCES / TRIGGER
--                   privileges (TRUNCATE bypasses RLS in PostgreSQL).
--   [F-04 HIGH]     Restrict analysis_history to SELECT-only for authenticated
--                   (append-only audit trail written solely by FastAPI after
--                   JWT + verbatim excerpt check); block UPDATE via trigger;
--                   use column-level INSERT/UPDATE grants on mutable tables.
--   [F-05 MEDIUM]   Add pg_column_size() bounds on all JSONB columns and a
--                   BEFORE INSERT/UPDATE trigger validating project_briefs JSONB
--                   array elements as {id, text, origin} (origin in 'ai','user').
--   [F-06 MEDIUM]   Remove unnecessary `create extension pgcrypto` (gen_random_uuid
--                   is built into PostgreSQL 13+; avoids Advisor 0014 warning).
--   [F-07 MEDIUM]   Idempotent backfill of public.profiles for pre-existing
--                   auth.users rows.
--   [F-08 MEDIUM]   Add private.sync_deliverable_completed_at() trigger and
--                   strict status <-> completed_at consistency CHECK constraint.
--   [F-09 MEDIUM]   Tighten requirements_classification_evidence_check so unused
--                   columns (issue/reason) must be NULL for incompatible buckets.
--   [F-10 LOW]      Enforce btrim() on profiles.display_name, total char cap on
--                   original_request matching Pydantic, and immutable created_at.
--   [F-11 LOW]      Add partial active-project index; document semantic priority
--                   sorting and FOR UPDATE serialization of run_number.
--   [F-29 HIGH]     Fix invalid pg_catalog.nullif(...) calls in
--                   private.sanitize_profile_display_name() and
--                   private.sanitize_profile_avatar_url() -> unqualified nullif(...)
--                   because NULLIF is a special SQL grammar construct (AEXPR_NULLIF),
--                   not a pg_proc function.
--   [F-30 CRITICAL] Inline JSONB array validation directly inside
--                   private.validate_project_brief_jsonb() (removes cross-function
--                   call to private.validate_brief_item_array() from a SECURITY
--                   INVOKER trigger, which otherwise would fail for authenticated
--                   with `permission denied for schema private`!).
--   [F-31 LOW]      Set origin DEFAULT 'user' directly inside CREATE TABLE for
--                   requirements and clarification_questions (removing redundant
--                   confusing CREATE default 'ai' + trailing ALTER default 'user').
--
-- Backend Trust Boundary Note (Phase 4.4 / 4.5):
--   - Normal user CRUD runs under the caller's verified Supabase JWT (RLS enforced).
--   - Verified AI analysis saves (writing analysis_history + initial origin='ai'
--     rows atomically inside one transaction with SELECT ... FOR UPDATE on
--     public.projects to serialize run_number) run from FastAPI using the
--     backend-only service_role / trusted DB pool strictly AFTER verifying the
--     caller's Bearer JWT and asserting project.user_id == verified_jwt.sub.
--   - SUPABASE_SERVICE_ROLE_KEY and SUPABASE_DB_URL MUST NEVER enter frontend code.
-- ============================================================================

-- Non-exposed schema for privileged trigger helper functions.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
alter default privileges in schema private
  revoke all on functions from public, anon, authenticated;

-- Remove superseded helper from earlier reviewed proposal if present.
drop function if exists private.validate_brief_item_array(jsonb, text);

-- ----------------------------------------------------------------------------
-- Private Trigger & Sanitization Functions
-- ----------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

create or replace function private.prevent_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'Changing record ownership (user_id) is forbidden.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.prevent_project_move()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.project_id is distinct from old.project_id then
    raise exception 'Moving a child record to another project (project_id) is forbidden.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.prevent_created_at_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.created_at is distinct from old.created_at then
    raise exception 'Modifying created_at is forbidden.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.prevent_profile_id_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'Changing profile id is forbidden.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.prevent_analysis_history_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'analysis_history is append-only and cannot be updated.'
    using errcode = '42501';
end;
$$;

create or replace function private.prevent_origin_escalation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.origin is distinct from old.origin then
    raise exception 'Changing item origin after creation is forbidden.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Keeps deliverables.completed_at synchronized with status transitions.
create or replace function private.sync_deliverable_completed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'completed' and new.completed_at is null then
    new.completed_at = pg_catalog.now();
  elsif new.status = 'pending' then
    new.completed_at = null;
  end if;
  return new;
end;
$$;

-- Validates canonical {id, text, origin} JSONB item arrays on public.project_briefs.
-- Self-contained (no calls to other private.* helpers) so it runs cleanly as
-- SECURITY INVOKER even though `private` schema is completely closed to API roles.
create or replace function private.validate_project_brief_jsonb()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_field text;
  v_arr jsonb;
  v_elem jsonb;
  v_id text;
  v_text text;
  v_origin text;
begin
  foreach v_field in array array[
    'scope',
    'features',
    'content_requirements',
    'acceptance_criteria',
    'pending_clarifications'
  ]
  loop
    v_arr := case v_field
      when 'scope' then new.scope
      when 'features' then new.features
      when 'content_requirements' then new.content_requirements
      when 'acceptance_criteria' then new.acceptance_criteria
      when 'pending_clarifications' then new.pending_clarifications
    end;

    if pg_catalog.jsonb_typeof(v_arr) is distinct from 'array' then
      raise exception 'project_briefs.% must be a JSON array.', v_field
        using errcode = '22P02';
    end if;

    if pg_catalog.jsonb_array_length(v_arr) > 100 then
      raise exception 'project_briefs.% cannot exceed 100 items.', v_field
        using errcode = '22023';
    end if;

    for v_elem in select pg_catalog.jsonb_array_elements(v_arr)
    loop
      if pg_catalog.jsonb_typeof(v_elem) is distinct from 'object' then
        raise exception 'Each element in project_briefs.% must be an object with id, text, and origin.', v_field
          using errcode = '22P02';
      end if;

      if pg_catalog.jsonb_typeof(v_elem -> 'id') is distinct from 'string'
         or pg_catalog.jsonb_typeof(v_elem -> 'text') is distinct from 'string'
         or pg_catalog.jsonb_typeof(v_elem -> 'origin') is distinct from 'string' then
        raise exception 'Each element in project_briefs.% must contain string id, text, and origin fields.', v_field
          using errcode = '22P02';
      end if;

      v_id := pg_catalog.btrim(v_elem ->> 'id');
      v_text := pg_catalog.btrim(v_elem ->> 'text');
      v_origin := v_elem ->> 'origin';

      if v_id is null or pg_catalog.char_length(v_id) < 1 or pg_catalog.char_length(v_id) > 120 then
        raise exception 'Element id in project_briefs.% must be 1..120 characters.', v_field
          using errcode = '22023';
      end if;

      if v_text is null or pg_catalog.char_length(v_text) < 1 or pg_catalog.char_length(v_text) > 2000 then
        raise exception 'Element text in project_briefs.% must be 1..2000 characters.', v_field
          using errcode = '22023';
      end if;

      if v_origin not in ('ai', 'user') then
        raise exception 'Element origin in project_briefs.% must be ai or user (sample data cannot be persisted).', v_field
          using errcode = '22023';
      end if;
    end loop;
  end loop;

  return new;
end;
$$;

-- Sanitization helpers invoked only by SECURITY DEFINER private.handle_new_user()
-- and by the migration-time backfill running as the migration owner.
-- Note: NULLIF and COALESCE are special SQL expressions (not pg_proc functions)
-- and MUST remain unqualified.
create or replace function private.sanitize_profile_display_name(p_meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    pg_catalog.btrim(
      pg_catalog.left(
        pg_catalog.btrim(
          pg_catalog.regexp_replace(
            coalesce(p_meta ->> 'full_name', p_meta ->> 'name', ''),
            '[[:cntrl:]]+',
            ' ',
            'g'
          )
        ),
        120
      )
    ),
    ''
  );
$$;

create or replace function private.sanitize_profile_avatar_url(p_meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when pg_catalog.char_length(v.url) between 8 and 1000
         and v.url ~* '^https?://'
      then v.url
    else null
  end
  from (
    select nullif(pg_catalog.btrim(coalesce(p_meta ->> 'avatar_url', '')), '') as url
  ) as v;
$$;

-- Automatically provisions a minimal public.profiles row when a new auth user signs up.
-- Never fails auth.users insertion on malformed client-supplied raw_user_meta_data.
-- Keeps email canonically inside auth.users (avoiding duplicate/stale PII in public).
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    private.sanitize_profile_display_name(new.raw_user_meta_data),
    private.sanitize_profile_avatar_url(new.raw_user_meta_data)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. profiles
--    1-to-1 extension of auth.users. Never stores roles/authorization claims
--    (authorization stays strictly in auth.users.id / raw_app_meta_data).
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (
    display_name is null or char_length(btrim(display_name)) between 1 and 120
  ),
  avatar_url text check (
    avatar_url is null
    or (char_length(avatar_url) <= 1000 and avatar_url ~* '^https?://')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. projects
--    Top-level user-owned project record holding the original client request.
-- ----------------------------------------------------------------------------

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  original_request text not null check (
    char_length(original_request) <= 20000
    and char_length(btrim(original_request)) >= 10
  ),
  context_notes text check (context_notes is null or char_length(context_notes) <= 5000),
  project_summary text check (project_summary is null or char_length(project_summary) <= 4000),
  status text not null default 'draft' check (status in ('draft', 'analyzed', 'archived')),
  is_ai_generated boolean not null default false,
  latest_analysis_id uuid,
  last_analyzed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint projects_id_user_id_unique unique (id, user_id)
);

-- ----------------------------------------------------------------------------
-- 3. analysis_history
--    Immutable append-only audit log of every live AI analysis run (preserves
--    all Phase 3 provider/model/prompt/excerpt-validation/regeneration metadata).
--    Written exclusively by the trusted FastAPI backend after JWT + excerpt check.
-- ----------------------------------------------------------------------------

create table if not exists public.analysis_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  run_number integer not null check (run_number >= 1),
  original_request_snapshot text not null check (
    char_length(original_request_snapshot) <= 20000
    and char_length(btrim(original_request_snapshot)) >= 10
  ),
  project_title_snapshot text not null check (char_length(btrim(project_title_snapshot)) between 2 and 200),
  project_summary_snapshot text not null check (char_length(btrim(project_summary_snapshot)) between 5 and 4000),
  provider text not null check (char_length(btrim(provider)) between 1 and 60),
  model text not null check (char_length(btrim(model)) between 1 and 120),
  prompt_version text not null check (char_length(btrim(prompt_version)) between 1 and 50),
  excerpt_validation_passed boolean not null,
  regeneration_attempted boolean not null default false,
  warnings jsonb not null default '[]'::jsonb check (
    jsonb_typeof(warnings) = 'array' and pg_column_size(warnings) <= 16384
  ),
  brief_snapshot jsonb not null default '{}'::jsonb check (
    jsonb_typeof(brief_snapshot) = 'object' and pg_column_size(brief_snapshot) <= 65536
  ),
  analysis_snapshot jsonb not null default '{}'::jsonb check (
    jsonb_typeof(analysis_snapshot) = 'object' and pg_column_size(analysis_snapshot) <= 262144
  ),
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  created_at timestamptz not null default now(),
  constraint analysis_history_project_owner_fkey
    foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  constraint analysis_history_project_run_unique unique (project_id, run_number),
  constraint analysis_history_id_project_user_unique unique (id, project_id, user_id)
);

-- Link projects.latest_analysis_id safely (breaks circular CREATE TABLE dependency).
-- Requires PostgreSQL 15+ for column-list ON DELETE SET NULL (latest_analysis_id).
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'projects_latest_analysis_fkey'
      and conrelid = 'public.projects'::regclass
  ) then
    alter table public.projects
      add constraint projects_latest_analysis_fkey
      foreign key (latest_analysis_id, id, user_id)
      references public.analysis_history (id, project_id, user_id)
      on delete set null (latest_analysis_id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 4. project_briefs
--    Editable 1-to-1 project brief preserving all Phase 3 ProjectBriefDetails
--    fields and defaulting unresolved strings to 'To Be Confirmed'.
--    JSONB array columns store canonical [{id, text, origin}] objects (origin
--    strictly 'ai' or 'user'). Note: pending_clarifications holds editable brief
--    notes; canonical missing/unclear items remain in `requirements` and
--    `clarification_questions`.
-- ----------------------------------------------------------------------------

create table if not exists public.project_briefs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  source_analysis_id uuid,
  overview text not null default '' check (char_length(overview) <= 6000),
  objective text not null default 'To Be Confirmed' check (char_length(btrim(objective)) between 1 and 4000),
  target_audience text not null default 'To Be Confirmed' check (char_length(btrim(target_audience)) between 1 and 2000),
  deadline text not null default 'To Be Confirmed' check (char_length(btrim(deadline)) between 1 and 1000),
  constraints text not null default 'To Be Confirmed' check (char_length(btrim(constraints)) between 1 and 4000),
  responsibilities text not null default 'To Be Confirmed' check (char_length(btrim(responsibilities)) between 1 and 4000),
  scope jsonb not null default '[]'::jsonb check (
    jsonb_typeof(scope) = 'array' and pg_column_size(scope) <= 65536
  ),
  features jsonb not null default '[]'::jsonb check (
    jsonb_typeof(features) = 'array' and pg_column_size(features) <= 65536
  ),
  content_requirements jsonb not null default '[]'::jsonb check (
    jsonb_typeof(content_requirements) = 'array' and pg_column_size(content_requirements) <= 65536
  ),
  acceptance_criteria jsonb not null default '[]'::jsonb check (
    jsonb_typeof(acceptance_criteria) = 'array' and pg_column_size(acceptance_criteria) <= 65536
  ),
  pending_clarifications jsonb not null default '[]'::jsonb check (
    jsonb_typeof(pending_clarifications) = 'array' and pg_column_size(pending_clarifications) <= 65536
  ),
  is_ai_generated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_briefs_project_unique unique (project_id),
  constraint project_briefs_project_owner_fkey
    foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  constraint project_briefs_source_analysis_fkey
    foreign key (source_analysis_id, project_id, user_id)
    references public.analysis_history (id, project_id, user_id)
    on delete set null (source_analysis_id)
);

-- ----------------------------------------------------------------------------
-- 5. requirements
--    Unified table for CONFIRMED, UNCLEAR, and MISSING items with DB-level
--    anti-hallucination CHECK constraints matching BriefReady backend schemas.
--    Default origin is 'user'; FastAPI explicitly sets origin = 'ai' after JWT
--    and verbatim source-excerpt verification.
-- ----------------------------------------------------------------------------

create table if not exists public.requirements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  analysis_id uuid,
  classification text not null check (classification in ('CONFIRMED', 'UNCLEAR', 'MISSING')),
  requirement text not null check (char_length(btrim(requirement)) between 2 and 2000),
  source_excerpt text check (source_excerpt is null or char_length(source_excerpt) <= 2000),
  issue text check (issue is null or char_length(issue) <= 2000),
  reason text check (reason is null or char_length(reason) <= 2000),
  importance text not null check (importance in ('high', 'medium', 'low')),
  status_label text not null check (status_label in ('Confirmed', 'Unclear', 'To Be Confirmed')),
  origin text not null default 'user' check (origin in ('ai', 'user')),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint requirements_project_owner_fkey
    foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  constraint requirements_analysis_fkey
    foreign key (analysis_id, project_id, user_id)
    references public.analysis_history (id, project_id, user_id)
    on delete set null (analysis_id),
  constraint requirements_classification_evidence_check check (
    (
      classification = 'CONFIRMED'
      and source_excerpt is not null
      and char_length(btrim(source_excerpt)) > 0
      and issue is null
      and reason is null
      and status_label = 'Confirmed'
    )
    or (
      classification = 'UNCLEAR'
      and source_excerpt is not null
      and char_length(btrim(source_excerpt)) > 0
      and issue is not null
      and char_length(btrim(issue)) >= 3
      and reason is null
      and status_label = 'Unclear'
    )
    or (
      classification = 'MISSING'
      and source_excerpt is null
      and issue is null
      and reason is not null
      and char_length(btrim(reason)) >= 3
      and status_label = 'To Be Confirmed'
    )
  )
);

-- ----------------------------------------------------------------------------
-- 6. deliverables
--    Interactive deliverables checklist tracking origin ('ai' vs 'user') and
--    completion status with synchronized completed_at timestamp.
-- ----------------------------------------------------------------------------

create table if not exists public.deliverables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  analysis_id uuid,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  description text not null default '' check (char_length(description) <= 1500),
  status text not null default 'pending' check (status in ('pending', 'completed')),
  origin text not null default 'user' check (origin in ('ai', 'user')),
  sort_order integer not null default 0 check (sort_order >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint deliverables_project_owner_fkey
    foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  constraint deliverables_analysis_fkey
    foreign key (analysis_id, project_id, user_id)
    references public.analysis_history (id, project_id, user_id)
    on delete set null (analysis_id),
  constraint deliverables_completed_at_consistency check (
    (status = 'completed' and completed_at is not null)
    or (status = 'pending' and completed_at is null)
  )
);

-- ----------------------------------------------------------------------------
-- 7. clarification_questions
--    Prioritized follow-up questions for the client (no fabricated answers).
--    Default origin is 'user'; FastAPI explicitly sets origin = 'ai' for AI runs.
--    NOTE: priority is text ('high','medium','low'); alphabetical sort yields
--    high -> low -> medium, so API/queries MUST order via explicit CASE map.
-- ----------------------------------------------------------------------------

create table if not exists public.clarification_questions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  analysis_id uuid,
  question text not null check (char_length(btrim(question)) between 5 and 800),
  priority text not null check (priority in ('high', 'medium', 'low')),
  related_requirement text check (related_requirement is null or char_length(related_requirement) <= 240),
  rationale text check (rationale is null or char_length(rationale) <= 600),
  origin text not null default 'user' check (origin in ('ai', 'user')),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint clarification_questions_project_owner_fkey
    foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  constraint clarification_questions_analysis_fkey
    foreign key (analysis_id, project_id, user_id)
    references public.analysis_history (id, project_id, user_id)
    on delete set null (analysis_id)
);

-- Ensure pre-existing tables upgraded from earlier drafts also default origin to 'user'.
alter table public.requirements alter column origin set default 'user';
alter table public.clarification_questions alter column origin set default 'user';

-- ----------------------------------------------------------------------------
-- Indexes (FK columns, RLS owner columns, and dashboard/workspace access paths)
-- ----------------------------------------------------------------------------

-- projects
create index if not exists projects_user_updated_idx
  on public.projects (user_id, updated_at desc);
create index if not exists projects_user_active_updated_idx
  on public.projects (user_id, updated_at desc)
  where status <> 'archived';
create index if not exists projects_user_status_idx
  on public.projects (user_id, status);
create index if not exists projects_latest_analysis_idx
  on public.projects (latest_analysis_id)
  where latest_analysis_id is not null;

-- analysis_history
create index if not exists analysis_history_project_created_idx
  on public.analysis_history (project_id, created_at desc);
create index if not exists analysis_history_user_idx
  on public.analysis_history (user_id);

-- project_briefs
create index if not exists project_briefs_user_idx
  on public.project_briefs (user_id);
create index if not exists project_briefs_source_analysis_idx
  on public.project_briefs (source_analysis_id)
  where source_analysis_id is not null;

-- requirements
create index if not exists requirements_project_class_sort_idx
  on public.requirements (project_id, classification, sort_order);
create index if not exists requirements_user_idx
  on public.requirements (user_id);
create index if not exists requirements_analysis_idx
  on public.requirements (analysis_id)
  where analysis_id is not null;

-- deliverables
create index if not exists deliverables_project_status_sort_idx
  on public.deliverables (project_id, status, sort_order);
create index if not exists deliverables_user_idx
  on public.deliverables (user_id);
create index if not exists deliverables_analysis_idx
  on public.deliverables (analysis_id)
  where analysis_id is not null;

-- clarification_questions
create index if not exists clarification_questions_project_prio_sort_idx
  on public.clarification_questions (project_id, priority, sort_order);
create index if not exists clarification_questions_user_idx
  on public.clarification_questions (user_id);
create index if not exists clarification_questions_analysis_idx
  on public.clarification_questions (analysis_id)
  where analysis_id is not null;

-- ----------------------------------------------------------------------------
-- Triggers (auth sync, updated_at, immutability, JSONB & deliverable sync)
-- ----------------------------------------------------------------------------

drop trigger if exists trg_auth_users_create_profile on auth.users;
create trigger trg_auth_users_create_profile
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Idempotent backfill for any pre-existing auth.users rows before this migration ran.
insert into public.profiles (id, display_name, avatar_url)
select
  u.id,
  private.sanitize_profile_display_name(u.raw_user_meta_data),
  private.sanitize_profile_avatar_url(u.raw_user_meta_data)
from auth.users as u
on conflict (id) do nothing;

-- profiles
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_profiles_immutable_id on public.profiles;
create trigger trg_profiles_immutable_id
  before update on public.profiles
  for each row execute function private.prevent_profile_id_change();

drop trigger if exists trg_profiles_immutable_created_at on public.profiles;
create trigger trg_profiles_immutable_created_at
  before update on public.profiles
  for each row execute function private.prevent_created_at_change();

-- projects
drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function private.set_updated_at();

drop trigger if exists trg_projects_immutable_owner on public.projects;
create trigger trg_projects_immutable_owner
  before update on public.projects
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_projects_immutable_created_at on public.projects;
create trigger trg_projects_immutable_created_at
  before update on public.projects
  for each row execute function private.prevent_created_at_change();

-- analysis_history (truly immutable on UPDATE even for privileged callers)
drop trigger if exists trg_analysis_history_no_update on public.analysis_history;
create trigger trg_analysis_history_no_update
  before update on public.analysis_history
  for each row execute function private.prevent_analysis_history_mutation();

-- project_briefs
drop trigger if exists trg_project_briefs_validate_jsonb on public.project_briefs;
create trigger trg_project_briefs_validate_jsonb
  before insert or update on public.project_briefs
  for each row execute function private.validate_project_brief_jsonb();

drop trigger if exists trg_project_briefs_updated_at on public.project_briefs;
create trigger trg_project_briefs_updated_at
  before update on public.project_briefs
  for each row execute function private.set_updated_at();

drop trigger if exists trg_project_briefs_immutable_owner on public.project_briefs;
create trigger trg_project_briefs_immutable_owner
  before update on public.project_briefs
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_project_briefs_immutable_project on public.project_briefs;
create trigger trg_project_briefs_immutable_project
  before update on public.project_briefs
  for each row execute function private.prevent_project_move();

drop trigger if exists trg_project_briefs_immutable_created_at on public.project_briefs;
create trigger trg_project_briefs_immutable_created_at
  before update on public.project_briefs
  for each row execute function private.prevent_created_at_change();

-- requirements
drop trigger if exists trg_requirements_updated_at on public.requirements;
create trigger trg_requirements_updated_at
  before update on public.requirements
  for each row execute function private.set_updated_at();

drop trigger if exists trg_requirements_immutable_owner on public.requirements;
create trigger trg_requirements_immutable_owner
  before update on public.requirements
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_requirements_immutable_project on public.requirements;
create trigger trg_requirements_immutable_project
  before update on public.requirements
  for each row execute function private.prevent_project_move();

drop trigger if exists trg_requirements_immutable_origin on public.requirements;
create trigger trg_requirements_immutable_origin
  before update on public.requirements
  for each row execute function private.prevent_origin_escalation();

drop trigger if exists trg_requirements_immutable_created_at on public.requirements;
create trigger trg_requirements_immutable_created_at
  before update on public.requirements
  for each row execute function private.prevent_created_at_change();

-- deliverables
drop trigger if exists trg_deliverables_sync_completed_at on public.deliverables;
create trigger trg_deliverables_sync_completed_at
  before insert or update on public.deliverables
  for each row execute function private.sync_deliverable_completed_at();

drop trigger if exists trg_deliverables_updated_at on public.deliverables;
create trigger trg_deliverables_updated_at
  before update on public.deliverables
  for each row execute function private.set_updated_at();

drop trigger if exists trg_deliverables_immutable_owner on public.deliverables;
create trigger trg_deliverables_immutable_owner
  before update on public.deliverables
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_deliverables_immutable_project on public.deliverables;
create trigger trg_deliverables_immutable_project
  before update on public.deliverables
  for each row execute function private.prevent_project_move();

drop trigger if exists trg_deliverables_immutable_origin on public.deliverables;
create trigger trg_deliverables_immutable_origin
  before update on public.deliverables
  for each row execute function private.prevent_origin_escalation();

drop trigger if exists trg_deliverables_immutable_created_at on public.deliverables;
create trigger trg_deliverables_immutable_created_at
  before update on public.deliverables
  for each row execute function private.prevent_created_at_change();

-- clarification_questions
drop trigger if exists trg_clarification_questions_updated_at on public.clarification_questions;
create trigger trg_clarification_questions_updated_at
  before update on public.clarification_questions
  for each row execute function private.set_updated_at();

drop trigger if exists trg_clarification_questions_immutable_owner on public.clarification_questions;
create trigger trg_clarification_questions_immutable_owner
  before update on public.clarification_questions
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_clarification_questions_immutable_project on public.clarification_questions;
create trigger trg_clarification_questions_immutable_project
  before update on public.clarification_questions
  for each row execute function private.prevent_project_move();

drop trigger if exists trg_clarification_questions_immutable_origin on public.clarification_questions;
create trigger trg_clarification_questions_immutable_origin
  before update on public.clarification_questions
  for each row execute function private.prevent_origin_escalation();

drop trigger if exists trg_clarification_questions_immutable_created_at on public.clarification_questions;
create trigger trg_clarification_questions_immutable_created_at
  before update on public.clarification_questions
  for each row execute function private.prevent_created_at_change();

-- ----------------------------------------------------------------------------
-- Least-Privilege Table & Column Grants (Data API exposure)
-- REVOKE ALL from public, anon, AND authenticated first to remove Supabase
-- default TRUNCATE / REFERENCES / TRIGGER privileges (TRUNCATE bypasses RLS).
-- Note: `service_role` retains its platform-managed grants for trusted backend
-- analysis saves (strictly after Bearer JWT verification & ownership checks).
-- ----------------------------------------------------------------------------

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.projects from public, anon, authenticated;
revoke all on table public.analysis_history from public, anon, authenticated;
revoke all on table public.project_briefs from public, anon, authenticated;
revoke all on table public.requirements from public, anon, authenticated;
revoke all on table public.deliverables from public, anon, authenticated;
revoke all on table public.clarification_questions from public, anon, authenticated;

-- profiles: auto-created by trigger on auth.users; deleted by cascade.
grant select on table public.profiles to authenticated;
grant update (display_name, avatar_url) on table public.profiles to authenticated;

-- projects: users may create/edit non-immutable fields and delete their own projects.
-- latest_analysis_id, last_analyzed_at, is_ai_generated are updated by FastAPI backend.
grant select, delete on table public.projects to authenticated;
grant insert (id, user_id, title, original_request, context_notes, status)
  on table public.projects to authenticated;
grant update (title, original_request, context_notes, project_summary, status)
  on table public.projects to authenticated;

-- analysis_history: READ-ONLY for authenticated (append-only audit trail written
-- solely by the trusted FastAPI backend after JWT + verbatim excerpt verification).
-- Parent project deletion cascades cleanly via FK.
grant select on table public.analysis_history to authenticated;

-- project_briefs: editable brief fields only (id, user_id, project_id, created_at,
-- source_analysis_id, is_ai_generated protected from direct client forgery).
grant select, delete on table public.project_briefs to authenticated;
grant insert (
  project_id, user_id, overview, objective, target_audience, deadline,
  constraints, responsibilities, scope, features, content_requirements,
  acceptance_criteria, pending_clarifications
) on table public.project_briefs to authenticated;
grant update (
  overview, objective, target_audience, deadline,
  constraints, responsibilities, scope, features, content_requirements,
  acceptance_criteria, pending_clarifications
) on table public.project_briefs to authenticated;

-- requirements: origin omitted from direct grants (defaults to 'user').
-- FastAPI writes verified origin = 'ai' rows via backend-only trusted role.
grant select, delete on table public.requirements to authenticated;
grant insert (
  project_id, user_id, classification, requirement, source_excerpt,
  issue, reason, importance, status_label, sort_order
) on table public.requirements to authenticated;
grant update (
  classification, requirement, source_excerpt, issue, reason,
  importance, status_label, sort_order
) on table public.requirements to authenticated;

-- deliverables: origin omitted from direct grants (defaults to 'user').
grant select, delete on table public.deliverables to authenticated;
grant insert (
  project_id, user_id, title, description, status, sort_order, completed_at
) on table public.deliverables to authenticated;
grant update (
  title, description, status, sort_order, completed_at
) on table public.deliverables to authenticated;

-- clarification_questions: origin omitted from direct grants (defaults to 'user').
grant select, delete on table public.clarification_questions to authenticated;
grant insert (
  project_id, user_id, question, priority, related_requirement, rationale, sort_order
) on table public.clarification_questions to authenticated;
grant update (
  question, priority, related_requirement, rationale, sort_order
) on table public.clarification_questions to authenticated;

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.analysis_history enable row level security;
alter table public.project_briefs enable row level security;
alter table public.requirements enable row level security;
alter table public.deliverables enable row level security;
alter table public.clarification_questions enable row level security;

-- profiles (id = auth.uid())
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- projects
drop policy if exists "projects_select_own" on public.projects;
create policy "projects_select_own"
  on public.projects for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own"
  on public.projects for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own"
  on public.projects for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "projects_delete_own" on public.projects;
create policy "projects_delete_own"
  on public.projects for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- analysis_history (read-only for authenticated; written solely by trusted backend)
drop policy if exists "analysis_history_select_own" on public.analysis_history;
create policy "analysis_history_select_own"
  on public.analysis_history for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- project_briefs
drop policy if exists "project_briefs_select_own" on public.project_briefs;
create policy "project_briefs_select_own"
  on public.project_briefs for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "project_briefs_insert_own" on public.project_briefs;
create policy "project_briefs_insert_own"
  on public.project_briefs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "project_briefs_update_own" on public.project_briefs;
create policy "project_briefs_update_own"
  on public.project_briefs for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "project_briefs_delete_own" on public.project_briefs;
create policy "project_briefs_delete_own"
  on public.project_briefs for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- requirements
drop policy if exists "requirements_select_own" on public.requirements;
create policy "requirements_select_own"
  on public.requirements for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "requirements_insert_own" on public.requirements;
create policy "requirements_insert_own"
  on public.requirements for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "requirements_update_own" on public.requirements;
create policy "requirements_update_own"
  on public.requirements for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "requirements_delete_own" on public.requirements;
create policy "requirements_delete_own"
  on public.requirements for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- deliverables
drop policy if exists "deliverables_select_own" on public.deliverables;
create policy "deliverables_select_own"
  on public.deliverables for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "deliverables_insert_own" on public.deliverables;
create policy "deliverables_insert_own"
  on public.deliverables for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "deliverables_update_own" on public.deliverables;
create policy "deliverables_update_own"
  on public.deliverables for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "deliverables_delete_own" on public.deliverables;
create policy "deliverables_delete_own"
  on public.deliverables for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- clarification_questions
drop policy if exists "clarification_questions_select_own" on public.clarification_questions;
create policy "clarification_questions_select_own"
  on public.clarification_questions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "clarification_questions_insert_own" on public.clarification_questions;
create policy "clarification_questions_insert_own"
  on public.clarification_questions for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "clarification_questions_update_own" on public.clarification_questions;
create policy "clarification_questions_update_own"
  on public.clarification_questions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "clarification_questions_delete_own" on public.clarification_questions;
create policy "clarification_questions_delete_own"
  on public.clarification_questions for delete
  to authenticated
  using ((select auth.uid()) = user_id);
