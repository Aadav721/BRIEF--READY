-- ============================================================================
-- BriefReady — Phase 4.2 Proposed Supabase / PostgreSQL Schema Migration
-- ============================================================================
-- STATUS: PROPOSAL ONLY — DO NOT EXECUTE IN PHASE 4.2.
-- Target: Supabase PostgreSQL 15+ (uses PG 15 column-list ON DELETE SET NULL).
--
-- Security Design Principles:
--   1. Every user-owned table in `public` has RLS enabled and scoped TO authenticated.
--   2. All RLS predicates wrap auth.uid() in (select auth.uid()) for single-evaluation caching.
--   3. Composite foreign keys (project_id, user_id) guarantee child rows can never
--      reference another user's project even under direct SQL bugs.
--   4. Immutable-ownership triggers block any UPDATE attempting to change user_id.
--   5. Internal trigger functions live in the non-exposed `private` schema with
--      `set search_path = ''` and EXECUTE revoked from PUBLIC/anon/authenticated.
--   6. Database CHECK constraints mirror BriefReady's anti-hallucination rules:
--      - CONFIRMED requires non-blank source_excerpt.
--      - UNCLEAR requires non-blank source_excerpt AND issue.
--      - MISSING requires source_excerpt IS NULL, non-blank reason, and status_label = 'To Be Confirmed'.
--   7. `analysis_history` is append-only (no UPDATE grant or UPDATE policy).
-- ============================================================================

create extension if not exists pgcrypto;

-- Non-exposed schema for privileged trigger helper functions.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Private Trigger Functions
-- ----------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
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

-- Automatically provisions a minimal public.profiles row when a new auth user signs up.
-- Keeps email canonically inside auth.users (avoiding duplicate/stale PII in public).
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
  v_avatar_url text;
begin
  v_display_name := nullif(
    btrim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')),
    ''
  );
  v_avatar_url := nullif(
    btrim(coalesce(new.raw_user_meta_data ->> 'avatar_url', '')),
    ''
  );

  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, left(v_display_name, 120), v_avatar_url)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function private.set_updated_at() from public, anon, authenticated;
revoke execute on function private.prevent_owner_change() from public, anon, authenticated;
revoke execute on function private.prevent_profile_id_change() from public, anon, authenticated;
revoke execute on function private.handle_new_user() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. profiles
--    1-to-1 extension of auth.users. Never stores roles/authorization claims
--    (authorization stays strictly in auth.users.id / raw_app_meta_data).
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 120),
  avatar_url text check (
    avatar_url is null
    or (char_length(avatar_url) <= 1000 and avatar_url ~* '^https?://')
  ),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 2. projects
--    Top-level user-owned project record holding the original client request.
-- ----------------------------------------------------------------------------

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  original_request text not null check (char_length(btrim(original_request)) between 10 and 20000),
  context_notes text check (context_notes is null or char_length(context_notes) <= 5000),
  project_summary text check (project_summary is null or char_length(project_summary) <= 4000),
  status text not null default 'draft' check (status in ('draft', 'analyzed', 'archived')),
  is_ai_generated boolean not null default false,
  latest_analysis_id uuid,
  last_analyzed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint projects_id_user_id_unique unique (id, user_id)
);

-- ----------------------------------------------------------------------------
-- 3. analysis_history
--    Append-only audit log of every live AI analysis run (preserves all Phase 3
--    provider/model/prompt/excerpt-validation/regeneration metadata).
-- ----------------------------------------------------------------------------

create table if not exists public.analysis_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid not null,
  run_number integer not null check (run_number >= 1),
  original_request_snapshot text not null check (char_length(btrim(original_request_snapshot)) between 10 and 20000),
  project_title_snapshot text not null check (char_length(btrim(project_title_snapshot)) between 2 and 200),
  project_summary_snapshot text not null check (char_length(btrim(project_summary_snapshot)) between 5 and 4000),
  provider text not null check (char_length(btrim(provider)) between 1 and 60),
  model text not null check (char_length(btrim(model)) between 1 and 120),
  prompt_version text not null check (char_length(btrim(prompt_version)) between 1 and 50),
  excerpt_validation_passed boolean not null,
  regeneration_attempted boolean not null default false,
  warnings jsonb not null default '[]'::jsonb check (jsonb_typeof(warnings) = 'array'),
  brief_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(brief_snapshot) = 'object'),
  analysis_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(analysis_snapshot) = 'object'),
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  constraint analysis_history_project_owner_fkey
    foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  constraint analysis_history_project_run_unique unique (project_id, run_number),
  constraint analysis_history_id_project_user_unique unique (id, project_id, user_id)
);

-- Link projects.latest_analysis_id safely (breaks circular CREATE TABLE dependency).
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
  scope jsonb not null default '[]'::jsonb check (jsonb_typeof(scope) = 'array'),
  features jsonb not null default '[]'::jsonb check (jsonb_typeof(features) = 'array'),
  content_requirements jsonb not null default '[]'::jsonb check (jsonb_typeof(content_requirements) = 'array'),
  acceptance_criteria jsonb not null default '[]'::jsonb check (jsonb_typeof(acceptance_criteria) = 'array'),
  pending_clarifications jsonb not null default '[]'::jsonb check (jsonb_typeof(pending_clarifications) = 'array'),
  is_ai_generated boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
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
  origin text not null default 'ai' check (origin in ('ai', 'user')),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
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
      and status_label = 'Confirmed'
    )
    or (
      classification = 'UNCLEAR'
      and source_excerpt is not null
      and char_length(btrim(source_excerpt)) > 0
      and issue is not null
      and char_length(btrim(issue)) >= 3
      and status_label = 'Unclear'
    )
    or (
      classification = 'MISSING'
      and source_excerpt is null
      and reason is not null
      and char_length(btrim(reason)) >= 3
      and status_label = 'To Be Confirmed'
    )
  )
);

-- ----------------------------------------------------------------------------
-- 6. deliverables
--    Interactive deliverables checklist tracking origin ('ai' vs 'user') and
--    completion status.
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
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint deliverables_project_owner_fkey
    foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  constraint deliverables_analysis_fkey
    foreign key (analysis_id, project_id, user_id)
    references public.analysis_history (id, project_id, user_id)
    on delete set null (analysis_id),
  constraint deliverables_completed_at_consistency check (
    status = 'completed' or completed_at is null
  )
);

-- ----------------------------------------------------------------------------
-- 7. clarification_questions
--    Prioritized follow-up questions for the client (no fabricated answers).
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
  origin text not null default 'ai' check (origin in ('ai', 'user')),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint clarification_questions_project_owner_fkey
    foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade,
  constraint clarification_questions_analysis_fkey
    foreign key (analysis_id, project_id, user_id)
    references public.analysis_history (id, project_id, user_id)
    on delete set null (analysis_id)
);

-- ----------------------------------------------------------------------------
-- Indexes (FK columns, RLS owner columns, and dashboard/workspace access paths)
-- ----------------------------------------------------------------------------

-- projects
create index if not exists projects_user_updated_idx
  on public.projects (user_id, updated_at desc);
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
-- Triggers (updated_at, immutable ownership, auth.users -> profiles sync)
-- ----------------------------------------------------------------------------

drop trigger if exists trg_auth_users_create_profile on auth.users;
create trigger trg_auth_users_create_profile
  after insert on auth.users
  for each row execute function private.handle_new_user();

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_profiles_immutable_id on public.profiles;
create trigger trg_profiles_immutable_id
  before update on public.profiles
  for each row execute function private.prevent_profile_id_change();

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function private.set_updated_at();

drop trigger if exists trg_projects_immutable_owner on public.projects;
create trigger trg_projects_immutable_owner
  before update on public.projects
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_project_briefs_updated_at on public.project_briefs;
create trigger trg_project_briefs_updated_at
  before update on public.project_briefs
  for each row execute function private.set_updated_at();

drop trigger if exists trg_project_briefs_immutable_owner on public.project_briefs;
create trigger trg_project_briefs_immutable_owner
  before update on public.project_briefs
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_requirements_updated_at on public.requirements;
create trigger trg_requirements_updated_at
  before update on public.requirements
  for each row execute function private.set_updated_at();

drop trigger if exists trg_requirements_immutable_owner on public.requirements;
create trigger trg_requirements_immutable_owner
  before update on public.requirements
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_deliverables_updated_at on public.deliverables;
create trigger trg_deliverables_updated_at
  before update on public.deliverables
  for each row execute function private.set_updated_at();

drop trigger if exists trg_deliverables_immutable_owner on public.deliverables;
create trigger trg_deliverables_immutable_owner
  before update on public.deliverables
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_clarification_questions_updated_at on public.clarification_questions;
create trigger trg_clarification_questions_updated_at
  before update on public.clarification_questions
  for each row execute function private.set_updated_at();

drop trigger if exists trg_clarification_questions_immutable_owner on public.clarification_questions;
create trigger trg_clarification_questions_immutable_owner
  before update on public.clarification_questions
  for each row execute function private.prevent_owner_change();

drop trigger if exists trg_analysis_history_immutable_owner on public.analysis_history;
create trigger trg_analysis_history_immutable_owner
  before update on public.analysis_history
  for each row execute function private.prevent_owner_change();

-- ----------------------------------------------------------------------------
-- Least-Privilege Table Grants (Data API exposure)
-- ----------------------------------------------------------------------------

revoke all on table public.profiles from anon, public;
revoke all on table public.projects from anon, public;
revoke all on table public.analysis_history from anon, public;
revoke all on table public.project_briefs from anon, public;
revoke all on table public.requirements from anon, public;
revoke all on table public.deliverables from anon, public;
revoke all on table public.clarification_questions from anon, public;

-- profiles: auto-created by trigger on auth.users; deleted by cascade when auth user is deleted.
grant select, update on table public.profiles to authenticated;

-- Full CRUD on mutable user-owned tables.
grant select, insert, update, delete on table public.projects to authenticated;
grant select, insert, update, delete on table public.project_briefs to authenticated;
grant select, insert, update, delete on table public.requirements to authenticated;
grant select, insert, update, delete on table public.deliverables to authenticated;
grant select, insert, update, delete on table public.clarification_questions to authenticated;

-- analysis_history: append-only audit trail (no UPDATE grant).
grant select, insert, delete on table public.analysis_history to authenticated;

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

-- profiles policies (id = auth.uid())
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

-- projects policies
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

-- analysis_history policies (append-only: no UPDATE policy)
drop policy if exists "analysis_history_select_own" on public.analysis_history;
create policy "analysis_history_select_own"
  on public.analysis_history for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "analysis_history_insert_own" on public.analysis_history;
create policy "analysis_history_insert_own"
  on public.analysis_history for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "analysis_history_delete_own" on public.analysis_history;
create policy "analysis_history_delete_own"
  on public.analysis_history for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- project_briefs policies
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

-- requirements policies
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

-- deliverables policies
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

-- clarification_questions policies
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
