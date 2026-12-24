-- ============================================================================
-- BriefReady — Round 3 Platform Upgrades Migration (ADDITIVE & IDEMPOTENT)
-- ============================================================================
-- File: docs/migrations/20261224_round3_platform_upgrades.sql
-- Target: Supabase PostgreSQL 17 (BriefReady: mtrryzpwamgavhxagxur)
-- Safety: ADDITIVE ONLY. Zero destructive drops of tables, columns, or data.
--         Preserves all 33 existing tables, 4 private buckets, and existing RLS.
--
-- Adds / Extends:
--   1. Admin role support (DB-only assignment; authenticated users CANNOT self-assign 'admin')
--      + private.is_platform_admin() helper
--      + public.admin_audit_logs (append-only admin audit trail)
--   2. Certificate EXPIRED status + manual reviewer columns + admin review policies
--   3. Milestone acceptance_criteria & dependencies; Submission revision tracking
--   4. Improvement 1: public.execution_plans & public.execution_tasks
--   5. Improvement 2: Deliverable AI review verification status, inconsistencies,
--      recommendations, evidence_sources, and compared_submission_id
--   6. Admin Dispute Review: resolution columns on project_disputes +
--      admin-only public.dispute_internal_notes (hidden from client/freelancer)
--   7. External Calendar Integration: public.user_calendar_integrations (metadata only)
--      + private.calendar_oauth_tokens (zero PostgREST access)
--      + sync columns on public.project_meetings
--   8. Additive foreign-key indexes for query performance
--
-- Rollback Strategy:
--   Every table and column is additive. To roll back safely without data loss,
--   disable Round 3 routes or drop only newly added Round 3 tables after backup.
-- ============================================================================

-- ── 0. Secure Helper: private.is_platform_admin() ────────────────────────────

create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.account_role = 'admin'
  );
$$;

revoke all on function private.is_platform_admin() from public, anon;
grant execute on function private.is_platform_admin() to authenticated;

-- ── 1. Admin Role Support & Immutable Audit Logs ─────────────────────────────

do $$
declare
  v_con_name text;
begin
  for v_con_name in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'profiles'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%account_role%'
  loop
    execute format('alter table public.profiles drop constraint if exists %I', v_con_name);
  end loop;
end;
$$;

alter table public.profiles
  add constraint profiles_account_role_check
  check (account_role in ('client', 'freelancer', 'admin'));

-- Harden profile role trigger so authenticated callers can NEVER assign 'admin'.
create or replace function private.enforce_profile_role_and_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_jwt_role text;
begin
  v_actor := (select auth.uid());
  v_jwt_role := coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '');

  -- Block self-escalation to 'admin' from any end-user JWT session.
  if new.account_role = 'admin'
     and new.account_role is distinct from old.account_role
     and v_actor is not null
     and v_jwt_role <> 'service_role' then
    raise exception 'Assigning the admin role via client or user API is forbidden.'
      using errcode = '42501';
  end if;

  if old.account_role is not null and new.account_role is distinct from old.account_role then
    raise exception 'Changing account_role once assigned is forbidden.'
      using errcode = '42501';
  end if;

  if v_actor is not null
     and v_jwt_role <> 'service_role'
     and new.identity_verification_status is distinct from old.identity_verification_status then
    raise exception 'Updating identity_verification_status directly is forbidden.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_profile_role_and_identity() from public, anon, authenticated;

create table if not exists public.admin_audit_logs (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  admin_user_id uuid references public.profiles(id) on delete set null,
  action_type text not null check (pg_catalog.char_length(pg_catalog.btrim(action_type)) between 2 and 80),
  target_table text not null check (pg_catalog.char_length(pg_catalog.btrim(target_table)) between 2 and 80),
  target_id text not null check (pg_catalog.char_length(pg_catalog.btrim(target_id)) between 1 and 120),
  previous_state jsonb not null default '{}'::jsonb,
  new_state jsonb not null default '{}'::jsonb,
  reason text not null default '' check (pg_catalog.char_length(reason) <= 2000),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_aal_created on public.admin_audit_logs (created_at desc);
create index if not exists idx_aal_target on public.admin_audit_logs (target_table, target_id, created_at desc);

revoke all on table public.admin_audit_logs from public, anon, authenticated;
grant select, insert on table public.admin_audit_logs to authenticated;
alter table public.admin_audit_logs enable row level security;

drop policy if exists "aal_select_admin" on public.admin_audit_logs;
create policy "aal_select_admin" on public.admin_audit_logs
  for select to authenticated
  using (private.is_platform_admin());

drop policy if exists "aal_insert_admin" on public.admin_audit_logs;
create policy "aal_insert_admin" on public.admin_audit_logs
  for insert to authenticated
  with check (
    private.is_platform_admin()
    and (select auth.uid()) = admin_user_id
  );

-- ── 2. Certificates: EXPIRED Status + Manual Reviewer Workflow ───────────────

do $$
declare
  v_con_name text;
begin
  for v_con_name in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'certificates'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%verification_status%'
  loop
    execute format('alter table public.certificates drop constraint if exists %I', v_con_name);
  end loop;
end;
$$;

alter table public.certificates
  add constraint certificates_verification_status_check
  check (verification_status in ('VERIFIED', 'PENDING', 'REJECTED', 'UNVERIFIED', 'EXPIRED'));

alter table public.certificates
  add column if not exists extracted_expiry_date date,
  add column if not exists reviewed_by_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewer_notes text not null default '' check (pg_catalog.char_length(reviewer_notes) <= 2000),
  add column if not exists reviewer_evidence_url text check (
    reviewer_evidence_url is null
    or (pg_catalog.char_length(reviewer_evidence_url) between 10 and 600 and reviewer_evidence_url like 'https://%')
  );

-- Grant SELECT on new reviewer metadata columns to authenticated (never INSERT/UPDATE for freelancers).
grant select (extracted_expiry_date, reviewed_by_user_id, reviewed_at, reviewer_notes, reviewer_evidence_url)
  on table public.certificates to authenticated;

drop policy if exists "certs_select_admin" on public.certificates;
create policy "certs_select_admin" on public.certificates
  for select to authenticated
  using (private.is_platform_admin());

drop policy if exists "certs_audit_select_admin" on public.certificate_verification_audit_logs;
create policy "certs_audit_select_admin" on public.certificate_verification_audit_logs
  for select to authenticated
  using (private.is_platform_admin());

drop policy if exists "cert_ver_select_admin" on public.certificate_verifications;
create policy "cert_ver_select_admin" on public.certificate_verifications
  for select to authenticated
  using (private.is_platform_admin());

-- Allow admins to read certificate objects in Storage for manual verification review.
drop policy if exists "certificates_select_admin" on storage.objects;
create policy "certificates_select_admin" on storage.objects
  for select to authenticated
  using (bucket_id = 'certificates' and private.is_platform_admin());

-- ── 3. Milestones & Submissions Extensions ───────────────────────────────────

alter table public.project_milestones
  add column if not exists acceptance_criteria jsonb not null default '[]'::jsonb,
  add column if not exists dependencies jsonb not null default '[]'::jsonb;

grant select (acceptance_criteria, dependencies) on table public.project_milestones to authenticated;
grant insert (acceptance_criteria, dependencies) on table public.project_milestones to authenticated;
grant update (acceptance_criteria, dependencies) on table public.project_milestones to authenticated;

alter table public.project_submissions
  add column if not exists revision_number integer not null default 1 check (revision_number >= 1),
  add column if not exists previous_submission_id uuid references public.project_submissions(id) on delete set null,
  add column if not exists attachment_ids jsonb not null default '[]'::jsonb;

grant select (revision_number, previous_submission_id, attachment_ids) on table public.project_submissions to authenticated;
grant insert (revision_number, previous_submission_id, attachment_ids) on table public.project_submissions to authenticated;

-- ── 4. Improvement 1: AI Project Execution Plans & Tasks ─────────────────────

create table if not exists public.execution_plans (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  version integer not null default 1 check (version >= 1),
  summary text not null default '' check (pg_catalog.char_length(summary) <= 4000),
  suggested_milestones jsonb not null default '[]'::jsonb,
  missing_tasks jsonb not null default '[]'::jsonb,
  risk_status text not null default 'ON_TRACK' check (risk_status in ('ON_TRACK', 'AT_RISK', 'DELAYED')),
  risk_explanation text not null default '' check (pg_catalog.char_length(risk_explanation) <= 4000),
  risk_recommendations jsonb not null default '[]'::jsonb,
  client_approved boolean not null default false,
  approved_at timestamptz,
  provider_name text not null default 'gemini',
  model_name text not null default '',
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (project_id, version)
);

create index if not exists idx_exec_plans_project on public.execution_plans (project_id, version desc);

revoke all on table public.execution_plans from public, anon, authenticated;
grant select, delete on table public.execution_plans to authenticated;
grant insert (
  project_id, client_user_id, version, summary, suggested_milestones,
  missing_tasks, risk_status, risk_explanation, risk_recommendations,
  provider_name, model_name
) on table public.execution_plans to authenticated;
grant update (
  summary, suggested_milestones, missing_tasks, risk_status, risk_explanation,
  risk_recommendations, client_approved, approved_at, updated_at
) on table public.execution_plans to authenticated;

alter table public.execution_plans enable row level security;

drop policy if exists "ep_select_party" on public.execution_plans;
create policy "ep_select_party" on public.execution_plans
  for select to authenticated
  using (
    (select auth.uid()) = client_user_id
    or exists (
      select 1 from public.project_freelancer_selections s
      where s.project_id = execution_plans.project_id
        and s.freelancer_user_id = (select auth.uid())
        and s.workflow_status in ('INVITED', 'ACCEPTED', 'WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'COMPLETED')
    )
    or private.is_platform_admin()
  );

drop policy if exists "ep_insert_client" on public.execution_plans;
create policy "ep_insert_client" on public.execution_plans
  for insert to authenticated
  with check (
    (select auth.uid()) = client_user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'client')
    and exists (select 1 from public.client_projects cp where cp.id = execution_plans.project_id and cp.client_user_id = (select auth.uid()))
  );

drop policy if exists "ep_update_client" on public.execution_plans;
create policy "ep_update_client" on public.execution_plans
  for update to authenticated
  using ((select auth.uid()) = client_user_id)
  with check ((select auth.uid()) = client_user_id);

drop policy if exists "ep_delete_client" on public.execution_plans;
create policy "ep_delete_client" on public.execution_plans
  for delete to authenticated
  using ((select auth.uid()) = client_user_id and client_approved = false);

create table if not exists public.execution_tasks (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  plan_id uuid references public.execution_plans(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  milestone_id uuid references public.project_milestones(id) on delete set null,
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  assigned_freelancer_id uuid references public.profiles(id) on delete set null,
  task_key text not null check (pg_catalog.char_length(pg_catalog.btrim(task_key)) between 1 and 40),
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 200),
  description text not null default '' check (pg_catalog.char_length(description) <= 3000),
  acceptance_criteria jsonb not null default '[]'::jsonb,
  dependencies jsonb not null default '[]'::jsonb,
  priority text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH')),
  status text not null default 'NOT_STARTED'
    check (status in ('NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED')),
  blocked_reason text not null default '' check (pg_catalog.char_length(blocked_reason) <= 1000),
  estimated_hours numeric(6,1) check (estimated_hours is null or estimated_hours between 0.5 and 500),
  suggested_due_date date,
  ai_generated boolean not null default false,
  completed_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (project_id, task_key)
);

create index if not exists idx_exec_tasks_project on public.execution_tasks (project_id, sort_order, created_at);
create index if not exists idx_exec_tasks_freelancer on public.execution_tasks (assigned_freelancer_id, status)
  where assigned_freelancer_id is not null;
create index if not exists idx_exec_tasks_plan on public.execution_tasks (plan_id) where plan_id is not null;

revoke all on table public.execution_tasks from public, anon, authenticated;
grant select, delete on table public.execution_tasks to authenticated;
grant insert (
  plan_id, project_id, milestone_id, client_user_id, assigned_freelancer_id,
  task_key, title, description, acceptance_criteria, dependencies,
  priority, status, estimated_hours, suggested_due_date, ai_generated, sort_order
) on table public.execution_tasks to authenticated;
grant update (
  milestone_id, assigned_freelancer_id, title, description, acceptance_criteria,
  dependencies, priority, status, blocked_reason, estimated_hours,
  suggested_due_date, completed_at, sort_order, updated_at
) on table public.execution_tasks to authenticated;

alter table public.execution_tasks enable row level security;

drop policy if exists "et_select_party" on public.execution_tasks;
create policy "et_select_party" on public.execution_tasks
  for select to authenticated
  using (
    (select auth.uid()) = client_user_id
    or (select auth.uid()) = assigned_freelancer_id
    or exists (
      select 1 from public.project_freelancer_selections s
      where s.project_id = execution_tasks.project_id
        and s.freelancer_user_id = (select auth.uid())
        and s.workflow_status in ('INVITED', 'ACCEPTED', 'WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'COMPLETED')
    )
    or private.is_platform_admin()
  );

drop policy if exists "et_insert_client" on public.execution_tasks;
create policy "et_insert_client" on public.execution_tasks
  for insert to authenticated
  with check (
    (select auth.uid()) = client_user_id
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_role = 'client')
    and exists (select 1 from public.client_projects cp where cp.id = execution_tasks.project_id and cp.client_user_id = (select auth.uid()))
  );

drop policy if exists "et_update_party" on public.execution_tasks;
create policy "et_update_party" on public.execution_tasks
  for update to authenticated
  using ((select auth.uid()) = client_user_id or (select auth.uid()) = assigned_freelancer_id)
  with check ((select auth.uid()) = client_user_id or (select auth.uid()) = assigned_freelancer_id);

drop policy if exists "et_delete_client" on public.execution_tasks;
create policy "et_delete_client" on public.execution_tasks
  for delete to authenticated
  using ((select auth.uid()) = client_user_id);

-- Guard execution_tasks: AI never inserts COMPLETED; freelancers cannot rewrite client acceptance criteria or due dates.
create or replace function private.guard_execution_tasks()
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
    if new.ai_generated then
      new.status := 'NOT_STARTED';
      new.completed_at := null;
    end if;
    return new;
  end if;

  if new.project_id is distinct from old.project_id or new.client_user_id is distinct from old.client_user_id then
    raise exception 'Task project ownership cannot be changed.' using errcode = '42501';
  end if;

  if v_actor is not null and v_actor = old.assigned_freelancer_id and v_actor <> old.client_user_id then
    if new.title is distinct from old.title
       or new.description is distinct from old.description
       or new.acceptance_criteria is distinct from old.acceptance_criteria
       or new.dependencies is distinct from old.dependencies
       or new.suggested_due_date is distinct from old.suggested_due_date then
      raise exception 'Freelancers cannot modify client-defined task requirements or deadlines.' using errcode = '42501';
    end if;
  end if;

  if new.status = 'COMPLETED' and old.status is distinct from 'COMPLETED' then
    new.completed_at := pg_catalog.now();
  elsif new.status <> 'COMPLETED' then
    new.completed_at := null;
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_exec_tasks_guard on public.execution_tasks;
create trigger trg_exec_tasks_guard
  before insert or update on public.execution_tasks
  for each row execute function private.guard_execution_tasks();
revoke all on function private.guard_execution_tasks() from public, anon, authenticated;

-- ── 5. Improvement 2: Upgraded Deliverable AI Verification Columns ───────────

alter table public.deliverable_ai_reviews
  add column if not exists verification_summary_status text not null default 'NEEDS_REVIEW'
    check (verification_summary_status in ('PASS', 'NEEDS_REVIEW', 'MISSING', 'INCOMPLETE')),
  add column if not exists inconsistencies jsonb not null default '[]'::jsonb,
  add column if not exists recommendations jsonb not null default '[]'::jsonb,
  add column if not exists evidence_sources jsonb not null default '[]'::jsonb,
  add column if not exists compared_submission_id uuid references public.project_submissions(id) on delete set null;

grant select (verification_summary_status, inconsistencies, recommendations, evidence_sources, compared_submission_id)
  on table public.deliverable_ai_reviews to authenticated;
grant insert (verification_summary_status, inconsistencies, recommendations, evidence_sources, compared_submission_id)
  on table public.deliverable_ai_reviews to authenticated;

-- ── 6. Admin Dispute Review Console & Internal Notes ─────────────────────────

alter table public.project_disputes
  add column if not exists assigned_admin_id uuid references public.profiles(id) on delete set null,
  add column if not exists resolved_by_admin_id uuid references public.profiles(id) on delete set null,
  add column if not exists resolved_at timestamptz,
  add column if not exists resolution_decision text not null default '' check (pg_catalog.char_length(resolution_decision) <= 120);

grant select (assigned_admin_id, resolved_by_admin_id, resolved_at, resolution_decision)
  on table public.project_disputes to authenticated;

drop policy if exists "pdisputes_select_admin" on public.project_disputes;
create policy "pdisputes_select_admin" on public.project_disputes
  for select to authenticated
  using (private.is_platform_admin());

drop policy if exists "dmsg_select_admin" on public.dispute_messages;
create policy "dmsg_select_admin" on public.dispute_messages
  for select to authenticated
  using (private.is_platform_admin());

drop policy if exists "pdisputes_update_admin" on public.project_disputes;
create policy "pdisputes_update_admin" on public.project_disputes
  for update to authenticated
  using (private.is_platform_admin())
  with check (private.is_platform_admin());

-- Column-level UPDATE grant strictly guarded by RLS policy pdisputes_update_admin
-- (Clients and Freelancers still have ZERO update access!)
grant update (status, resolution_note, assigned_admin_id, resolved_by_admin_id, resolved_at, resolution_decision, updated_at)
  on table public.project_disputes to authenticated;

create table if not exists public.dispute_internal_notes (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  dispute_id uuid not null references public.project_disputes(id) on delete cascade,
  admin_user_id uuid not null references public.profiles(id) on delete cascade,
  note text not null check (pg_catalog.char_length(pg_catalog.btrim(note)) between 2 and 4000),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_din_dispute on public.dispute_internal_notes (dispute_id, created_at desc);

revoke all on table public.dispute_internal_notes from public, anon, authenticated;
grant select, insert on table public.dispute_internal_notes to authenticated;
alter table public.dispute_internal_notes enable row level security;

drop policy if exists "din_select_admin" on public.dispute_internal_notes;
create policy "din_select_admin" on public.dispute_internal_notes
  for select to authenticated
  using (private.is_platform_admin());

drop policy if exists "din_insert_admin" on public.dispute_internal_notes;
create policy "din_insert_admin" on public.dispute_internal_notes
  for insert to authenticated
  with check (
    private.is_platform_admin()
    and (select auth.uid()) = admin_user_id
  );

-- ── 7. External Calendar Integration (Defense-in-Depth Token Isolation) ──────

-- Non-sensitive connection status visible strictly to owning user.
create table if not exists public.user_calendar_integrations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('google')),
  account_email text not null default '' check (pg_catalog.char_length(account_email) <= 200),
  calendar_id text not null default 'primary' check (pg_catalog.char_length(calendar_id) <= 200),
  is_connected boolean not null default false,
  connected_at timestamptz,
  last_synced_at timestamptz,
  updated_at timestamptz not null default pg_catalog.now(),
  unique (user_id, provider)
);

revoke all on table public.user_calendar_integrations from public, anon, authenticated;
grant select, delete on table public.user_calendar_integrations to authenticated;
alter table public.user_calendar_integrations enable row level security;

drop policy if exists "uci_select_own" on public.user_calendar_integrations;
create policy "uci_select_own" on public.user_calendar_integrations
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "uci_delete_own" on public.user_calendar_integrations;
create policy "uci_delete_own" on public.user_calendar_integrations
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Encrypted OAuth tokens live ONLY in private schema (ZERO access via PostgREST/anon/authenticated).
create table if not exists private.calendar_oauth_tokens (
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null check (provider in ('google')),
  encrypted_access_token text not null,
  encrypted_refresh_token text,
  token_expires_at timestamptz,
  scope text not null default '',
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, provider)
);

revoke all on table private.calendar_oauth_tokens from public, anon, authenticated;

-- Service-role-only helper to upsert encrypted OAuth tokens safely without exposing `private` via PostgREST.
create or replace function public.store_calendar_oauth_token(
  p_user_id uuid,
  p_provider text,
  p_encrypted_access_token text,
  p_encrypted_refresh_token text,
  p_scope text default '',
  p_account_email text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Service role required.' using errcode = '42501';
  end if;
  insert into private.calendar_oauth_tokens (
    user_id, provider, encrypted_access_token, encrypted_refresh_token, scope, updated_at
  )
  values (
    p_user_id, p_provider, p_encrypted_access_token, p_encrypted_refresh_token, coalesce(p_scope, ''), pg_catalog.now()
  )
  on conflict (user_id, provider) do update set
    encrypted_access_token = excluded.encrypted_access_token,
    encrypted_refresh_token = coalesce(excluded.encrypted_refresh_token, private.calendar_oauth_tokens.encrypted_refresh_token),
    scope = excluded.scope,
    updated_at = pg_catalog.now();

  insert into public.user_calendar_integrations (user_id, provider, account_email, is_connected, connected_at, updated_at)
  values (p_user_id, p_provider, coalesce(p_account_email, ''), true, pg_catalog.now(), pg_catalog.now())
  on conflict (user_id, provider) do update set
    account_email = case when excluded.account_email <> '' then excluded.account_email else public.user_calendar_integrations.account_email end,
    is_connected = true,
    connected_at = pg_catalog.now(),
    updated_at = pg_catalog.now();
end;
$$;

revoke all on function public.store_calendar_oauth_token(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.store_calendar_oauth_token(uuid, text, text, text, text, text) to service_role;

alter table public.project_meetings
  add column if not exists external_event_id text check (external_event_id is null or pg_catalog.char_length(external_event_id) <= 255),
  add column if not exists calendar_provider text check (calendar_provider is null or calendar_provider in ('google')),
  add column if not exists last_synced_at timestamptz;

grant select (external_event_id, calendar_provider, last_synced_at) on table public.project_meetings to authenticated;
grant update (external_event_id, calendar_provider, last_synced_at) on table public.project_meetings to authenticated;

-- ── 8. Performance Polish: Additive Foreign-Key Indexes ──────────────────────

create index if not exists idx_pfs_project on public.project_freelancer_selections (project_id);
create index if not exists idx_pmilestones_selection on public.project_milestones (selection_id) where selection_id is not null;
create index if not exists idx_psub_project on public.project_submissions (project_id, created_at desc);
create index if not exists idx_psub_milestone on public.project_submissions (milestone_id) where milestone_id is not null;
create index if not exists idx_pmeetings_project on public.project_meetings (project_id);
create index if not exists idx_pdisputes_selection on public.project_disputes (selection_id);
create index if not exists idx_pdisputes_status on public.project_disputes (status, created_at desc);
create index if not exists idx_certs_status_expiry on public.certificates (verification_status, expiry_date);
create index if not exists idx_pattach_project on public.project_attachments (project_id);
create index if not exists idx_ftasks_selection on public.freelancer_tasks (selection_id) where selection_id is not null;
