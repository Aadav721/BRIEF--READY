-- ============================================================================
-- BriefReady — Strict Client-Freelancer Role Separation & Project Workflow
-- ============================================================================
-- File: docs/migrations/20261223_strict_role_workflow.sql
-- Target: Supabase PostgreSQL 17 (BriefReady: mtrryzpwamgavhxagxur)
-- Safety: ADDITIVE ONLY. Zero destructive drops of tables or user data.
--
-- Changes:
--   1. Tighten RLS INSERT/UPDATE on original AI brief tables (projects,
--      project_briefs, requirements, deliverables, clarification_questions)
--      so ONLY accounts with public.profiles.account_role = 'client' can
--      create or modify AI briefs directly via PostgREST.
--   2. Extend public.client_projects with brief approval columns
--      (brief_approved, brief_approved_at, approved_brief_snapshot),
--      progress_percent, completed_at, and full workflow statuses.
--   3. Extend public.open_project_opportunities to expose
--      approved_brief_snapshot ONLY when brief_approved = true.
--   4. Extend public.project_freelancer_selections with full collaboration
--      workflow states, column-scoped grants, and BEFORE/AFTER triggers
--      blocking freelancers from self-approving or self-completing projects.
--   5. Create public.project_submissions (deliverable submissions & client
--      review/revision/approval).
--   6. Create public.project_messages (immutable party-only communication).
-- ============================================================================

-- ── 1. Enforce client-only DB RLS on AI brief tables ─────────────────────────

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own" on public.projects
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own" on public.projects
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "project_briefs_insert_own" on public.project_briefs;
create policy "project_briefs_insert_own" on public.project_briefs
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "project_briefs_update_own" on public.project_briefs;
create policy "project_briefs_update_own" on public.project_briefs
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "requirements_insert_own" on public.requirements;
create policy "requirements_insert_own" on public.requirements
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "requirements_update_own" on public.requirements;
create policy "requirements_update_own" on public.requirements
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "deliverables_insert_own" on public.deliverables;
create policy "deliverables_insert_own" on public.deliverables
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "deliverables_update_own" on public.deliverables;
create policy "deliverables_update_own" on public.deliverables
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "clarification_questions_insert_own" on public.clarification_questions;
create policy "clarification_questions_insert_own" on public.clarification_questions
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "clarification_questions_update_own" on public.clarification_questions;
create policy "clarification_questions_update_own" on public.clarification_questions
  for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

-- ── 2. Extend public.client_projects for approved briefs & workflow ──────────

alter table public.client_projects
  add column if not exists brief_approved boolean not null default false,
  add column if not exists brief_approved_at timestamptz,
  add column if not exists approved_brief_snapshot jsonb,
  add column if not exists progress_percent smallint not null default 0,
  add column if not exists completed_at timestamptz;

alter table public.client_projects
  drop constraint if exists client_projects_status_check;

alter table public.client_projects
  add constraint client_projects_status_check
  check (
    status in (
      'DRAFT',
      'OPEN',
      'IN_SELECTION',
      'ASSIGNED',
      'WORK_IN_PROGRESS',
      'SUBMITTED_FOR_REVIEW',
      'REVISION_REQUESTED',
      'COMPLETED',
      'ARCHIVED'
    )
  );

alter table public.client_projects
  drop constraint if exists client_projects_progress_percent_check;

alter table public.client_projects
  add constraint client_projects_progress_percent_check
  check (progress_percent between 0 and 100);

alter table public.client_projects
  drop constraint if exists client_projects_approved_brief_check;

alter table public.client_projects
  add constraint client_projects_approved_brief_check
  check (not brief_approved or approved_brief_snapshot is not null);

-- Column-scoped grants for brief approval fields (progress_percent & completed_at are DB-synced).
grant select (brief_approved, brief_approved_at, approved_brief_snapshot, progress_percent, completed_at)
  on table public.client_projects to authenticated;
grant insert (brief_approved, brief_approved_at, approved_brief_snapshot)
  on table public.client_projects to authenticated;
grant update (brief_approved, brief_approved_at, approved_brief_snapshot)
  on table public.client_projects to authenticated;

drop policy if exists "client_projects_update_own" on public.client_projects;
create policy "client_projects_update_own" on public.client_projects
  for update to authenticated
  using (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  )
  with check (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

-- ── 3. Extend public.open_project_opportunities with approved brief only ─────

alter table public.open_project_opportunities
  add column if not exists brief_approved boolean not null default false,
  add column if not exists approved_brief_snapshot jsonb;

grant select (brief_approved, approved_brief_snapshot)
  on table public.open_project_opportunities to authenticated;

create or replace function private.sync_open_project_opportunity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org text;
  v_deliv_titles jsonb;
  v_approved_brief jsonb;
begin
  if tg_op = 'DELETE' then
    delete from public.open_project_opportunities where project_id = old.id;
    return old;
  end if;

  if new.status in ('OPEN', 'IN_SELECTION') then
    select coalesce(cp.organization_name, '') into v_org
    from public.client_profiles cp
    where cp.user_id = new.client_user_id;

    select coalesce(
      pg_catalog.jsonb_agg(elem ->> 'title'),
      '[]'::jsonb
    )
    into v_deliv_titles
    from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(new.deliverables) = 'array' then new.deliverables else '[]'::jsonb end
    ) as elem
    where pg_catalog.jsonb_typeof(elem) = 'object' and (elem ->> 'title') is not null;

    if new.brief_approved and new.approved_brief_snapshot is not null then
      v_approved_brief := new.approved_brief_snapshot;
    else
      v_approved_brief := null;
    end if;

    insert into public.open_project_opportunities (
      project_id, title, summary, required_skills, deliverable_titles,
      deadline, organization_name, status, brief_approved, approved_brief_snapshot, updated_at
    )
    values (
      new.id,
      new.title,
      pg_catalog.left(new.description, 500),
      new.required_skills,
      coalesce(v_deliv_titles, '[]'::jsonb),
      new.deadline,
      coalesce(v_org, ''),
      new.status,
      new.brief_approved,
      v_approved_brief,
      pg_catalog.now()
    )
    on conflict (project_id) do update set
      title = excluded.title,
      summary = excluded.summary,
      required_skills = excluded.required_skills,
      deliverable_titles = excluded.deliverable_titles,
      deadline = excluded.deadline,
      organization_name = excluded.organization_name,
      status = excluded.status,
      brief_approved = excluded.brief_approved,
      approved_brief_snapshot = excluded.approved_brief_snapshot,
      updated_at = pg_catalog.now();
  else
    delete from public.open_project_opportunities where project_id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function private.sync_open_project_opportunity() from public, anon, authenticated;

-- ── 4. Extend public.project_freelancer_selections & strict workflow ─────────

alter table public.project_freelancer_selections
  add column if not exists workflow_status text not null default 'INVITED',
  add column if not exists shared_approved_brief jsonb,
  add column if not exists freelancer_response_note text not null default '',
  add column if not exists progress_percent smallint not null default 0,
  add column if not exists responded_at timestamptz,
  add column if not exists completed_at timestamptz;

alter table public.project_freelancer_selections
  drop constraint if exists project_freelancer_selections_selection_status_check;

alter table public.project_freelancer_selections
  add constraint project_freelancer_selections_selection_status_check
  check (selection_status in ('SHORTLISTED', 'SELECTED', 'ACCEPTED', 'DECLINED'));

alter table public.project_freelancer_selections
  drop constraint if exists pfs_workflow_status_check;

alter table public.project_freelancer_selections
  add constraint pfs_workflow_status_check
  check (
    workflow_status in (
      'INVITED',
      'ACCEPTED',
      'DECLINED',
      'WORK_IN_PROGRESS',
      'SUBMITTED_FOR_REVIEW',
      'REVISION_REQUESTED',
      'COMPLETED'
    )
  );

alter table public.project_freelancer_selections
  drop constraint if exists pfs_response_note_len_check;

alter table public.project_freelancer_selections
  add constraint pfs_response_note_len_check
  check (pg_catalog.char_length(freelancer_response_note) <= 1000);

alter table public.project_freelancer_selections
  drop constraint if exists pfs_progress_percent_check;

alter table public.project_freelancer_selections
  add constraint pfs_progress_percent_check
  check (progress_percent between 0 and 100);

update public.project_freelancer_selections
set workflow_status = 'DECLINED'
where selection_status = 'DECLINED' and workflow_status = 'INVITED';

-- Tighten column-level grants on project_freelancer_selections.
revoke insert, update on table public.project_freelancer_selections from authenticated;

grant select on table public.project_freelancer_selections to authenticated;

grant insert (
  project_id,
  client_user_id,
  freelancer_user_id,
  selection_status,
  shared_project_title,
  shared_project_summary,
  shared_required_skills,
  shared_deadline,
  shared_organization_name,
  shared_approved_brief
) on table public.project_freelancer_selections to authenticated;

grant update (
  selection_status,
  shared_project_title,
  shared_project_summary,
  shared_required_skills,
  shared_deadline,
  shared_organization_name,
  shared_approved_brief,
  freelancer_response_note,
  progress_percent,
  workflow_status
) on table public.project_freelancer_selections to authenticated;

drop policy if exists "pfs_insert_client" on public.project_freelancer_selections;
create policy "pfs_insert_client" on public.project_freelancer_selections
  for insert to authenticated
  with check (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
    and exists (
      select 1 from public.client_projects cp
      where cp.id = project_freelancer_selections.project_id
        and cp.client_user_id = (select auth.uid())
    )
  );

drop policy if exists "pfs_update_client" on public.project_freelancer_selections;
create policy "pfs_update_client" on public.project_freelancer_selections
  for update to authenticated
  using (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  )
  with check (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "pfs_update_freelancer" on public.project_freelancer_selections;
create policy "pfs_update_freelancer" on public.project_freelancer_selections
  for update to authenticated
  using (
    (select auth.uid()) = freelancer_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'freelancer'
    )
  )
  with check (
    (select auth.uid()) = freelancer_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'freelancer'
    )
  );

-- ── 5. Deliverable submissions table ─────────────────────────────────────────

create table if not exists public.project_submissions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid not null references public.project_freelancer_selections(id) on delete cascade,
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  freelancer_user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 200),
  summary text not null check (pg_catalog.char_length(pg_catalog.btrim(summary)) between 10 and 5000),
  deliverable_url text check (
    deliverable_url is null
    or (
      pg_catalog.char_length(deliverable_url) between 10 and 600
      and deliverable_url like 'https://%'
    )
  ),
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED', 'REVISION_REQUESTED', 'APPROVED')),
  client_feedback text not null default '' check (pg_catalog.char_length(client_feedback) <= 3000),
  reviewed_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_project_submissions_selection
  on public.project_submissions (selection_id, created_at desc);
create index if not exists idx_project_submissions_project
  on public.project_submissions (project_id);
create index if not exists idx_project_submissions_freelancer
  on public.project_submissions (freelancer_user_id);
create index if not exists idx_project_submissions_client
  on public.project_submissions (client_user_id);

revoke all on table public.project_submissions from public, anon, authenticated;
grant select on table public.project_submissions to authenticated;
grant insert (project_id, selection_id, client_user_id, freelancer_user_id, title, summary, deliverable_url)
  on table public.project_submissions to authenticated;
grant update (status, client_feedback)
  on table public.project_submissions to authenticated;

alter table public.project_submissions enable row level security;

drop policy if exists "ps_select_party" on public.project_submissions;
create policy "ps_select_party" on public.project_submissions
  for select to authenticated
  using (
    (select auth.uid()) = client_user_id
    or (select auth.uid()) = freelancer_user_id
  );

drop policy if exists "ps_insert_freelancer" on public.project_submissions;
create policy "ps_insert_freelancer" on public.project_submissions
  for insert to authenticated
  with check (
    (select auth.uid()) = freelancer_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'freelancer'
    )
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_submissions.selection_id
        and s.project_id = project_submissions.project_id
        and s.client_user_id = project_submissions.client_user_id
        and s.freelancer_user_id = (select auth.uid())
        and s.workflow_status in ('ACCEPTED', 'WORK_IN_PROGRESS', 'REVISION_REQUESTED')
    )
  );

drop policy if exists "ps_update_client" on public.project_submissions;
create policy "ps_update_client" on public.project_submissions
  for update to authenticated
  using (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  )
  with check (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

-- ── 6. Party-only immutable project messages table ───────────────────────────

create table if not exists public.project_messages (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid not null references public.project_freelancer_selections(id) on delete cascade,
  sender_user_id uuid not null references public.profiles(id) on delete cascade,
  sender_role text not null check (sender_role in ('client', 'freelancer')),
  body text not null check (pg_catalog.char_length(pg_catalog.btrim(body)) between 1 and 2000),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_project_messages_selection
  on public.project_messages (selection_id, created_at asc);
create index if not exists idx_project_messages_project
  on public.project_messages (project_id);

revoke all on table public.project_messages from public, anon, authenticated;
grant select on table public.project_messages to authenticated;
grant insert (project_id, selection_id, sender_user_id, sender_role, body)
  on table public.project_messages to authenticated;

alter table public.project_messages enable row level security;

drop policy if exists "pm_select_party" on public.project_messages;
create policy "pm_select_party" on public.project_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_messages.selection_id
        and (
          (select auth.uid()) = s.client_user_id
          or (select auth.uid()) = s.freelancer_user_id
        )
    )
  );

drop policy if exists "pm_insert_party" on public.project_messages;
create policy "pm_insert_party" on public.project_messages
  for insert to authenticated
  with check (
    (select auth.uid()) = sender_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = project_messages.sender_role
    )
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_messages.selection_id
        and s.project_id = project_messages.project_id
        and (
          (project_messages.sender_role = 'client' and s.client_user_id = (select auth.uid()))
          or (project_messages.sender_role = 'freelancer' and s.freelancer_user_id = (select auth.uid()))
        )
    )
  );

-- ── 7. Security-definer workflow guard & sync triggers ───────────────────────

create or replace function private.guard_client_projects_workflow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_internal boolean;
  v_has_approved boolean;
begin
  v_internal := pg_catalog.current_setting('briefready.internal_workflow_sync', true) = '1';

  if new.brief_approved then
    if new.approved_brief_snapshot is null then
      raise exception 'approved_brief_snapshot is required when brief_approved is true'
        using errcode = '23514';
    end if;
    new.brief_approved_at := coalesce(new.brief_approved_at, pg_catalog.now());
  else
    new.brief_approved_at := null;
  end if;

  if tg_op = 'INSERT' then
    if not v_internal and new.status in ('WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'COMPLETED') then
      raise exception 'New projects cannot start in execution or completed status'
        using errcode = '42501';
    end if;
    new.progress_percent := 0;
    new.completed_at := null;
    return new;
  end if;

  if not v_internal then
    if new.status = 'COMPLETED' and old.status is distinct from 'COMPLETED' then
      select exists (
        select 1 from public.project_submissions ps
        where ps.project_id = new.id and ps.status = 'APPROVED'
      ) into v_has_approved;
      if not v_has_approved then
        raise exception 'Project cannot be marked COMPLETED without an approved submission'
          using errcode = '42501';
      end if;
      new.completed_at := coalesce(new.completed_at, pg_catalog.now());
      new.progress_percent := 100;
    end if;
    if new.progress_percent is distinct from old.progress_percent and new.status is distinct from 'COMPLETED' then
      new.progress_percent := old.progress_percent;
    end if;
    if new.completed_at is distinct from old.completed_at and new.status is distinct from 'COMPLETED' then
      new.completed_at := old.completed_at;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_client_projects_guard_workflow on public.client_projects;
create trigger trg_client_projects_guard_workflow
  before insert or update on public.client_projects
  for each row execute function private.guard_client_projects_workflow();

revoke all on function private.guard_client_projects_workflow() from public, anon, authenticated;

create or replace function private.guard_selection_workflow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_internal boolean;
  v_actor uuid;
  v_approved_snapshot jsonb;
  v_brief_approved boolean;
  v_has_submitted boolean;
  v_has_approved boolean;
  v_has_revision boolean;
begin
  v_internal := pg_catalog.current_setting('briefready.internal_workflow_sync', true) = '1';
  v_actor := (select auth.uid());

  if tg_op = 'INSERT' then
    select cp.brief_approved, cp.approved_brief_snapshot
      into v_brief_approved, v_approved_snapshot
    from public.client_projects cp
    where cp.id = new.project_id;

    new.workflow_status := 'INVITED';
    new.progress_percent := 0;
    new.freelancer_response_note := '';
    new.responded_at := null;
    new.completed_at := null;
    if v_brief_approved and v_approved_snapshot is not null then
      new.shared_approved_brief := v_approved_snapshot;
    else
      new.shared_approved_brief := null;
    end if;
    return new;
  end if;

  if v_internal then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.project_id is distinct from old.project_id
     or new.client_user_id is distinct from old.client_user_id
     or new.freelancer_user_id is distinct from old.freelancer_user_id then
    raise exception 'Selection identifiers and ownership cannot be changed'
      using errcode = '42501';
  end if;

  if v_actor = old.freelancer_user_id then
    if new.shared_project_title is distinct from old.shared_project_title
       or new.shared_project_summary is distinct from old.shared_project_summary
       or new.shared_required_skills is distinct from old.shared_required_skills
       or new.shared_deadline is distinct from old.shared_deadline
       or new.shared_organization_name is distinct from old.shared_organization_name
       or new.shared_approved_brief is distinct from old.shared_approved_brief then
      raise exception 'Freelancers cannot modify shared client project details'
        using errcode = '42501';
    end if;

    -- Allow freelancers to pass only ACCEPTED/DECLINED on INVITED rows.
    if new.workflow_status in ('COMPLETED', 'REVISION_REQUESTED', 'INVITED')
       and new.workflow_status is distinct from old.workflow_status then
      raise exception 'Freelancers cannot set workflow_status to %', new.workflow_status
        using errcode = '42501';
    end if;

    if old.workflow_status = 'INVITED' then
      if new.workflow_status = 'ACCEPTED' then
        new.selection_status := 'ACCEPTED';
        new.responded_at := coalesce(old.responded_at, pg_catalog.now());
      elsif new.workflow_status = 'DECLINED' then
        new.selection_status := 'DECLINED';
        new.responded_at := coalesce(old.responded_at, pg_catalog.now());
      elsif new.workflow_status is distinct from 'INVITED' then
        raise exception 'Freelancers must accept or decline an invitation before starting work'
          using errcode = '42501';
      end if;
    elsif old.workflow_status = 'DECLINED' then
      if new.workflow_status is distinct from 'DECLINED' then
        raise exception 'Declined invitations cannot be changed by freelancers'
          using errcode = '42501';
      end if;
    elsif old.workflow_status = 'ACCEPTED' then
      if new.workflow_status not in ('ACCEPTED', 'WORK_IN_PROGRESS') then
        raise exception 'Invalid freelancer transition from ACCEPTED to %', new.workflow_status
          using errcode = '42501';
      end if;
      new.selection_status := 'ACCEPTED';
    elsif old.workflow_status in ('WORK_IN_PROGRESS', 'REVISION_REQUESTED') then
      if new.workflow_status not in ('WORK_IN_PROGRESS', 'REVISION_REQUESTED', 'SUBMITTED_FOR_REVIEW') then
        raise exception 'Invalid freelancer transition from % to %', old.workflow_status, new.workflow_status
          using errcode = '42501';
      end if;
      if new.workflow_status = 'SUBMITTED_FOR_REVIEW' then
        select exists (
          select 1 from public.project_submissions ps
          where ps.selection_id = new.id and ps.status = 'SUBMITTED'
        ) into v_has_submitted;
        if not v_has_submitted then
          raise exception 'A deliverable submission is required before requesting review'
            using errcode = '42501';
        end if;
        new.progress_percent := 100;
      end if;
      new.selection_status := 'ACCEPTED';
    else
      if new.workflow_status is distinct from old.workflow_status
         or new.progress_percent is distinct from old.progress_percent then
        raise exception 'Freelancers cannot modify selections in % status', old.workflow_status
          using errcode = '42501';
      end if;
    end if;

    new.completed_at := old.completed_at;
    return new;
  end if;

  if v_actor = old.client_user_id then
    if new.freelancer_response_note is distinct from old.freelancer_response_note
       or new.responded_at is distinct from old.responded_at
       or new.progress_percent is distinct from old.progress_percent then
      raise exception 'Clients cannot alter freelancer response notes or progress directly'
        using errcode = '42501';
    end if;

    if new.workflow_status is distinct from old.workflow_status then
      if old.workflow_status = 'SUBMITTED_FOR_REVIEW' and new.workflow_status = 'COMPLETED' then
        select exists (
          select 1 from public.project_submissions ps
          where ps.selection_id = new.id and ps.status = 'APPROVED'
        ) into v_has_approved;
        if not v_has_approved then
          raise exception 'Approve a submission before completing this project'
            using errcode = '42501';
        end if;
        new.completed_at := coalesce(new.completed_at, pg_catalog.now());
      elsif old.workflow_status = 'SUBMITTED_FOR_REVIEW' and new.workflow_status = 'REVISION_REQUESTED' then
        select exists (
          select 1 from public.project_submissions ps
          where ps.selection_id = new.id and ps.status = 'REVISION_REQUESTED'
        ) into v_has_revision;
        if not v_has_revision then
          raise exception 'Mark a submission as REVISION_REQUESTED with feedback first'
            using errcode = '42501';
        end if;
      else
        raise exception 'Clients cannot force workflow_status from % to %', old.workflow_status, new.workflow_status
          using errcode = '42501';
      end if;
    end if;

    return new;
  end if;

  if v_actor is not null then
    raise exception 'Not authorized to modify this project selection'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_pfs_guard_workflow on public.project_freelancer_selections;
create trigger trg_pfs_guard_workflow
  before insert or update on public.project_freelancer_selections
  for each row execute function private.guard_selection_workflow();

revoke all on function private.guard_selection_workflow() from public, anon, authenticated;

create or replace function private.sync_project_from_selection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev text;
begin
  if tg_op = 'UPDATE' and (
    new.workflow_status is distinct from old.workflow_status
    or new.progress_percent is distinct from old.progress_percent
  ) then
    if new.workflow_status in ('ACCEPTED', 'WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'COMPLETED') then
      v_prev := coalesce(pg_catalog.current_setting('briefready.internal_workflow_sync', true), '0');
      perform pg_catalog.set_config('briefready.internal_workflow_sync', '1', true);

      update public.client_projects
      set
        selected_freelancer_id = new.freelancer_user_id,
        progress_percent = new.progress_percent,
        status = case
          when new.workflow_status = 'ACCEPTED' then 'ASSIGNED'
          else new.workflow_status
        end,
        completed_at = case
          when new.workflow_status = 'COMPLETED' then coalesce(new.completed_at, pg_catalog.now())
          else completed_at
        end
      where id = new.project_id;

      perform pg_catalog.set_config('briefready.internal_workflow_sync', v_prev, true);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pfs_sync_project on public.project_freelancer_selections;
create trigger trg_pfs_sync_project
  after update on public.project_freelancer_selections
  for each row execute function private.sync_project_from_selection();

revoke all on function private.sync_project_from_selection() from public, anon, authenticated;

create or replace function private.sync_selections_approved_brief()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev text;
begin
  if tg_op = 'UPDATE' and (
    new.brief_approved is distinct from old.brief_approved
    or new.approved_brief_snapshot is distinct from old.approved_brief_snapshot
  ) then
    v_prev := coalesce(pg_catalog.current_setting('briefready.internal_workflow_sync', true), '0');
    perform pg_catalog.set_config('briefready.internal_workflow_sync', '1', true);

    update public.project_freelancer_selections
    set shared_approved_brief = case
      when new.brief_approved and new.approved_brief_snapshot is not null then new.approved_brief_snapshot
      else null
    end
    where project_id = new.id;

    perform pg_catalog.set_config('briefready.internal_workflow_sync', v_prev, true);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_client_projects_sync_brief on public.client_projects;
create trigger trg_client_projects_sync_brief
  after update on public.client_projects
  for each row execute function private.sync_selections_approved_brief();

revoke all on function private.sync_selections_approved_brief() from public, anon, authenticated;

create or replace function private.guard_project_submissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_sel_status text;
begin
  v_actor := (select auth.uid());

  if tg_op = 'INSERT' then
    select s.workflow_status into v_sel_status
    from public.project_freelancer_selections s
    where s.id = new.selection_id
      and s.project_id = new.project_id
      and s.client_user_id = new.client_user_id
      and s.freelancer_user_id = new.freelancer_user_id;

    if v_sel_status is null then
      raise exception 'Submission does not match an active project selection'
        using errcode = '23503';
    end if;

    if v_sel_status not in ('ACCEPTED', 'WORK_IN_PROGRESS', 'REVISION_REQUESTED') then
      raise exception 'Deliverables can only be submitted on accepted or active projects'
        using errcode = '42501';
    end if;

    new.status := 'SUBMITTED';
    new.client_feedback := '';
    new.reviewed_at := null;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.project_id is distinct from old.project_id
     or new.selection_id is distinct from old.selection_id
     or new.client_user_id is distinct from old.client_user_id
     or new.freelancer_user_id is distinct from old.freelancer_user_id
     or new.title is distinct from old.title
     or new.summary is distinct from old.summary
     or new.deliverable_url is distinct from old.deliverable_url then
    raise exception 'Submission content and ownership cannot be altered during review'
      using errcode = '42501';
  end if;

  if v_actor is not null and v_actor is distinct from old.client_user_id then
    raise exception 'Only the project client can review or approve submissions'
      using errcode = '42501';
  end if;

  if new.status not in ('REVISION_REQUESTED', 'APPROVED') then
    raise exception 'Client review status must be REVISION_REQUESTED or APPROVED'
      using errcode = '23514';
  end if;

  new.reviewed_at := pg_catalog.now();
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_project_submissions_guard on public.project_submissions;
create trigger trg_project_submissions_guard
  before insert or update on public.project_submissions
  for each row execute function private.guard_project_submissions();

revoke all on function private.guard_project_submissions() from public, anon, authenticated;

create or replace function private.sync_selection_from_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev text;
begin
  v_prev := coalesce(pg_catalog.current_setting('briefready.internal_workflow_sync', true), '0');
  perform pg_catalog.set_config('briefready.internal_workflow_sync', '1', true);

  if tg_op = 'INSERT' then
    update public.project_freelancer_selections
    set
      workflow_status = 'SUBMITTED_FOR_REVIEW',
      progress_percent = 100
    where id = new.selection_id;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'REVISION_REQUESTED' then
      update public.project_freelancer_selections
      set workflow_status = 'REVISION_REQUESTED'
      where id = new.selection_id;
    elsif new.status = 'APPROVED' then
      update public.project_freelancer_selections
      set
        workflow_status = 'COMPLETED',
        progress_percent = 100,
        completed_at = pg_catalog.now()
      where id = new.selection_id;
    end if;
  end if;

  perform pg_catalog.set_config('briefready.internal_workflow_sync', v_prev, true);
  return new;
end;
$$;

drop trigger if exists trg_project_submissions_sync on public.project_submissions;
create trigger trg_project_submissions_sync
  after insert or update on public.project_submissions
  for each row execute function private.sync_selection_from_submission();

revoke all on function private.sync_selection_from_submission() from public, anon, authenticated;
