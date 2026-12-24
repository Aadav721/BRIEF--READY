-- ============================================================================
-- BriefReady — Complete AI Client–Freelancer Collaboration Platform Migration
-- ============================================================================
-- File: docs/migrations/20261224_complete_collaboration_platform.sql
-- Target: Supabase PostgreSQL 17 (BriefReady: mtrryzpwamgavhxagxur)
-- Safety: ADDITIVE ONLY. Zero destructive drops of tables or user data.
--         Preserves all 19 existing tables, 3 buckets, and all existing RLS.
--
-- Adds:
--   - Additive columns on client_projects, open_project_opportunities,
--     freelancer_profiles, client_profiles, project_messages,
--     project_submissions, and certificates.
--   - 14 new RLS-enabled tables:
--       project_cost_estimates, project_milestones, deliverable_ai_reviews,
--       freelancer_saved_projects, freelancer_tasks, portfolio_showcase_items,
--       project_attachments, project_activity_logs, notifications,
--       project_meetings, project_reviews, project_disputes, dispute_messages,
--       project_health_snapshots.
--   - 1 new private Storage bucket: project-attachments (10 MB).
--   - Realtime publication for project_messages & notifications.
-- ============================================================================

-- ── 1. Additive column extensions on existing tables ─────────────────────────

alter table public.client_projects
  add column if not exists currency text not null default 'INR',
  add column if not exists budget_min numeric(12,2),
  add column if not exists budget_max numeric(12,2),
  add column if not exists estimated_duration_days integer,
  add column if not exists category text not null default 'Web Development',
  add column if not exists complexity text not null default 'MEDIUM',
  add column if not exists started_at timestamptz;

alter table public.client_projects
  drop constraint if exists cp_currency_check,
  add constraint cp_currency_check check (currency in ('INR', 'USD', 'EUR', 'GBP'));

alter table public.client_projects
  drop constraint if exists cp_budget_range_check,
  add constraint cp_budget_range_check check (
    (budget_min is null or budget_min >= 0)
    and (budget_max is null or budget_max >= 0)
    and (budget_min is null or budget_max is null or budget_max >= budget_min)
  );

alter table public.client_projects
  drop constraint if exists cp_duration_check,
  add constraint cp_duration_check check (estimated_duration_days is null or estimated_duration_days between 1 and 730);

alter table public.client_projects
  drop constraint if exists cp_category_len_check,
  add constraint cp_category_len_check check (pg_catalog.char_length(category) <= 80);

alter table public.client_projects
  drop constraint if exists cp_complexity_check,
  add constraint cp_complexity_check check (complexity in ('LOW', 'MEDIUM', 'HIGH'));

grant select (currency, budget_min, budget_max, estimated_duration_days, category, complexity, started_at)
  on table public.client_projects to authenticated;
grant insert (currency, budget_min, budget_max, estimated_duration_days, category, complexity)
  on table public.client_projects to authenticated;
grant update (currency, budget_min, budget_max, estimated_duration_days, category, complexity)
  on table public.client_projects to authenticated;

alter table public.open_project_opportunities
  add column if not exists currency text not null default 'INR',
  add column if not exists budget_min numeric(12,2),
  add column if not exists budget_max numeric(12,2),
  add column if not exists estimated_duration_days integer,
  add column if not exists category text not null default 'Web Development',
  add column if not exists complexity text not null default 'MEDIUM';

grant select (currency, budget_min, budget_max, estimated_duration_days, category, complexity)
  on table public.open_project_opportunities to authenticated;

-- Update opportunity sync trigger to mirror non-sensitive matching fields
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

    select coalesce(pg_catalog.jsonb_agg(elem ->> 'title'), '[]'::jsonb)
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
      deadline, organization_name, status, brief_approved, approved_brief_snapshot,
      currency, budget_min, budget_max, estimated_duration_days, category, complexity, updated_at
    )
    values (
      new.id, new.title, pg_catalog.left(new.description, 500), new.required_skills,
      coalesce(v_deliv_titles, '[]'::jsonb), new.deadline, coalesce(v_org, ''),
      new.status, new.brief_approved, v_approved_brief,
      new.currency, new.budget_min, new.budget_max, new.estimated_duration_days,
      new.category, new.complexity, pg_catalog.now()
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
      currency = excluded.currency,
      budget_min = excluded.budget_min,
      budget_max = excluded.budget_max,
      estimated_duration_days = excluded.estimated_duration_days,
      category = excluded.category,
      complexity = excluded.complexity,
      updated_at = pg_catalog.now();
  else
    delete from public.open_project_opportunities where project_id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function private.sync_open_project_opportunity() from public, anon, authenticated;

alter table public.freelancer_profiles
  add column if not exists preferred_categories jsonb not null default '[]'::jsonb,
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists portfolio_published boolean not null default false;

alter table public.freelancer_profiles
  drop constraint if exists fp_timezone_len_check,
  add constraint fp_timezone_len_check check (pg_catalog.char_length(timezone) between 2 and 64);

grant select (preferred_categories, timezone, portfolio_published)
  on table public.freelancer_profiles to authenticated;
grant insert (preferred_categories, timezone, portfolio_published)
  on table public.freelancer_profiles to authenticated;
grant update (preferred_categories, timezone, portfolio_published)
  on table public.freelancer_profiles to authenticated;

alter table public.client_profiles
  add column if not exists timezone text not null default 'Asia/Kolkata';

alter table public.client_profiles
  drop constraint if exists cp_timezone_len_check,
  add constraint cp_timezone_len_check check (pg_catalog.char_length(timezone) between 2 and 64);

alter table public.certificates
  add column if not exists expiry_reminder_days integer not null default 30;

alter table public.certificates
  drop constraint if exists cert_expiry_reminder_days_check,
  add constraint cert_expiry_reminder_days_check check (expiry_reminder_days between 1 and 180);

grant select (expiry_reminder_days) on table public.certificates to authenticated;
grant update (expiry_reminder_days) on table public.certificates to authenticated;

-- ── 2. AI Cost Estimates (client-only) ───────────────────────────────────────

create table if not exists public.project_cost_estimates (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid references public.client_projects(id) on delete cascade,
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP')),
  estimated_min_cost numeric(12,2) not null check (estimated_min_cost >= 0),
  estimated_max_cost numeric(12,2) not null check (estimated_max_cost >= estimated_min_cost),
  estimated_duration_days integer not null check (estimated_duration_days between 1 and 730),
  estimated_hours_min integer not null check (estimated_hours_min >= 1),
  estimated_hours_max integer not null check (estimated_hours_max >= estimated_hours_min),
  complexity text not null check (complexity in ('LOW', 'MEDIUM', 'HIGH')),
  required_skills jsonb not null default '[]'::jsonb,
  suggested_milestones jsonb not null default '[]'::jsonb,
  suggested_deliverables jsonb not null default '[]'::jsonb,
  cost_factors jsonb not null default '[]'::jsonb,
  assumptions jsonb not null default '[]'::jsonb,
  missing_information jsonb not null default '[]'::jsonb,
  explanation text not null default '',
  provider_name text not null default 'gemini',
  model_name text not null default '',
  is_ai_approximation boolean not null default true check (is_ai_approximation = true),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_pce_client_created on public.project_cost_estimates (client_user_id, created_at desc);
create index if not exists idx_pce_project on public.project_cost_estimates (project_id) where project_id is not null;

revoke all on table public.project_cost_estimates from public, anon, authenticated;
grant select, insert, delete on table public.project_cost_estimates to authenticated;
alter table public.project_cost_estimates enable row level security;

drop policy if exists "pce_select_client" on public.project_cost_estimates;
create policy "pce_select_client" on public.project_cost_estimates
  for select to authenticated using ((select auth.uid()) = client_user_id);

drop policy if exists "pce_insert_client" on public.project_cost_estimates;
create policy "pce_insert_client" on public.project_cost_estimates
  for insert to authenticated
  with check (
    (select auth.uid()) = client_user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'client')
    and (
      project_id is null
      or exists (select 1 from public.client_projects cp where cp.id = project_cost_estimates.project_id and cp.client_user_id = (select auth.uid()))
    )
  );

drop policy if exists "pce_delete_client" on public.project_cost_estimates;
create policy "pce_delete_client" on public.project_cost_estimates
  for delete to authenticated using ((select auth.uid()) = client_user_id);

-- ── 3. Project Milestones ────────────────────────────────────────────────────

create table if not exists public.project_milestones (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid references public.project_freelancer_selections(id) on delete set null,
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  assigned_freelancer_id uuid references public.profiles(id) on delete set null,
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 200),
  description text not null default '' check (pg_catalog.char_length(description) <= 4000),
  expected_deliverables jsonb not null default '[]'::jsonb,
  client_instructions text not null default '' check (pg_catalog.char_length(client_instructions) <= 2000),
  start_date date,
  due_date date,
  estimated_progress smallint not null default 0 check (estimated_progress between 0 and 100),
  status text not null default 'NOT_STARTED'
    check (status in ('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'APPROVED', 'DELAYED')),
  submission_summary text not null default '' check (pg_catalog.char_length(submission_summary) <= 4000),
  submission_url text check (
    submission_url is null
    or (pg_catalog.char_length(submission_url) between 10 and 600 and submission_url like 'https://%')
  ),
  client_feedback text not null default '' check (pg_catalog.char_length(client_feedback) <= 3000),
  sort_order integer not null default 0,
  submitted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint pm_date_order_check check (due_date is null or start_date is null or due_date >= start_date)
);

create index if not exists idx_pmilestones_project on public.project_milestones (project_id, sort_order, created_at);
create index if not exists idx_pmilestones_freelancer on public.project_milestones (assigned_freelancer_id) where assigned_freelancer_id is not null;

revoke all on table public.project_milestones from public, anon, authenticated;
grant select, delete on table public.project_milestones to authenticated;
grant insert (
  project_id, selection_id, client_user_id, assigned_freelancer_id,
  title, description, expected_deliverables, client_instructions,
  start_date, due_date, sort_order
) on table public.project_milestones to authenticated;
grant update (
  selection_id, assigned_freelancer_id, title, description, expected_deliverables,
  client_instructions, start_date, due_date, estimated_progress, status,
  submission_summary, submission_url, client_feedback, sort_order
) on table public.project_milestones to authenticated;

alter table public.project_milestones enable row level security;

drop policy if exists "pmilestones_select_party" on public.project_milestones;
create policy "pmilestones_select_party" on public.project_milestones
  for select to authenticated
  using (
    (select auth.uid()) = client_user_id
    or (select auth.uid()) = assigned_freelancer_id
    or exists (
      select 1 from public.project_freelancer_selections s
      where s.project_id = project_milestones.project_id
        and s.freelancer_user_id = (select auth.uid())
        and s.workflow_status in ('INVITED', 'ACCEPTED', 'WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'COMPLETED')
    )
  );

drop policy if exists "pmilestones_insert_client" on public.project_milestones;
create policy "pmilestones_insert_client" on public.project_milestones
  for insert to authenticated
  with check (
    (select auth.uid()) = client_user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'client')
    and exists (select 1 from public.client_projects cp where cp.id = project_milestones.project_id and cp.client_user_id = (select auth.uid()))
  );

drop policy if exists "pmilestones_update_party" on public.project_milestones;
create policy "pmilestones_update_party" on public.project_milestones
  for update to authenticated
  using (
    (select auth.uid()) = client_user_id
    or (select auth.uid()) = assigned_freelancer_id
  )
  with check (
    (select auth.uid()) = client_user_id
    or (select auth.uid()) = assigned_freelancer_id
  );

drop policy if exists "pmilestones_delete_client" on public.project_milestones;
create policy "pmilestones_delete_client" on public.project_milestones
  for delete to authenticated
  using ((select auth.uid()) = client_user_id and status in ('NOT_STARTED', 'DELAYED'));

-- Optional milestone_id link on project_submissions
alter table public.project_submissions
  add column if not exists milestone_id uuid references public.project_milestones(id) on delete set null;
grant select (milestone_id) on table public.project_submissions to authenticated;
grant insert (milestone_id) on table public.project_submissions to authenticated;

-- ── 4. AI Deliverable Reviews (client-only; never auto-approves) ─────────────

create table if not exists public.deliverable_ai_reviews (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  submission_id uuid references public.project_submissions(id) on delete cascade,
  milestone_id uuid references public.project_milestones(id) on delete set null,
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  summary text not null default '',
  requirement_checks jsonb not null default '[]'::jsonb,
  missing_items jsonb not null default '[]'::jsonb,
  manual_inspection_items jsonb not null default '[]'::jsonb,
  provider_name text not null default 'gemini',
  model_name text not null default '',
  ai_cannot_auto_approve boolean not null default true check (ai_cannot_auto_approve = true),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_dar_project on public.deliverable_ai_reviews (project_id, created_at desc);
create index if not exists idx_dar_submission on public.deliverable_ai_reviews (submission_id) where submission_id is not null;

revoke all on table public.deliverable_ai_reviews from public, anon, authenticated;
grant select, insert, delete on table public.deliverable_ai_reviews to authenticated;
alter table public.deliverable_ai_reviews enable row level security;

drop policy if exists "dar_select_client" on public.deliverable_ai_reviews;
create policy "dar_select_client" on public.deliverable_ai_reviews
  for select to authenticated using ((select auth.uid()) = client_user_id);

drop policy if exists "dar_insert_client" on public.deliverable_ai_reviews;
create policy "dar_insert_client" on public.deliverable_ai_reviews
  for insert to authenticated
  with check (
    (select auth.uid()) = client_user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'client')
    and exists (select 1 from public.client_projects cp where cp.id = deliverable_ai_reviews.project_id and cp.client_user_id = (select auth.uid()))
  );

drop policy if exists "dar_delete_client" on public.deliverable_ai_reviews;
create policy "dar_delete_client" on public.deliverable_ai_reviews
  for delete to authenticated using ((select auth.uid()) = client_user_id);

-- ── 5. Freelancer Saved Opportunities ────────────────────────────────────────

create table if not exists public.freelancer_saved_projects (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  freelancer_user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.open_project_opportunities(project_id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  unique (freelancer_user_id, project_id)
);

create index if not exists idx_fsp_freelancer on public.freelancer_saved_projects (freelancer_user_id, created_at desc);

revoke all on table public.freelancer_saved_projects from public, anon, authenticated;
grant select, insert, delete on table public.freelancer_saved_projects to authenticated;
alter table public.freelancer_saved_projects enable row level security;

drop policy if exists "fsp_all_freelancer" on public.freelancer_saved_projects;
create policy "fsp_select_freelancer" on public.freelancer_saved_projects
  for select to authenticated using ((select auth.uid()) = freelancer_user_id);
create policy "fsp_insert_freelancer" on public.freelancer_saved_projects
  for insert to authenticated
  with check (
    (select auth.uid()) = freelancer_user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'freelancer')
  );
create policy "fsp_delete_freelancer" on public.freelancer_saved_projects
  for delete to authenticated using ((select auth.uid()) = freelancer_user_id);

-- ── 6. Freelancer Personal Work Planner (strictly owner-private) ─────────────

create table if not exists public.freelancer_tasks (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  freelancer_user_id uuid not null references public.profiles(id) on delete cascade,
  selection_id uuid references public.project_freelancer_selections(id) on delete set null,
  milestone_id uuid references public.project_milestones(id) on delete set null,
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 200),
  notes text not null default '' check (pg_catalog.char_length(notes) <= 2000),
  priority text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH')),
  status text not null default 'TODO' check (status in ('TODO', 'IN_PROGRESS', 'DONE')),
  due_date date,
  estimated_hours numeric(6,1) check (estimated_hours is null or estimated_hours between 0.5 and 500),
  ai_suggested boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_ftasks_owner_status on public.freelancer_tasks (freelancer_user_id, status, due_date);

revoke all on table public.freelancer_tasks from public, anon, authenticated;
grant select, delete on table public.freelancer_tasks to authenticated;
grant insert (freelancer_user_id, selection_id, milestone_id, title, notes, priority, status, due_date, estimated_hours, ai_suggested)
  on table public.freelancer_tasks to authenticated;
grant update (selection_id, milestone_id, title, notes, priority, status, due_date, estimated_hours, completed_at)
  on table public.freelancer_tasks to authenticated;
alter table public.freelancer_tasks enable row level security;

create policy "ftasks_select_own" on public.freelancer_tasks
  for select to authenticated using ((select auth.uid()) = freelancer_user_id);
create policy "ftasks_insert_own" on public.freelancer_tasks
  for insert to authenticated
  with check (
    (select auth.uid()) = freelancer_user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'freelancer')
  );
create policy "ftasks_update_own" on public.freelancer_tasks
  for update to authenticated
  using ((select auth.uid()) = freelancer_user_id)
  with check ((select auth.uid()) = freelancer_user_id);
create policy "ftasks_delete_own" on public.freelancer_tasks
  for delete to authenticated using ((select auth.uid()) = freelancer_user_id);

-- ── 7. Portfolio Auto Builder & Client Permission Controls ───────────────────

create table if not exists public.portfolio_showcase_items (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  freelancer_user_id uuid not null references public.profiles(id) on delete cascade,
  source_project_id uuid references public.client_projects(id) on delete set null,
  source_submission_id uuid references public.project_submissions(id) on delete set null,
  client_user_id uuid references public.profiles(id) on delete set null,
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 200),
  description text not null default '' check (pg_catalog.char_length(description) <= 3000),
  external_url text check (
    external_url is null
    or (pg_catalog.char_length(external_url) between 10 and 600 and external_url like 'https://%')
  ),
  skills jsonb not null default '[]'::jsonb,
  visibility text not null default 'PRIVATE' check (visibility in ('PRIVATE', 'PUBLIC')),
  client_permission_status text not null default 'NOT_REQUIRED'
    check (client_permission_status in ('NOT_REQUIRED', 'PENDING', 'GRANTED', 'DENIED')),
  client_permission_note text not null default '' check (pg_catalog.char_length(client_permission_note) <= 1000),
  client_permission_updated_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_psi_freelancer on public.portfolio_showcase_items (freelancer_user_id, created_at desc);
create index if not exists idx_psi_client_pending on public.portfolio_showcase_items (client_user_id)
  where client_user_id is not null and client_permission_status = 'PENDING';

revoke all on table public.portfolio_showcase_items from public, anon, authenticated;
grant select, delete on table public.portfolio_showcase_items to authenticated;
grant insert (
  freelancer_user_id, source_project_id, source_submission_id, client_user_id,
  title, description, external_url, skills, visibility, client_permission_status
) on table public.portfolio_showcase_items to authenticated;
grant update (
  title, description, external_url, skills, visibility,
  client_permission_status, client_permission_note
) on table public.portfolio_showcase_items to authenticated;

alter table public.portfolio_showcase_items enable row level security;

create policy "psi_select_policy" on public.portfolio_showcase_items
  for select to authenticated
  using (
    (select auth.uid()) = freelancer_user_id
    or (select auth.uid()) = client_user_id
    or (
      visibility = 'PUBLIC'
      and (source_project_id is null or client_permission_status = 'GRANTED')
    )
  );

create policy "psi_insert_freelancer" on public.portfolio_showcase_items
  for insert to authenticated
  with check (
    (select auth.uid()) = freelancer_user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'freelancer')
  );

create policy "psi_update_party" on public.portfolio_showcase_items
  for update to authenticated
  using ((select auth.uid()) = freelancer_user_id or (select auth.uid()) = client_user_id)
  with check ((select auth.uid()) = freelancer_user_id or (select auth.uid()) = client_user_id);

create policy "psi_delete_freelancer" on public.portfolio_showcase_items
  for delete to authenticated using ((select auth.uid()) = freelancer_user_id);

-- ── 8. Secure Shared Project Attachments & Private Storage Bucket ────────────

create table if not exists public.project_attachments (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid not null references public.project_freelancer_selections(id) on delete cascade,
  uploader_user_id uuid not null references public.profiles(id) on delete cascade,
  uploader_role text not null check (uploader_role in ('client', 'freelancer')),
  storage_path text not null unique check (
    pg_catalog.char_length(storage_path) between 10 and 300
    and storage_path not like '%..%'
    and storage_path like (selection_id::text || '/%')
  ),
  original_filename text not null check (pg_catalog.char_length(original_filename) between 1 and 255),
  mime_type text not null check (
    mime_type in (
      'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
      'text/plain', 'text/markdown', 'text/csv', 'application/zip'
    )
  ),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 10485760),
  sha256_hash text not null check (sha256_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_pattach_selection on public.project_attachments (selection_id, created_at desc);

revoke all on table public.project_attachments from public, anon, authenticated;
grant select, insert, delete on table public.project_attachments to authenticated;
alter table public.project_attachments enable row level security;

create policy "pattach_select_party" on public.project_attachments
  for select to authenticated
  using (
    exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_attachments.selection_id
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  );

create policy "pattach_insert_party" on public.project_attachments
  for insert to authenticated
  with check (
    (select auth.uid()) = uploader_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = project_attachments.uploader_role
    )
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_attachments.selection_id
        and s.project_id = project_attachments.project_id
        and (
          (project_attachments.uploader_role = 'client' and s.client_user_id = (select auth.uid()))
          or (project_attachments.uploader_role = 'freelancer' and s.freelancer_user_id = (select auth.uid()))
        )
    )
  );

create policy "pattach_delete_uploader" on public.project_attachments
  for delete to authenticated using ((select auth.uid()) = uploader_user_id);

-- Extend project_messages for read receipts & attachment links
alter table public.project_messages
  add column if not exists read_at timestamptz,
  add column if not exists attachment_id uuid references public.project_attachments(id) on delete set null;

grant select (read_at, attachment_id) on table public.project_messages to authenticated;
grant insert (attachment_id) on table public.project_messages to authenticated;
grant update (read_at) on table public.project_messages to authenticated;

drop policy if exists "pm_update_recipient_read" on public.project_messages;
create policy "pm_update_recipient_read" on public.project_messages
  for update to authenticated
  using (
    sender_user_id <> (select auth.uid())
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_messages.selection_id
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  )
  with check (
    sender_user_id <> (select auth.uid())
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_messages.selection_id
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  );

-- Private Storage bucket for project chat/shared attachments
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-attachments',
  'project-attachments',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/markdown', 'text/csv', 'application/zip']
)
on conflict (id) do nothing;

drop policy if exists "project_attachments_insert_party" on storage.objects;
create policy "project_attachments_insert_party" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-attachments'
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id::text = (storage.foldername(name))[1]
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  );

drop policy if exists "project_attachments_select_party" on storage.objects;
create policy "project_attachments_select_party" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-attachments'
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id::text = (storage.foldername(name))[1]
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  );

drop policy if exists "project_attachments_delete_owner" on storage.objects;
create policy "project_attachments_delete_owner" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-attachments'
    and (select auth.jwt()->>'sub') = owner_id
  );

-- ── 9. Project Activity Timeline (append-only) ───────────────────────────────

create table if not exists public.project_activity_logs (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid references public.project_freelancer_selections(id) on delete set null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_role text not null default 'system' check (actor_role in ('client', 'freelancer', 'system')),
  event_type text not null check (pg_catalog.char_length(event_type) between 2 and 80),
  summary text not null check (pg_catalog.char_length(summary) between 2 and 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_pal_project_created on public.project_activity_logs (project_id, created_at desc);

revoke all on table public.project_activity_logs from public, anon, authenticated;
grant select on table public.project_activity_logs to authenticated;
alter table public.project_activity_logs enable row level security;

create policy "pal_select_party" on public.project_activity_logs
  for select to authenticated
  using (
    exists (
      select 1 from public.client_projects cp
      where cp.id = project_activity_logs.project_id
        and cp.client_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.project_freelancer_selections s
      where s.project_id = project_activity_logs.project_id
        and s.freelancer_user_id = (select auth.uid())
    )
  );

-- ── 10. In-App Notifications ─────────────────────────────────────────────────

create table if not exists public.notifications (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (
    category in (
      'INVITATION', 'RESPONSE', 'MESSAGE', 'MILESTONE', 'DELIVERABLE',
      'REVISION', 'APPROVAL', 'DEADLINE', 'MEETING', 'CERTIFICATE',
      'REVIEW', 'DISPUTE', 'SYSTEM'
    )
  ),
  title text not null check (pg_catalog.char_length(title) between 2 and 160),
  body text not null default '' check (pg_catalog.char_length(body) <= 1000),
  related_project_id uuid references public.client_projects(id) on delete set null,
  link_path text not null default '/dashboard' check (pg_catalog.char_length(link_path) <= 200),
  dedupe_key text unique,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_notif_user_unread on public.notifications (user_id, is_read, created_at desc);

revoke all on table public.notifications from public, anon, authenticated;
grant select on table public.notifications to authenticated;
grant update (is_read, read_at) on table public.notifications to authenticated;
alter table public.notifications enable row level security;

create policy "notif_select_own" on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "notif_update_own" on public.notifications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ── 11. Internal Project Meeting Scheduler ───────────────────────────────────

create table if not exists public.project_meetings (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid not null references public.project_freelancer_selections(id) on delete cascade,
  proposed_by_user_id uuid not null references public.profiles(id) on delete cascade,
  proposed_by_role text not null check (proposed_by_role in ('client', 'freelancer')),
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 200),
  agenda text not null default '' check (pg_catalog.char_length(agenda) <= 2000),
  start_at timestamptz not null,
  end_at timestamptz not null,
  timezone text not null default 'Asia/Kolkata' check (pg_catalog.char_length(timezone) between 2 and 64),
  meeting_url text check (
    meeting_url is null
    or (pg_catalog.char_length(meeting_url) between 10 and 600 and meeting_url like 'https://%')
  ),
  location text not null default '' check (pg_catalog.char_length(location) <= 200),
  status text not null default 'PROPOSED'
    check (status in ('PROPOSED', 'ACCEPTED', 'DECLINED', 'RESCHEDULE_REQUESTED', 'CANCELLED', 'COMPLETED')),
  participant_note text not null default '' check (pg_catalog.char_length(participant_note) <= 1000),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint pm_valid_time_range check (end_at > start_at)
);

create unique index if not exists idx_pmeetings_dedupe
  on public.project_meetings (selection_id, start_at, pg_catalog.lower(title))
  where status not in ('CANCELLED', 'DECLINED');
create index if not exists idx_pmeetings_selection on public.project_meetings (selection_id, start_at asc);

revoke all on table public.project_meetings from public, anon, authenticated;
grant select, insert on table public.project_meetings to authenticated;
grant update (title, agenda, start_at, end_at, timezone, meeting_url, location, status, participant_note)
  on table public.project_meetings to authenticated;
alter table public.project_meetings enable row level security;

create policy "pmeetings_select_party" on public.project_meetings
  for select to authenticated
  using (
    exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_meetings.selection_id
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  );

create policy "pmeetings_insert_party" on public.project_meetings
  for insert to authenticated
  with check (
    (select auth.uid()) = proposed_by_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = project_meetings.proposed_by_role
    )
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_meetings.selection_id
        and s.project_id = project_meetings.project_id
        and (
          (project_meetings.proposed_by_role = 'client' and s.client_user_id = (select auth.uid()))
          or (project_meetings.proposed_by_role = 'freelancer' and s.freelancer_user_id = (select auth.uid()))
        )
    )
  );

create policy "pmeetings_update_party" on public.project_meetings
  for update to authenticated
  using (
    exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_meetings.selection_id
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  )
  with check (
    exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_meetings.selection_id
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  );

-- ── 12. Post-Completion Bidirectional Reviews ────────────────────────────────

create table if not exists public.project_reviews (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid not null references public.project_freelancer_selections(id) on delete cascade,
  reviewer_user_id uuid not null references public.profiles(id) on delete cascade,
  reviewee_user_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_role text not null check (reviewer_role in ('client', 'freelancer')),
  rating smallint not null check (rating between 1 and 5),
  category_ratings jsonb not null default '{}'::jsonb,
  comment text not null check (pg_catalog.char_length(pg_catalog.btrim(comment)) between 5 and 2500),
  created_at timestamptz not null default pg_catalog.now(),
  constraint previews_no_self check (reviewer_user_id <> reviewee_user_id),
  unique (project_id, reviewer_role)
);

create index if not exists idx_previews_reviewee on public.project_reviews (reviewee_user_id, created_at desc);

revoke all on table public.project_reviews from public, anon, authenticated;
grant select, insert on table public.project_reviews to authenticated;
alter table public.project_reviews enable row level security;

create policy "previews_select_public_completed" on public.project_reviews
  for select to authenticated
  using (
    (select auth.uid()) = reviewer_user_id
    or (select auth.uid()) = reviewee_user_id
    or (
      reviewer_role = 'client'
      and exists (
        select 1 from public.freelancer_profiles fp
        where fp.user_id = project_reviews.reviewee_user_id and fp.is_public = true
      )
    )
  );

create policy "previews_insert_completed_party" on public.project_reviews
  for insert to authenticated
  with check (
    (select auth.uid()) = reviewer_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = project_reviews.reviewer_role
    )
    and exists (
      select 1 from public.project_freelancer_selections s
      join public.client_projects cp on cp.id = s.project_id
      where s.id = project_reviews.selection_id
        and s.project_id = project_reviews.project_id
        and cp.status = 'COMPLETED'
        and (
          (project_reviews.reviewer_role = 'client' and s.client_user_id = (select auth.uid()) and s.freelancer_user_id = project_reviews.reviewee_user_id)
          or (project_reviews.reviewer_role = 'freelancer' and s.freelancer_user_id = (select auth.uid()) and s.client_user_id = project_reviews.reviewee_user_id)
        )
    )
  );

-- ── 13. Project Disputes (intake & tracking; NO unilateral resolution) ───────

create table if not exists public.project_disputes (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid not null references public.project_freelancer_selections(id) on delete cascade,
  milestone_id uuid references public.project_milestones(id) on delete set null,
  opened_by_user_id uuid not null references public.profiles(id) on delete cascade,
  opened_by_role text not null check (opened_by_role in ('client', 'freelancer')),
  category text not null check (
    category in ('SCOPE', 'QUALITY', 'DEADLINE', 'COMMUNICATION', 'PAYMENT', 'REQUIREMENTS', 'OTHER')
  ),
  description text not null check (pg_catalog.char_length(pg_catalog.btrim(description)) between 10 and 4000),
  evidence_links jsonb not null default '[]'::jsonb,
  status text not null default 'OPEN'
    check (status in ('OPEN', 'UNDER_REVIEW', 'AWAITING_RESPONSE', 'RESOLVED', 'CLOSED')),
  resolution_note text not null default '',
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_pdisputes_project on public.project_disputes (project_id, created_at desc);

revoke all on table public.project_disputes from public, anon, authenticated;
grant select on table public.project_disputes to authenticated;
grant insert (project_id, selection_id, milestone_id, opened_by_user_id, opened_by_role, category, description, evidence_links)
  on table public.project_disputes to authenticated;
alter table public.project_disputes enable row level security;

create policy "pdisputes_select_party" on public.project_disputes
  for select to authenticated
  using (
    exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_disputes.selection_id
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  );

create policy "pdisputes_insert_party" on public.project_disputes
  for insert to authenticated
  with check (
    (select auth.uid()) = opened_by_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = project_disputes.opened_by_role
    )
    and exists (
      select 1 from public.project_freelancer_selections s
      where s.id = project_disputes.selection_id
        and s.project_id = project_disputes.project_id
        and (
          (project_disputes.opened_by_role = 'client' and s.client_user_id = (select auth.uid()))
          or (project_disputes.opened_by_role = 'freelancer' and s.freelancer_user_id = (select auth.uid()))
        )
    )
  );

create table if not exists public.dispute_messages (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  dispute_id uuid not null references public.project_disputes(id) on delete cascade,
  sender_user_id uuid not null references public.profiles(id) on delete cascade,
  sender_role text not null check (sender_role in ('client', 'freelancer')),
  body text not null check (pg_catalog.char_length(pg_catalog.btrim(body)) between 1 and 3000),
  evidence_url text check (
    evidence_url is null
    or (pg_catalog.char_length(evidence_url) between 10 and 600 and evidence_url like 'https://%')
  ),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_dmsg_dispute on public.dispute_messages (dispute_id, created_at asc);

revoke all on table public.dispute_messages from public, anon, authenticated;
grant select, insert on table public.dispute_messages to authenticated;
alter table public.dispute_messages enable row level security;

create policy "dmsg_select_party" on public.dispute_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.project_disputes d
      join public.project_freelancer_selections s on s.id = d.selection_id
      where d.id = dispute_messages.dispute_id
        and ((select auth.uid()) = s.client_user_id or (select auth.uid()) = s.freelancer_user_id)
    )
  );

create policy "dmsg_insert_party" on public.dispute_messages
  for insert to authenticated
  with check (
    (select auth.uid()) = sender_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = dispute_messages.sender_role
    )
    and exists (
      select 1 from public.project_disputes d
      join public.project_freelancer_selections s on s.id = d.selection_id
      where d.id = dispute_messages.dispute_id
        and (
          (dispute_messages.sender_role = 'client' and s.client_user_id = (select auth.uid()))
          or (dispute_messages.sender_role = 'freelancer' and s.freelancer_user_id = (select auth.uid()))
        )
    )
  );

-- ── 14. Project Health Monitor Snapshots ─────────────────────────────────────

create table if not exists public.project_health_snapshots (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  selection_id uuid references public.project_freelancer_selections(id) on delete set null,
  health_status text not null check (health_status in ('ON_TRACK', 'AT_RISK', 'DELAYED')),
  score smallint not null check (score between 0 and 100),
  evidence jsonb not null default '[]'::jsonb,
  risk_factors jsonb not null default '[]'::jsonb,
  client_actions jsonb not null default '[]'::jsonb,
  freelancer_actions jsonb not null default '[]'::jsonb,
  ai_explanation text not null default '',
  computed_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_phs_project_time on public.project_health_snapshots (project_id, computed_at desc);

revoke all on table public.project_health_snapshots from public, anon, authenticated;
grant select, insert on table public.project_health_snapshots to authenticated;
alter table public.project_health_snapshots enable row level security;

create policy "phs_select_party" on public.project_health_snapshots
  for select to authenticated
  using (
    exists (
      select 1 from public.client_projects cp
      where cp.id = project_health_snapshots.project_id
        and cp.client_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.project_freelancer_selections s
      where s.project_id = project_health_snapshots.project_id
        and s.freelancer_user_id = (select auth.uid())
    )
  );

create policy "phs_insert_party" on public.project_health_snapshots
  for insert to authenticated
  with check (
    exists (
      select 1 from public.client_projects cp
      where cp.id = project_health_snapshots.project_id
        and cp.client_user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.project_freelancer_selections s
      where s.project_id = project_health_snapshots.project_id
        and s.freelancer_user_id = (select auth.uid())
    )
  );

-- ── 15. Security-Definer Guard & Activity/Notification Triggers ──────────────

create or replace function private.guard_portfolio_showcase()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_owner_client uuid;
begin
  v_actor := (select auth.uid());

  if tg_op = 'INSERT' then
    if new.source_project_id is not null then
      select cp.client_user_id into v_owner_client
      from public.client_projects cp
      where cp.id = new.source_project_id;
      new.client_user_id := v_owner_client;
      new.client_permission_status := 'PENDING';
      new.visibility := 'PRIVATE'; -- Client-owned project work NEVER starts PUBLIC
    else
      new.client_user_id := null;
      new.client_permission_status := 'NOT_REQUIRED';
    end if;
    return new;
  end if;

  if v_actor is not null and v_actor = old.client_user_id and v_actor <> old.freelancer_user_id then
    -- Client may ONLY update permission fields, never title/description/skills/visibility
    if new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.external_url is distinct from old.external_url
       or new.skills is distinct from old.skills
       or new.visibility is distinct from old.visibility then
      raise exception 'Clients can only grant or deny portfolio permission.' using errcode = '42501';
    end if;
    if new.client_permission_status not in ('PENDING', 'GRANTED', 'DENIED') then
      raise exception 'Invalid client permission status.' using errcode = '23514';
    end if;
    new.client_permission_updated_at := pg_catalog.now();
    return new;
  end if;

  if v_actor is not null and v_actor = old.freelancer_user_id then
    if old.source_project_id is not null then
      if new.client_permission_status is distinct from old.client_permission_status
         and new.client_permission_status <> 'PENDING' then
        raise exception 'Only the project client can grant or deny portfolio permission.' using errcode = '42501';
      end if;
      if new.visibility = 'PUBLIC' and new.client_permission_status <> 'GRANTED' then
        raise exception 'Explicit client permission is required before publishing client project work.' using errcode = '42501';
      end if;
    end if;
    new.updated_at := pg_catalog.now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_psi_guard on public.portfolio_showcase_items;
create trigger trg_psi_guard
  before insert or update on public.portfolio_showcase_items
  for each row execute function private.guard_portfolio_showcase();
revoke all on function private.guard_portfolio_showcase() from public, anon, authenticated;

create or replace function private.guard_milestones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
begin
  v_actor := (select auth.uid());
  if tg_op = 'INSERT' then
    new.status := 'NOT_STARTED';
    new.estimated_progress := 0;
    new.submitted_at := null;
    new.approved_at := null;
    return new;
  end if;

  if new.project_id is distinct from old.project_id or new.client_user_id is distinct from old.client_user_id then
    raise exception 'Milestone project ownership cannot be changed.' using errcode = '42501';
  end if;

  if v_actor is not null and v_actor = old.assigned_freelancer_id and v_actor <> old.client_user_id then
    -- Freelancers cannot alter requirements, deadlines, instructions, or self-approve
    if new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.expected_deliverables is distinct from old.expected_deliverables
       or new.client_instructions is distinct from old.client_instructions
       or new.due_date is distinct from old.due_date
       or new.start_date is distinct from old.start_date
       or new.client_feedback is distinct from old.client_feedback then
      raise exception 'Freelancers cannot modify client-approved milestone definitions.' using errcode = '42501';
    end if;
    if new.status in ('APPROVED', 'REVISION_REQUESTED') then
      raise exception 'Freelancers cannot approve or request revisions on milestones.' using errcode = '42501';
    end if;
    if new.status = 'SUBMITTED_FOR_REVIEW' then
      new.submitted_at := pg_catalog.now();
      new.estimated_progress := 100;
    elsif new.estimated_progress >= 100 and new.status <> 'SUBMITTED_FOR_REVIEW' then
      new.estimated_progress := 99;
    end if;
  elsif v_actor is not null and v_actor = old.client_user_id then
    if new.status = 'APPROVED' and old.status is distinct from 'APPROVED' then
      if old.status <> 'SUBMITTED_FOR_REVIEW' then
        raise exception 'Milestone must be submitted for review before approval.' using errcode = '42501';
      end if;
      new.approved_at := pg_catalog.now();
      new.estimated_progress := 100;
    end if;
    if old.status in ('SUBMITTED_FOR_REVIEW', 'APPROVED')
       and (new.title is distinct from old.title or new.description is distinct from old.description) then
      raise exception 'Milestone requirements cannot be changed after work is submitted.' using errcode = '42501';
    end if;
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_pmilestones_guard on public.project_milestones;
create trigger trg_pmilestones_guard
  before insert or update on public.project_milestones
  for each row execute function private.guard_milestones();
revoke all on function private.guard_milestones() from public, anon, authenticated;

-- Sync project_milestones activity & auto-recalculate real project progress when milestones exist
create or replace function private.log_milestone_activity_and_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total int;
  v_sum numeric;
  v_avg smallint;
  v_prev text;
begin
  -- Activity log
  if tg_op = 'INSERT' then
    insert into public.project_activity_logs (project_id, selection_id, actor_user_id, actor_role, event_type, summary)
    values (new.project_id, new.selection_id, new.client_user_id, 'client', 'MILESTONE_CREATED', 'Created milestone: ' || new.title);
    if new.assigned_freelancer_id is not null then
      insert into public.notifications (user_id, category, title, body, related_project_id, link_path, dedupe_key)
      values (
        new.assigned_freelancer_id, 'MILESTONE', 'New Milestone Assigned',
        'Client created milestone "' || new.title || '".',
        new.project_id, '/freelancer/projects', 'ms-create-' || new.id::text
      ) on conflict (dedupe_key) do nothing;
    end if;
  elsif new.status is distinct from old.status then
    insert into public.project_activity_logs (project_id, selection_id, actor_user_id, actor_role, event_type, summary)
    values (
      new.project_id, new.selection_id, (select auth.uid()),
      case when (select auth.uid()) = new.client_user_id then 'client' else 'freelancer' end,
      'MILESTONE_' || new.status,
      'Milestone "' || new.title || '" moved to ' || new.status
    );
    if new.status = 'SUBMITTED_FOR_REVIEW' then
      insert into public.notifications (user_id, category, title, body, related_project_id, link_path)
      values (new.client_user_id, 'DELIVERABLE', 'Milestone Submitted', 'Milestone "' || new.title || '" is awaiting your review.', new.project_id, '/client/projects');
    elsif new.status in ('REVISION_REQUESTED', 'APPROVED') and new.assigned_freelancer_id is not null then
      insert into public.notifications (user_id, category, title, body, related_project_id, link_path)
      values (
        new.assigned_freelancer_id,
        case when new.status = 'APPROVED' then 'APPROVAL' else 'REVISION' end,
        case when new.status = 'APPROVED' then 'Milestone Approved' else 'Revision Requested' end,
        'Milestone "' || new.title || '" updated to ' || new.status || '.',
        new.project_id, '/freelancer/projects'
      );
    end if;
  end if;

  -- Recalculate real progress average from milestones
  select count(*), coalesce(sum(estimated_progress), 0) into v_total, v_sum
  from public.project_milestones where project_id = new.project_id;
  if v_total > 0 then
    v_avg := round(v_sum / v_total)::smallint;
    v_prev := coalesce(pg_catalog.current_setting('briefready.internal_workflow_sync', true), '0');
    perform pg_catalog.set_config('briefready.internal_workflow_sync', '1', true);
    update public.client_projects set progress_percent = v_avg where id = new.project_id;
    perform pg_catalog.set_config('briefready.internal_workflow_sync', v_prev, true);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_pmilestones_activity on public.project_milestones;
create trigger trg_pmilestones_activity
  after insert or update on public.project_milestones
  for each row execute function private.log_milestone_activity_and_notify();
revoke all on function private.log_milestone_activity_and_notify() from public, anon, authenticated;

-- Activity & notifications for client_projects
create or replace function private.log_project_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.project_activity_logs (project_id, actor_user_id, actor_role, event_type, summary)
    values (new.id, new.client_user_id, 'client', 'PROJECT_CREATED', 'Project created: ' || new.title);
  else
    if new.brief_approved and not old.brief_approved then
      insert into public.project_activity_logs (project_id, actor_user_id, actor_role, event_type, summary)
      values (new.id, new.client_user_id, 'client', 'BRIEF_APPROVED', 'Project brief approved and published.');
    end if;
    if new.status is distinct from old.status then
      insert into public.project_activity_logs (project_id, actor_user_id, actor_role, event_type, summary)
      values (new.id, (select auth.uid()), coalesce((select p.account_role from public.profiles p where p.id = (select auth.uid())), 'system'), 'PROJECT_STATUS_' || new.status, 'Project status changed to ' || new.status);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_client_projects_events on public.client_projects;
create trigger trg_client_projects_events
  after insert or update on public.client_projects
  for each row execute function private.log_project_events();
revoke all on function private.log_project_events() from public, anon, authenticated;

-- Activity & notifications for project_freelancer_selections
create or replace function private.log_selection_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.project_activity_logs (project_id, selection_id, actor_user_id, actor_role, event_type, summary)
    values (new.project_id, new.id, new.client_user_id, 'client', 'FREELANCER_INVITED', 'Freelancer shortlisted/invited (' || new.selection_status || ').');
    insert into public.notifications (user_id, category, title, body, related_project_id, link_path, dedupe_key)
    values (
      new.freelancer_user_id, 'INVITATION', 'New Project Invitation',
      'You were invited to "' || new.shared_project_title || '".',
      new.project_id, '/freelancer/projects', 'inv-' || new.id::text
    ) on conflict (dedupe_key) do nothing;
  elsif new.workflow_status is distinct from old.workflow_status then
    insert into public.project_activity_logs (project_id, selection_id, actor_user_id, actor_role, event_type, summary)
    values (
      new.project_id, new.id, (select auth.uid()),
      case when (select auth.uid()) = new.freelancer_user_id then 'freelancer' else 'client' end,
      'SELECTION_' || new.workflow_status,
      'Collaboration status changed to ' || new.workflow_status
    );
    if new.workflow_status in ('ACCEPTED', 'DECLINED') then
      insert into public.notifications (user_id, category, title, body, related_project_id, link_path, dedupe_key)
      values (
        new.client_user_id, 'RESPONSE', 'Invitation ' || new.workflow_status,
        'Freelancer responded ' || new.workflow_status || ' to "' || new.shared_project_title || '".',
        new.project_id, '/client/projects', 'resp-' || new.id::text || '-' || new.workflow_status
      ) on conflict (dedupe_key) do nothing;
    elsif new.workflow_status = 'COMPLETED' then
      insert into public.notifications (user_id, category, title, body, related_project_id, link_path, dedupe_key)
      values (
        new.freelancer_user_id, 'APPROVAL', 'Project Completed',
        'Client approved completion of "' || new.shared_project_title || '".',
        new.project_id, '/freelancer/projects', 'done-' || new.id::text
      ) on conflict (dedupe_key) do nothing;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pfs_events on public.project_freelancer_selections;
create trigger trg_pfs_events
  after insert or update on public.project_freelancer_selections
  for each row execute function private.log_selection_events();
revoke all on function private.log_selection_events() from public, anon, authenticated;

-- Activity & notifications for chat messages
create or replace function private.log_message_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient uuid;
  v_link text;
begin
  select
    case when new.sender_role = 'client' then s.freelancer_user_id else s.client_user_id end,
    case when new.sender_role = 'client' then '/freelancer/messages' else '/client/messages' end
  into v_recipient, v_link
  from public.project_freelancer_selections s
  where s.id = new.selection_id;

  if v_recipient is not null then
    insert into public.notifications (user_id, category, title, body, related_project_id, link_path, dedupe_key)
    values (
      v_recipient, 'MESSAGE', 'New Project Message',
      pg_catalog.left(new.body, 140),
      new.project_id, v_link, 'msg-' || new.id::text
    ) on conflict (dedupe_key) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pm_notify on public.project_messages;
create trigger trg_pm_notify
  after insert on public.project_messages
  for each row execute function private.log_message_notification();
revoke all on function private.log_message_notification() from public, anon, authenticated;

-- Activity & notifications for meetings
create or replace function private.log_meeting_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient uuid;
  v_link text;
begin
  select
    case when (select auth.uid()) = s.client_user_id then s.freelancer_user_id else s.client_user_id end,
    case when (select auth.uid()) = s.client_user_id then '/freelancer/meetings' else '/client/meetings' end
  into v_recipient, v_link
  from public.project_freelancer_selections s where s.id = new.selection_id;

  insert into public.project_activity_logs (project_id, selection_id, actor_user_id, actor_role, event_type, summary)
  values (
    new.project_id, new.selection_id, (select auth.uid()),
    coalesce((select p.account_role from public.profiles p where p.id = (select auth.uid())), new.proposed_by_role),
    case when tg_op = 'INSERT' then 'MEETING_PROPOSED' else 'MEETING_' || new.status end,
    'Meeting "' || new.title || '" (' || new.status || ')'
  );

  if v_recipient is not null then
    insert into public.notifications (user_id, category, title, body, related_project_id, link_path)
    values (
      v_recipient, 'MEETING',
      case when tg_op = 'INSERT' then 'New Meeting Proposed' else 'Meeting ' || new.status end,
      new.title, new.project_id, v_link
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pmeetings_events on public.project_meetings;
create trigger trg_pmeetings_events
  after insert or update on public.project_meetings
  for each row execute function private.log_meeting_events();
revoke all on function private.log_meeting_events() from public, anon, authenticated;

-- Enable Realtime on project_messages and notifications (idempotent)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'project_messages'
  ) then
    alter publication supabase_realtime add table public.project_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;
