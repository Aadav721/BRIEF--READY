-- ============================================================================
-- BriefReady — Freelancer Team Formation, Group Project Collaboration
-- & Strict Private Internal Team Chat
-- ============================================================================
-- File: docs/migrations/20261229_freelancer_teams_system.sql
-- Target: Supabase PostgreSQL 17 (BriefReady: mtrryzpwamgavhxagxur)
-- Applied Migrations: freelancer_teams_schema_rls, freelancer_teams_rpcs
-- Prerequisites: Built strictly on the 7 actually-applied production
--   migrations through 20261228150735_direct_accept_and_reminders_rpc.
--   Does NOT depend on unapplied 20261224_round3_platform_upgrades.sql.
-- Safety: ADDITIVE ONLY. Zero table drops, zero deletions, zero RLS weakening.
--   All privileged cross-user workflows execute via least-privilege
--   SECURITY DEFINER RPCs under the caller's verified JWT (no service-role
--   key required on the backend host).
-- ============================================================================

-- ── 1. Expand notifications category check additively to support 'TEAM' ─────

alter table public.notifications
  drop constraint if exists notifications_category_check;

alter table public.notifications
  add constraint notifications_category_check
  check (
    category = any (array[
      'INVITATION'::text, 'RESPONSE'::text, 'MESSAGE'::text, 'MILESTONE'::text,
      'DELIVERABLE'::text, 'REVISION'::text, 'APPROVAL'::text, 'DEADLINE'::text,
      'MEETING'::text, 'CERTIFICATE'::text, 'REVIEW'::text, 'DISPUTE'::text,
      'SYSTEM'::text, 'TEAM'::text
    ])
  );

-- ── 2. Core Team Tables ──────────────────────────────────────────────────────

create table if not exists public.freelancer_teams (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  description text not null default '' check (char_length(description) <= 3000),
  public_intro text not null default '' check (char_length(public_intro) <= 1500),
  logo_url text check (logo_url is null or logo_url ~* '^https://'),
  primary_categories jsonb not null default '[]'::jsonb,
  specializations jsonb not null default '[]'::jsonb,
  skills jsonb not null default '[]'::jsonb,
  expertise_areas jsonb not null default '[]'::jsonb,
  preferred_project_categories jsonb not null default '[]'::jsonb,
  availability_status text not null default 'AVAILABLE'
    check (availability_status in ('AVAILABLE', 'LIMITED', 'UNAVAILABLE')),
  is_public boolean not null default true,
  status text not null default 'ACTIVE'
    check (status in ('ACTIVE', 'ARCHIVED', 'DELETED')),
  leader_user_id uuid not null references public.profiles(id) on delete restrict,
  created_by_user_id uuid not null references public.profiles(id) on delete restrict,
  active_member_count integer not null default 1 check (active_member_count >= 0),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_freelancer_teams_leader on public.freelancer_teams(leader_user_id);
create index if not exists idx_freelancer_teams_public_active
  on public.freelancer_teams(status, is_public, active_member_count);

create table if not exists public.team_memberships (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('LEADER', 'MEMBER')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'LEFT', 'REMOVED')),
  specialization_summary text not null default '' check (char_length(specialization_summary) <= 240),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  removed_by_user_id uuid references public.profiles(id) on delete set null,
  removal_reason text not null default '' check (char_length(removal_reason) <= 500),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_team_active_member
  on public.team_memberships(team_id, user_id)
  where status = 'ACTIVE';

create unique index if not exists uq_team_single_active_leader
  on public.team_memberships(team_id)
  where role = 'LEADER' and status = 'ACTIVE';

create index if not exists idx_team_memberships_user_status
  on public.team_memberships(user_id, status);
create index if not exists idx_team_memberships_team_status
  on public.team_memberships(team_id, status);

create table if not exists public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  invited_user_id uuid not null references public.profiles(id) on delete cascade,
  invited_by_user_id uuid not null references public.profiles(id) on delete restrict,
  message text not null default '' check (char_length(message) <= 600),
  status text not null default 'PENDING'
    check (status in ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED')),
  expires_at timestamptz not null default (now() + interval '14 days'),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_team_pending_invite
  on public.team_invitations(team_id, invited_user_id)
  where status = 'PENDING';

create index if not exists idx_team_invitations_invited_user
  on public.team_invitations(invited_user_id, status);
create index if not exists idx_team_invitations_team_status
  on public.team_invitations(team_id, status);

create table if not exists public.team_leadership_transfers (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  from_user_id uuid not null references public.profiles(id) on delete restrict,
  to_user_id uuid not null references public.profiles(id) on delete restrict,
  note text not null default '' check (char_length(note) <= 600),
  status text not null default 'PENDING'
    check (status in ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED')),
  responded_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_team_single_pending_transfer
  on public.team_leadership_transfers(team_id)
  where status = 'PENDING';

create index if not exists idx_team_transfers_to_user
  on public.team_leadership_transfers(to_user_id, status);

create table if not exists public.team_project_assignments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete restrict,
  team_id uuid not null references public.freelancer_teams(id) on delete restrict,
  client_user_id uuid not null references public.profiles(id) on delete restrict,
  team_leader_user_id uuid not null references public.profiles(id) on delete restrict,
  team_name_snapshot text not null check (char_length(btrim(team_name_snapshot)) between 2 and 120),
  shared_project_title text not null check (char_length(btrim(shared_project_title)) between 2 and 200),
  shared_project_summary text not null default '' check (char_length(shared_project_summary) <= 2000),
  shared_required_skills jsonb not null default '[]'::jsonb,
  shared_approved_brief jsonb,
  shared_deadline date,
  shared_organization_name text not null default '' check (char_length(shared_organization_name) <= 160),
  workflow_status text not null default 'OFFERED'
    check (workflow_status in (
      'OFFERED', 'ROSTER_PENDING', 'CONFIRMED', 'WORK_IN_PROGRESS',
      'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'COMPLETED',
      'DECLINED', 'CANCELLED'
    )),
  client_offer_note text not null default '' check (char_length(client_offer_note) <= 1000),
  leader_response_note text not null default '' check (char_length(leader_response_note) <= 1000),
  progress_percent smallint not null default 0 check (progress_percent between 0 and 100),
  confirmed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_team_project_active_offer
  on public.team_project_assignments(project_id, team_id)
  where workflow_status not in ('DECLINED', 'CANCELLED');

create index if not exists idx_team_assignments_team_status
  on public.team_project_assignments(team_id, workflow_status);
create index if not exists idx_team_assignments_client
  on public.team_project_assignments(client_user_id, created_at desc);
create index if not exists idx_team_assignments_project
  on public.team_project_assignments(project_id);

create table if not exists public.team_project_participants (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.team_project_assignments(id) on delete cascade,
  project_id uuid not null references public.client_projects(id) on delete cascade,
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_name_snapshot text not null default '',
  role_label text not null default 'Contributor' check (char_length(role_label) <= 120),
  skills_snapshot jsonb not null default '[]'::jsonb,
  consent_status text not null default 'PENDING'
    check (consent_status in ('PENDING', 'ACCEPTED', 'DECLINED', 'REMOVED')),
  response_note text not null default '' check (char_length(response_note) <= 500),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (assignment_id, user_id)
);

create index if not exists idx_team_participants_user_consent
  on public.team_project_participants(user_id, consent_status);
create index if not exists idx_team_participants_assignment
  on public.team_project_participants(assignment_id, consent_status);

create table if not exists public.team_project_tasks (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.team_project_assignments(id) on delete cascade,
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  assigned_to_user_id uuid references public.profiles(id) on delete set null,
  created_by_user_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  priority text not null default 'MEDIUM' check (priority in ('LOW', 'MEDIUM', 'HIGH')),
  status text not null default 'TODO'
    check (status in ('TODO', 'IN_PROGRESS', 'SUBMITTED_TO_LEADER', 'CHANGES_REQUESTED', 'APPROVED')),
  due_date date,
  submission_note text not null default '' check (char_length(submission_note) <= 2000),
  submission_url text check (submission_url is null or submission_url ~* '^https://'),
  leader_review_note text not null default '' check (char_length(leader_review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_team_tasks_assignment on public.team_project_tasks(assignment_id);
create index if not exists idx_team_tasks_assignee on public.team_project_tasks(assigned_to_user_id);
create index if not exists idx_team_tasks_team on public.team_project_tasks(team_id);

-- STRICTLY PRIVATE INTERNAL TEAM CHAT (ZERO CLIENT ACCESS)
create table if not exists public.team_internal_messages (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  assignment_id uuid references public.team_project_assignments(id) on delete set null,
  sender_user_id uuid not null references public.profiles(id) on delete restrict,
  sender_name text not null default 'Member' check (char_length(sender_name) <= 160),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  read_by jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_team_internal_msgs_team_time
  on public.team_internal_messages(team_id, created_at asc);
create index if not exists idx_team_internal_msgs_assignment
  on public.team_internal_messages(assignment_id, created_at asc);

-- STRICTLY PRIVATE INTERNAL TEAM ATTACHMENTS (ZERO CLIENT ACCESS)
create table if not exists public.team_internal_attachments (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  message_id uuid references public.team_internal_messages(id) on delete set null,
  assignment_id uuid references public.team_project_assignments(id) on delete set null,
  uploaded_by_user_id uuid not null references public.profiles(id) on delete restrict,
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  storage_path text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_team_internal_att_team on public.team_internal_attachments(team_id, created_at desc);

-- SEPARATE CLIENT <-> TEAM LEADER COMMUNICATION CHANNEL
create table if not exists public.team_client_messages (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.team_project_assignments(id) on delete cascade,
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  sender_user_id uuid not null references public.profiles(id) on delete restrict,
  sender_role text not null check (sender_role in ('client', 'team_leader')),
  sender_name text not null default '' check (char_length(sender_name) <= 160),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists idx_team_client_msgs_assignment
  on public.team_client_messages(assignment_id, created_at asc);

-- TEAM-APPROVED CLIENT-FACING DELIVERABLES (DISTINCT FROM INTERNAL TASKS)
create table if not exists public.team_deliverables (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.team_project_assignments(id) on delete cascade,
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  submitted_by_user_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 2 and 200),
  summary text not null default '' check (char_length(summary) <= 3000),
  delivery_url text check (delivery_url is null or delivery_url ~* '^https://'),
  status text not null default 'SUBMITTED'
    check (status in ('SUBMITTED', 'APPROVED', 'REVISION_REQUESTED')),
  client_feedback text not null default '' check (char_length(client_feedback) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_team_deliverables_assignment
  on public.team_deliverables(assignment_id, created_at desc);

create table if not exists public.team_audit_logs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.freelancer_teams(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  summary text not null check (char_length(summary) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_team_audit_logs_team on public.team_audit_logs(team_id, created_at desc);

-- ── 3. Private Internal Team Storage Bucket ──────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'team-internal-files',
  'team-internal-files',
  false,
  10485760,
  array[
    'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
    'text/plain', 'text/markdown', 'text/csv', 'application/zip'
  ]
)
on conflict (id) do nothing;

-- ── 4. Authorization Helper Functions (SECURITY DEFINER, search_path='') ─────

create or replace function public.is_active_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_memberships tm
    where tm.team_id = p_team_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'ACTIVE'
  );
$$;

create or replace function public.is_team_leader(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_memberships tm
    where tm.team_id = p_team_id
      and tm.user_id = (select auth.uid())
      and tm.role = 'LEADER'
      and tm.status = 'ACTIVE'
  );
$$;

create or replace function public.is_assignment_client(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_project_assignments a
    where a.id = p_assignment_id
      and a.client_user_id = (select auth.uid())
  );
$$;

create or replace function public.is_confirmed_assignment_participant(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_project_assignments a
    where a.id = p_assignment_id
      and (
        public.is_team_leader(a.team_id)
        or exists (
          select 1
          from public.team_project_participants tp
          where tp.assignment_id = a.id
            and tp.user_id = (select auth.uid())
            and tp.consent_status = 'ACCEPTED'
        )
      )
  );
$$;

create or replace function public.is_invited_assignment_participant(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_project_participants tp
    where tp.assignment_id = p_assignment_id
      and tp.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_active_team_member(uuid) from public, anon;
revoke all on function public.is_team_leader(uuid) from public, anon;
revoke all on function public.is_assignment_client(uuid) from public, anon;
revoke all on function public.is_confirmed_assignment_participant(uuid) from public, anon;
revoke all on function public.is_invited_assignment_participant(uuid) from public, anon;
grant execute on function public.is_active_team_member(uuid) to authenticated;
grant execute on function public.is_team_leader(uuid) to authenticated;
grant execute on function public.is_assignment_client(uuid) to authenticated;
grant execute on function public.is_confirmed_assignment_participant(uuid) to authenticated;
grant execute on function public.is_invited_assignment_participant(uuid) to authenticated;

-- ── 5. Enable Row Level Security & Policies on ALL New Tables ────────────────

alter table public.freelancer_teams enable row level security;
alter table public.team_memberships enable row level security;
alter table public.team_invitations enable row level security;
alter table public.team_leadership_transfers enable row level security;
alter table public.team_project_assignments enable row level security;
alter table public.team_project_participants enable row level security;
alter table public.team_project_tasks enable row level security;
alter table public.team_internal_messages enable row level security;
alter table public.team_internal_attachments enable row level security;
alter table public.team_client_messages enable row level security;
alter table public.team_deliverables enable row level security;
alter table public.team_audit_logs enable row level security;

-- freelancer_teams
drop policy if exists ft_select on public.freelancer_teams;
create policy ft_select on public.freelancer_teams
  for select to authenticated
  using (
    public.is_active_team_member(freelancer_teams.id)
    or (freelancer_teams.status = 'ACTIVE' and freelancer_teams.is_public = true and freelancer_teams.active_member_count >= 2)
    or exists (
      select 1 from public.team_invitations ti
      where ti.team_id = freelancer_teams.id and ti.invited_user_id = (select auth.uid()) and ti.status = 'PENDING'
    )
    or exists (
      select 1 from public.team_project_assignments a
      where a.team_id = freelancer_teams.id and a.client_user_id = (select auth.uid())
    )
  );

drop policy if exists ft_update_leader on public.freelancer_teams;
create policy ft_update_leader on public.freelancer_teams
  for update to authenticated
  using (public.is_team_leader(id))
  with check (public.is_team_leader(id));

-- team_memberships
drop policy if exists tm_select on public.team_memberships;
create policy tm_select on public.team_memberships
  for select to authenticated
  using (
    team_memberships.user_id = (select auth.uid())
    or public.is_active_team_member(team_memberships.team_id)
    or (
      team_memberships.status = 'ACTIVE'
      and exists (
        select 1 from public.freelancer_teams t
        where t.id = team_memberships.team_id and t.status = 'ACTIVE' and t.is_public = true and t.active_member_count >= 2
      )
    )
  );

-- team_invitations
drop policy if exists ti_select on public.team_invitations;
create policy ti_select on public.team_invitations
  for select to authenticated
  using (
    invited_user_id = (select auth.uid())
    or public.is_team_leader(team_id)
  );

drop policy if exists ti_cancel_leader on public.team_invitations;
create policy ti_cancel_leader on public.team_invitations
  for update to authenticated
  using (public.is_team_leader(team_id) and status = 'PENDING')
  with check (public.is_team_leader(team_id) and status = 'CANCELLED');

-- team_leadership_transfers
drop policy if exists tlt_select on public.team_leadership_transfers;
create policy tlt_select on public.team_leadership_transfers
  for select to authenticated
  using (
    to_user_id = (select auth.uid())
    or from_user_id = (select auth.uid())
    or public.is_team_leader(team_id)
  );

drop policy if exists tlt_cancel_sender on public.team_leadership_transfers;
create policy tlt_cancel_sender on public.team_leadership_transfers
  for update to authenticated
  using (from_user_id = (select auth.uid()) and status = 'PENDING')
  with check (from_user_id = (select auth.uid()) and status = 'CANCELLED');

-- team_project_assignments
  -- Protect immutable identity/ownership columns directly at DB level
  -- (status changes on projects go through FastAPI/RPCs)
drop policy if exists tpa_select on public.team_project_assignments;
create policy tpa_select on public.team_project_assignments
  for select to authenticated
  using (
    team_project_assignments.client_user_id = (select auth.uid())
    or public.is_team_leader(team_project_assignments.team_id)
    or public.is_invited_assignment_participant(team_project_assignments.id)
  );

drop policy if exists tpa_update_leader_or_client on public.team_project_assignments;
create policy tpa_update_leader_or_client on public.team_project_assignments
  for update to authenticated
  using (
    client_user_id = (select auth.uid())
    or public.is_team_leader(team_id)
  )
  with check (
    client_user_id = (select auth.uid())
    or public.is_team_leader(team_id)
  );

-- team_project_participants
drop policy if exists tpp_select on public.team_project_participants;
create policy tpp_select on public.team_project_participants
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_team_leader(team_id)
    or public.is_confirmed_assignment_participant(assignment_id)
    or (consent_status = 'ACCEPTED' and public.is_assignment_client(assignment_id))
  );

-- team_project_tasks (INTERNAL TO TEAM — ZERO CLIENT ACCESS)
drop policy if exists tpt_select on public.team_project_tasks;
create policy tpt_select on public.team_project_tasks
  for select to authenticated
  using (
    public.is_team_leader(team_id)
    or public.is_confirmed_assignment_participant(assignment_id)
  );

drop policy if exists tpt_insert_leader on public.team_project_tasks;
create policy tpt_insert_leader on public.team_project_tasks
  for insert to authenticated
  with check (
    public.is_team_leader(team_id)
    and created_by_user_id = (select auth.uid())
  );

drop policy if exists tpt_update_team on public.team_project_tasks;
create policy tpt_update_team on public.team_project_tasks
  for update to authenticated
  using (
    public.is_team_leader(team_id)
    or assigned_to_user_id = (select auth.uid())
  )
  with check (
    public.is_team_leader(team_id)
    or assigned_to_user_id = (select auth.uid())
  );

drop policy if exists tpt_delete_leader on public.team_project_tasks;
create policy tpt_delete_leader on public.team_project_tasks
  for delete to authenticated
  using (public.is_team_leader(team_id));

-- team_internal_messages (STRICTLY PRIVATE — CLIENTS NEVER ACCESS)
drop policy if exists tim_select on public.team_internal_messages;
create policy tim_select on public.team_internal_messages
  for select to authenticated
  using (public.is_active_team_member(team_id));

drop policy if exists tim_insert on public.team_internal_messages;
create policy tim_insert on public.team_internal_messages
  for insert to authenticated
  with check (
    public.is_active_team_member(team_id)
    and sender_user_id = (select auth.uid())
  );

-- team_internal_attachments (STRICTLY PRIVATE — CLIENTS NEVER ACCESS)
drop policy if exists tia_select on public.team_internal_attachments;
create policy tia_select on public.team_internal_attachments
  for select to authenticated
  using (public.is_active_team_member(team_id));

drop policy if exists tia_insert on public.team_internal_attachments;
create policy tia_insert on public.team_internal_attachments
  for insert to authenticated
  with check (
    public.is_active_team_member(team_id)
    and uploaded_by_user_id = (select auth.uid())
  );

-- team_client_messages (SEPARATE CLIENT <-> TEAM LEADER THREAD)
drop policy if exists tcm_select on public.team_client_messages;
create policy tcm_select on public.team_client_messages
  for select to authenticated
  using (
    public.is_assignment_client(assignment_id)
    or public.is_team_leader(team_id)
  );

drop policy if exists tcm_insert on public.team_client_messages;
create policy tcm_insert on public.team_client_messages
  for insert to authenticated
  with check (
    sender_user_id = (select auth.uid())
    and (
      (sender_role = 'client' and public.is_assignment_client(assignment_id))
      or (sender_role = 'team_leader' and public.is_team_leader(team_id))
    )
  );

-- team_deliverables (CLIENT-FACING APPROVED DELIVERABLES)
drop policy if exists td_select on public.team_deliverables;
create policy td_select on public.team_deliverables
  for select to authenticated
  using (
    public.is_assignment_client(assignment_id)
    or public.is_team_leader(team_id)
    or public.is_confirmed_assignment_participant(assignment_id)
  );

drop policy if exists td_insert_leader on public.team_deliverables;
create policy td_insert_leader on public.team_deliverables
  for insert to authenticated
  with check (
    public.is_team_leader(team_id)
    and submitted_by_user_id = (select auth.uid())
  );

drop policy if exists td_update_client on public.team_deliverables;
create policy td_update_client on public.team_deliverables
  for update to authenticated
  using (public.is_assignment_client(assignment_id))
  with check (public.is_assignment_client(assignment_id));

-- team_audit_logs (STRICTLY INTERNAL TO ACTIVE TEAM MEMBERS)
drop policy if exists tal_select on public.team_audit_logs;
create policy tal_select on public.team_audit_logs
  for select to authenticated
  using (public.is_active_team_member(team_id));

-- Storage RLS for private bucket team-internal-files (ZERO CLIENT ACCESS)
drop policy if exists storage_tif_select on storage.objects;
create policy storage_tif_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'team-internal-files'
    and public.is_active_team_member(
      case
        when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ((storage.foldername(name))[1])::uuid
        else null::uuid
      end
    )
  );

drop policy if exists storage_tif_insert on storage.objects;
create policy storage_tif_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'team-internal-files'
    and public.is_active_team_member(
      case
        when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ((storage.foldername(name))[1])::uuid
        else null::uuid
      end
    )
  );

drop policy if exists storage_tif_delete on storage.objects;
create policy storage_tif_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'team-internal-files'
    and public.is_team_leader(
      case
        when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ((storage.foldername(name))[1])::uuid
        else null::uuid
      end
    )
  );

-- ── 6. Realtime Publication (team_internal_messages guarded by RLS!) ─────────

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'team_internal_messages'
  ) then
    alter publication supabase_realtime add table public.team_internal_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'team_client_messages'
  ) then
    alter publication supabase_realtime add table public.team_client_messages;
  end if;
end $$;

-- ── 7. Atomic Least-Privilege SECURITY DEFINER RPCs ──────────────────────────

-- Helper to notify safely (NOT granted to authenticated/anon/public!)
create or replace function public._notify_team_user(
  p_user_id uuid,
  p_title text,
  p_body text,
  p_link_path text,
  p_project_id uuid default null,
  p_dedupe_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    return;
  end if;
  insert into public.notifications (
    user_id, category, title, body, related_project_id, link_path, dedupe_key
  ) values (
    p_user_id,
    'TEAM',
    pg_catalog.left(coalesce(nullif(pg_catalog.btrim(p_title), ''), 'Team Update'), 160),
    pg_catalog.left(coalesce(p_body, ''), 1000),
    p_project_id,
    pg_catalog.left(coalesce(nullif(pg_catalog.btrim(p_link_path), ''), '/freelancer/teams'), 200),
    p_dedupe_key
  )
  on conflict do nothing;
end;
$$;
revoke all on function public._notify_team_user(uuid, text, text, text, uuid, text) from public, anon, authenticated;

-- 7.1 Create Team
create or replace function public.create_freelancer_team(
  p_name text,
  p_description text default '',
  p_public_intro text default '',
  p_logo_url text default null,
  p_primary_categories jsonb default '[]'::jsonb,
  p_specializations jsonb default '[]'::jsonb,
  p_skills jsonb default '[]'::jsonb,
  p_expertise_areas jsonb default '[]'::jsonb,
  p_preferred_project_categories jsonb default '[]'::jsonb,
  p_is_public boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_role text;
  v_clean_name text;
  v_slug text;
  v_spec text := '';
  v_team public.freelancer_teams%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select account_role into v_role from public.profiles where id = v_uid;
  if v_role is distinct from 'freelancer' then
    raise exception 'Only freelancers can create teams.' using errcode = '42501';
  end if;

  v_clean_name := pg_catalog.btrim(coalesce(p_name, ''));
  if pg_catalog.char_length(v_clean_name) < 2 or pg_catalog.char_length(v_clean_name) > 120 then
    raise exception 'Team name must be between 2 and 120 characters.' using errcode = '22023';
  end if;

  if p_logo_url is not null and pg_catalog.btrim(p_logo_url) <> '' and p_logo_url !~* '^https://' then
    raise exception 'Team logo URL must use HTTPS.' using errcode = '22023';
  end if;

  select coalesce(specialization, '') into v_spec
  from public.freelancer_profiles where user_id = v_uid;

  v_slug := pg_catalog.lower(pg_catalog.regexp_replace(v_clean_name, '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug := pg_catalog.btrim(v_slug, '-');
  if v_slug = '' then v_slug := 'team'; end if;
  v_slug := pg_catalog.left(v_slug, 48) || '-' || pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8);

  insert into public.freelancer_teams (
    slug, name, description, public_intro, logo_url,
    primary_categories, specializations, skills, expertise_areas, preferred_project_categories,
    is_public, status, leader_user_id, created_by_user_id, active_member_count
  ) values (
    v_slug,
    v_clean_name,
    pg_catalog.left(coalesce(p_description, ''), 3000),
    pg_catalog.left(coalesce(p_public_intro, ''), 1500),
    nullif(pg_catalog.btrim(coalesce(p_logo_url, '')), ''),
    coalesce(p_primary_categories, '[]'::jsonb),
    coalesce(p_specializations, '[]'::jsonb),
    coalesce(p_skills, '[]'::jsonb),
    coalesce(p_expertise_areas, '[]'::jsonb),
    coalesce(p_preferred_project_categories, '[]'::jsonb),
    coalesce(p_is_public, true),
    'ACTIVE',
    v_uid,
    v_uid,
    1
  )
  returning * into v_team;

  insert into public.team_memberships (team_id, user_id, role, status, specialization_summary)
  values (v_team.id, v_uid, 'LEADER', 'ACTIVE', pg_catalog.left(coalesce(v_spec, ''), 240));

  insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
  values (v_team.id, v_uid, 'TEAM_CREATED', 'Created freelancer collective "' || v_team.name || '".');

  return pg_catalog.to_jsonb(v_team);
end;
$$;

-- 7.2 Search Invitable Freelancers (Leader Only, ZERO emails/private fields)
create or replace function public.search_invitable_freelancers(
  p_team_id uuid,
  p_search text default '',
  p_skill text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_q text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_search, '')));
  v_sk text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_skill, '')));
  v_result jsonb;
begin
  v_uid := (select auth.uid());
  if v_uid is null or not public.is_team_leader(p_team_id) then
    raise exception 'Only the current team leader can search freelancers to invite.' using errcode = '42501';
  end if;

  select coalesce(pg_catalog.jsonb_agg(row_obj), '[]'::jsonb)
    into v_result
  from (
    select pg_catalog.jsonb_build_object(
      'user_id', fp.user_id,
      'display_name', fp.display_name,
      'headline', fp.headline,
      'specialization', fp.specialization,
      'skills', fp.skills,
      'years_experience', fp.years_experience,
      'availability_status', fp.availability_status,
      'already_invited', exists (
        select 1 from public.team_invitations ti
        where ti.team_id = p_team_id and ti.invited_user_id = fp.user_id and ti.status = 'PENDING'
      )
    ) as row_obj
    from public.freelancer_profiles fp
    join public.profiles p on p.id = fp.user_id and p.account_role = 'freelancer'
    where fp.user_id <> v_uid
      and not exists (
        select 1 from public.team_memberships tm
        where tm.team_id = p_team_id and tm.user_id = fp.user_id and tm.status = 'ACTIVE'
      )
      and (
        v_q = ''
        or pg_catalog.lower(fp.display_name) like '%' || v_q || '%'
        or pg_catalog.lower(fp.headline) like '%' || v_q || '%'
        or pg_catalog.lower(fp.specialization) like '%' || v_q || '%'
        or pg_catalog.lower(fp.skills::text) like '%' || v_q || '%'
      )
      and (
        v_sk = ''
        or pg_catalog.lower(fp.skills::text) like '%' || v_sk || '%'
      )
    order by fp.display_name asc
    limit 40
  ) sub;

  return v_result;
end;
$$;

-- 7.3 Invite Freelancer to Team
create or replace function public.invite_freelancer_to_team(
  p_team_id uuid,
  p_invited_user_id uuid,
  p_message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_team public.freelancer_teams%rowtype;
  v_target_role text;
  v_inv public.team_invitations%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null or not public.is_team_leader(p_team_id) then
    raise exception 'Only the current team leader can invite freelancers.' using errcode = '42501';
  end if;

  select * into v_team from public.freelancer_teams where id = p_team_id for update;
  if not found or v_team.status <> 'ACTIVE' then
    raise exception 'Active team not found.' using errcode = 'P0002';
  end if;

  if p_invited_user_id = v_uid then
    raise exception 'You are already the leader of this team.' using errcode = '22023';
  end if;

  select account_role into v_target_role from public.profiles where id = p_invited_user_id;
  if v_target_role is distinct from 'freelancer' then
    raise exception 'Only registered freelancers can be invited to a team.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.team_memberships
    where team_id = p_team_id and user_id = p_invited_user_id and status = 'ACTIVE'
  ) then
    raise exception 'This freelancer is already an active member of the team.' using errcode = '23505';
  end if;

  if exists (
    select 1 from public.team_invitations
    where team_id = p_team_id and invited_user_id = p_invited_user_id
      and status = 'PENDING' and expires_at > pg_catalog.now()
  ) then
    raise exception 'A pending invitation already exists for this freelancer.' using errcode = '23505';
  end if;

  -- Mark any stale expired pending invites first
  update public.team_invitations
    set status = 'EXPIRED', updated_at = pg_catalog.now()
  where team_id = p_team_id and invited_user_id = p_invited_user_id
    and status = 'PENDING' and expires_at <= pg_catalog.now();

  insert into public.team_invitations (
    team_id, invited_user_id, invited_by_user_id, message, status, expires_at
  ) values (
    p_team_id, p_invited_user_id, v_uid,
    pg_catalog.left(pg_catalog.btrim(coalesce(p_message, '')), 600),
    'PENDING',
    pg_catalog.now() + interval '14 days'
  )
  returning * into v_inv;

  perform public._notify_team_user(
    p_invited_user_id,
    'Team invitation: ' || v_team.name,
    'You have been invited to join the freelancer collective "' || v_team.name || '". Review and accept or decline in My Teams.',
    '/freelancer/teams',
    null,
    'team-inv:' || v_inv.id::text
  );

  insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
  values (p_team_id, v_uid, 'INVITATION_SENT', 'Sent a team invitation.');

  return pg_catalog.to_jsonb(v_inv);
end;
$$;

-- 7.4 Respond to Team Invitation (Invited Freelancer Only)
create or replace function public.respond_team_invitation(
  p_invitation_id uuid,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_dec text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_decision, '')));
  v_inv public.team_invitations%rowtype;
  v_team public.freelancer_teams%rowtype;
  v_name text := 'A freelancer';
  v_spec text := '';
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if v_dec not in ('ACCEPTED', 'DECLINED') then
    raise exception 'Decision must be ACCEPTED or DECLINED.' using errcode = '22023';
  end if;

  select * into v_inv from public.team_invitations where id = p_invitation_id for update;
  if not found then
    raise exception 'Invitation not found.' using errcode = 'P0002';
  end if;
  if v_inv.invited_user_id <> v_uid then
    raise exception 'You can only respond to your own team invitations.' using errcode = '42501';
  end if;
  if v_inv.status <> 'PENDING' then
    raise exception 'This invitation has already been processed.' using errcode = '40001';
  end if;
  if v_inv.expires_at <= pg_catalog.now() then
    update public.team_invitations set status = 'EXPIRED', updated_at = pg_catalog.now() where id = p_invitation_id;
    raise exception 'This invitation has expired.' using errcode = '22023';
  end if;

  select * into v_team from public.freelancer_teams where id = v_inv.team_id for update;
  if not found or v_team.status <> 'ACTIVE' then
    raise exception 'Team is no longer active.' using errcode = 'P0002';
  end if;

  select coalesce(nullif(pg_catalog.btrim(display_name), ''), 'A freelancer'),
         coalesce(specialization, '')
    into v_name, v_spec
  from public.freelancer_profiles where user_id = v_uid;

  update public.team_invitations
    set status = v_dec, responded_at = pg_catalog.now(), updated_at = pg_catalog.now()
  where id = p_invitation_id
  returning * into v_inv;

  if v_dec = 'ACCEPTED' then
    insert into public.team_memberships (team_id, user_id, role, status, specialization_summary)
    values (v_team.id, v_uid, 'MEMBER', 'ACTIVE', pg_catalog.left(coalesce(v_spec, ''), 240));

    update public.freelancer_teams
      set active_member_count = (
        select count(*)::integer from public.team_memberships
        where team_id = v_team.id and status = 'ACTIVE'
      ),
      updated_at = pg_catalog.now()
    where id = v_team.id;

    perform public._notify_team_user(
      v_team.leader_user_id,
      v_name || ' joined ' || v_team.name,
      v_name || ' accepted your invitation and is now an active member.',
      '/freelancer/teams',
      null,
      'team-join:' || v_inv.id::text
    );

    insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
    values (v_team.id, v_uid, 'MEMBER_JOINED', v_name || ' accepted the invitation and joined the team.');
  else
    perform public._notify_team_user(
      v_team.leader_user_id,
      'Invitation declined: ' || v_team.name,
      v_name || ' declined your team invitation.',
      '/freelancer/teams',
      null,
      'team-decl:' || v_inv.id::text
    );
    insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
    values (v_team.id, v_uid, 'INVITATION_DECLINED', v_name || ' declined the invitation.');
  end if;

  return pg_catalog.to_jsonb(v_inv);
end;
$$;

-- 7.5 Leave Team or Remove Member (Active-Project & Leader Safeguards)
create or replace function public.leave_or_remove_team_member(
  p_team_id uuid,
  p_target_user_id uuid,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_team public.freelancer_teams%rowtype;
  v_target public.team_memberships%rowtype;
  v_is_self boolean;
  v_target_name text := 'Member';
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  v_is_self := (v_uid = p_target_user_id);

  select * into v_team from public.freelancer_teams where id = p_team_id for update;
  if not found or v_team.status <> 'ACTIVE' then
    raise exception 'Active team not found.' using errcode = 'P0002';
  end if;

  if not v_is_self and v_team.leader_user_id <> v_uid then
    raise exception 'Only the team leader can remove other members.' using errcode = '42501';
  end if;

  select * into v_target
  from public.team_memberships
  where team_id = p_team_id and user_id = p_target_user_id and status = 'ACTIVE'
  for update;

  if not found then
    raise exception 'Active team membership not found.' using errcode = 'P0002';
  end if;

  if v_target.role = 'LEADER' then
    raise exception 'The team leader must transfer leadership or archive the team before leaving.' using errcode = '40001';
  end if;

  if exists (
    select 1
    from public.team_project_participants tp
    join public.team_project_assignments a on a.id = tp.assignment_id
    where tp.team_id = p_team_id
      and tp.user_id = p_target_user_id
      and tp.consent_status = 'ACCEPTED'
      and a.workflow_status in ('CONFIRMED', 'WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED')
  ) then
    raise exception 'Cannot remove or leave while assigned as a confirmed participant on an active team project.' using errcode = '40001';
  end if;

  select coalesce(nullif(pg_catalog.btrim(display_name), ''), 'Member')
    into v_target_name
  from public.freelancer_profiles where user_id = p_target_user_id;

  update public.team_memberships
    set status = case when v_is_self then 'LEFT' else 'REMOVED' end,
        left_at = pg_catalog.now(),
        removed_by_user_id = case when v_is_self then null else v_uid end,
        removal_reason = pg_catalog.left(pg_catalog.btrim(coalesce(p_reason, '')), 500),
        updated_at = pg_catalog.now()
  where id = v_target.id;

  update public.freelancer_teams
    set active_member_count = (
      select count(*)::integer from public.team_memberships
      where team_id = p_team_id and status = 'ACTIVE'
    ),
    updated_at = pg_catalog.now()
  where id = p_team_id;

  if v_is_self then
    perform public._notify_team_user(
      v_team.leader_user_id,
      v_target_name || ' left ' || v_team.name,
      v_target_name || ' left the team.',
      '/freelancer/teams',
      null,
      null
    );
    insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
    values (p_team_id, v_uid, 'MEMBER_LEFT', v_target_name || ' left the team.');
  else
    perform public._notify_team_user(
      p_target_user_id,
      'Removed from ' || v_team.name,
      'You were removed from the team "' || v_team.name || '".',
      '/freelancer/teams',
      null,
      null
    );
    insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
    values (p_team_id, v_uid, 'MEMBER_REMOVED', v_target_name || ' was removed by the team leader.');
  end if;

  return pg_catalog.jsonb_build_object('removed', true, 'status', case when v_is_self then 'LEFT' else 'REMOVED' end);
end;
$$;

-- 7.6 Request Team Leadership Transfer (Atomic, Single Pending)
create or replace function public.request_team_leadership_transfer(
  p_team_id uuid,
  p_to_user_id uuid,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_team public.freelancer_teams%rowtype;
  v_tr public.team_leadership_transfers%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null or not public.is_team_leader(p_team_id) then
    raise exception 'Only the current team leader can request a leadership transfer.' using errcode = '42501';
  end if;

  select * into v_team from public.freelancer_teams where id = p_team_id for update;
  if not found or v_team.status <> 'ACTIVE' then
    raise exception 'Active team not found.' using errcode = 'P0002';
  end if;

  if p_to_user_id = v_uid then
    raise exception 'You are already the team leader.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.team_memberships
    where team_id = p_team_id and user_id = p_to_user_id and status = 'ACTIVE' and role = 'MEMBER'
  ) then
    raise exception 'Target must be an existing active team member.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.team_leadership_transfers
    where team_id = p_team_id and status = 'PENDING'
  ) then
    raise exception 'A leadership transfer request is already pending for this team.' using errcode = '40001';
  end if;

  insert into public.team_leadership_transfers (team_id, from_user_id, to_user_id, note, status)
  values (p_team_id, v_uid, p_to_user_id, pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 600), 'PENDING')
  returning * into v_tr;

  perform public._notify_team_user(
    p_to_user_id,
    'Leadership transfer request: ' || v_team.name,
    'The current leader asked you to become Team Leader of "' || v_team.name || '". Accept or decline in My Teams.',
    '/freelancer/teams',
    null,
    'team-tr:' || v_tr.id::text
  );

  insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
  values (p_team_id, v_uid, 'LEADERSHIP_TRANSFER_REQUESTED', 'Requested a team leadership transfer.');

  return pg_catalog.to_jsonb(v_tr);
end;
$$;

-- 7.7 Respond to Leadership Transfer (Atomic Swap)
create or replace function public.respond_team_leadership_transfer(
  p_transfer_id uuid,
  p_decision text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_dec text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_decision, '')));
  v_tr public.team_leadership_transfers%rowtype;
  v_team public.freelancer_teams%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if v_dec not in ('ACCEPTED', 'DECLINED') then
    raise exception 'Decision must be ACCEPTED or DECLINED.' using errcode = '22023';
  end if;

  select * into v_tr from public.team_leadership_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'Transfer request not found.' using errcode = 'P0002';
  end if;
  if v_tr.to_user_id <> v_uid then
    raise exception 'Only the selected member can accept or decline this leadership transfer.' using errcode = '42501';
  end if;
  if v_tr.status <> 'PENDING' then
    raise exception 'This transfer request has already been processed.' using errcode = '40001';
  end if;

  select * into v_team from public.freelancer_teams where id = v_tr.team_id for update;
  if not found or v_team.status <> 'ACTIVE' then
    raise exception 'Active team not found.' using errcode = 'P0002';
  end if;

  if v_dec = 'ACCEPTED' then
    -- Verify both roles remain valid before atomic swap
    if not exists (
      select 1 from public.team_memberships
      where team_id = v_team.id and user_id = v_uid and status = 'ACTIVE'
    ) then
      raise exception 'You are no longer an active member of this team.' using errcode = '40001';
    end if;

    -- Order matters for uq_team_single_active_leader: demote old leader first!
    update public.team_memberships
      set role = 'MEMBER', updated_at = pg_catalog.now()
    where team_id = v_team.id and role = 'LEADER' and status = 'ACTIVE';

    update public.team_memberships
      set role = 'LEADER', updated_at = pg_catalog.now()
    where team_id = v_team.id and user_id = v_uid and status = 'ACTIVE';

    update public.freelancer_teams
      set leader_user_id = v_uid, updated_at = pg_catalog.now()
    where id = v_team.id;

    update public.team_project_assignments
      set team_leader_user_id = v_uid, updated_at = pg_catalog.now()
    where team_id = v_team.id
      and workflow_status not in ('COMPLETED', 'DECLINED', 'CANCELLED');

    update public.team_leadership_transfers
      set status = 'ACCEPTED', responded_at = pg_catalog.now()
    where id = p_transfer_id
    returning * into v_tr;

    perform public._notify_team_user(
      v_tr.from_user_id,
      'Leadership transferred: ' || v_team.name,
      'Your leadership transfer for "' || v_team.name || '" was accepted.',
      '/freelancer/teams',
      null,
      'team-tr-ok:' || v_tr.id::text
    );

    insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
    values (v_team.id, v_uid, 'LEADERSHIP_TRANSFERRED', 'Leadership transfer was accepted and completed atomically.');
  else
    update public.team_leadership_transfers
      set status = 'DECLINED', responded_at = pg_catalog.now()
    where id = p_transfer_id
    returning * into v_tr;

    perform public._notify_team_user(
      v_tr.from_user_id,
      'Leadership transfer declined: ' || v_team.name,
      'The selected member declined leadership transfer. You remain Team Leader.',
      '/freelancer/teams',
      null,
      'team-tr-no:' || v_tr.id::text
    );

    insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
    values (v_team.id, v_uid, 'LEADERSHIP_TRANSFER_DECLINED', 'Leadership transfer request was declined.');
  end if;

  return pg_catalog.to_jsonb(v_tr);
end;
$$;

-- 7.8 Archive or Soft-Delete Team (Blocks Active Projects)
create or replace function public.archive_or_delete_team(
  p_team_id uuid,
  p_action text default 'ARCHIVE'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_act text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_action, 'ARCHIVE')));
  v_team public.freelancer_teams%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null or not public.is_team_leader(p_team_id) then
    raise exception 'Only the current team leader can archive or delete the team.' using errcode = '42501';
  end if;
  if v_act not in ('ARCHIVE', 'DELETE') then
    raise exception 'Action must be ARCHIVE or DELETE.' using errcode = '22023';
  end if;

  select * into v_team from public.freelancer_teams where id = p_team_id for update;
  if not found or v_team.status <> 'ACTIVE' then
    raise exception 'Active team not found.' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.team_project_assignments
    where team_id = p_team_id
      and workflow_status in (
        'OFFERED', 'ROSTER_PENDING', 'CONFIRMED',
        'WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED'
      )
  ) then
    raise exception 'This team has active client projects. Complete them, arrange reassignment, or transfer leadership before archiving or deleting.' using errcode = '40001';
  end if;

  update public.freelancer_teams
    set status = case when v_act = 'DELETE' then 'DELETED' else 'ARCHIVED' end,
        is_public = false,
        archived_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
  where id = p_team_id
  returning * into v_team;

  update public.team_invitations
    set status = 'CANCELLED', updated_at = pg_catalog.now()
  where team_id = p_team_id and status = 'PENDING';

  insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
  values (p_team_id, v_uid, case when v_act = 'DELETE' then 'TEAM_DELETED' else 'TEAM_ARCHIVED' end,
          'Team moved to ' || v_team.status || ' (historical records preserved).');

  return pg_catalog.to_jsonb(v_team);
end;
$$;

-- 7.9 Client Public Teams Directory (Only ACTIVE, public, >= 2 members; zero emails)
create or replace function public.get_public_teams_directory(
  p_search text default '',
  p_skill text default '',
  p_category text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_search, '')));
  v_sk text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_skill, '')));
  v_cat text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_category, '')));
  v_result jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select coalesce(pg_catalog.jsonb_agg(team_obj), '[]'::jsonb)
    into v_result
  from (
    select pg_catalog.jsonb_build_object(
      'id', t.id,
      'slug', t.slug,
      'name', t.name,
      'description', t.description,
      'public_intro', t.public_intro,
      'logo_url', t.logo_url,
      'primary_categories', t.primary_categories,
      'specializations', t.specializations,
      'skills', t.skills,
      'expertise_areas', t.expertise_areas,
      'preferred_project_categories', t.preferred_project_categories,
      'availability_status', t.availability_status,
      'active_member_count', t.active_member_count,
      'leader_user_id', t.leader_user_id,
      'created_at', t.created_at,
      'members', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'user_id', tm.user_id,
          'role', tm.role,
          'display_name', coalesce(fp.display_name, pr.display_name, 'Member'),
          'headline', coalesce(fp.headline, ''),
          'specialization', coalesce(nullif(tm.specialization_summary, ''), fp.specialization, ''),
          'skills', coalesce(fp.skills, '[]'::jsonb),
          'years_experience', coalesce(fp.years_experience, 0),
          'availability_status', coalesce(fp.availability_status, 'AVAILABLE'),
          'portfolio_count', case when jsonb_typeof(coalesce(fp.portfolio_items, '[]'::jsonb)) = 'array' then jsonb_array_length(fp.portfolio_items) else 0 end,
          'verified_certificates', (
            select count(*)::integer from public.certificate_public_badges cb
            where cb.freelancer_user_id = tm.user_id and cb.verification_status = 'VERIFIED'
          )
        ) order by case when tm.role = 'LEADER' then 0 else 1 end, tm.joined_at asc)
        from public.team_memberships tm
        left join public.freelancer_profiles fp on fp.user_id = tm.user_id
        left join public.profiles pr on pr.id = tm.user_id
        where tm.team_id = t.id and tm.status = 'ACTIVE'
      ), '[]'::jsonb)
    ) as team_obj
    from public.freelancer_teams t
    where t.status = 'ACTIVE'
      and t.is_public = true
      and t.active_member_count >= 2
      and (
        v_q = ''
        or pg_catalog.lower(t.name) like '%' || v_q || '%'
        or pg_catalog.lower(t.description) like '%' || v_q || '%'
        or pg_catalog.lower(t.skills::text) like '%' || v_q || '%'
        or pg_catalog.lower(t.specializations::text) like '%' || v_q || '%'
      )
      and (
        v_sk = ''
        or pg_catalog.lower(t.skills::text) like '%' || v_sk || '%'
      )
      and (
        v_cat = ''
        or pg_catalog.lower(t.primary_categories::text) like '%' || v_cat || '%'
        or pg_catalog.lower(t.preferred_project_categories::text) like '%' || v_cat || '%'
      )
    order by t.active_member_count desc, t.created_at desc
    limit 50
  ) sub;

  return v_result;
end;
$$;

-- 7.10 Client Offers Project to Team
create or replace function public.offer_project_to_team(
  p_project_id uuid,
  p_team_id uuid,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_proj public.client_projects%rowtype;
  v_team public.freelancer_teams%rowtype;
  v_org text := '';
  v_assign public.team_project_assignments%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_proj from public.client_projects where id = p_project_id for update;
  if not found or v_proj.client_user_id <> v_uid then
    raise exception 'Client project not found or unauthorized.' using errcode = '40400';
  end if;

  select * into v_team from public.freelancer_teams where id = p_team_id for update;
  if not found or v_team.status <> 'ACTIVE' or not v_team.is_public or v_team.active_member_count < 2 then
    raise exception 'Team must be active, public, and have at least 2 accepted members.' using errcode = '40001';
  end if;

  if exists (
    select 1 from public.team_project_assignments
    where project_id = p_project_id and team_id = p_team_id
      and workflow_status not in ('DECLINED', 'CANCELLED')
  ) then
    raise exception 'This team already has an active offer or assignment on this project.' using errcode = '23505';
  end if;

  select coalesce(organization_name, '') into v_org
  from public.client_profiles where user_id = v_uid;

  insert into public.team_project_assignments (
    project_id, team_id, client_user_id, team_leader_user_id,
    team_name_snapshot, shared_project_title, shared_project_summary,
    shared_required_skills, shared_approved_brief, shared_deadline,
    shared_organization_name, workflow_status, client_offer_note
  ) values (
    v_proj.id, v_team.id, v_uid, v_team.leader_user_id,
    v_team.name, v_proj.title, pg_catalog.left(v_proj.description, 2000),
    v_proj.required_skills, v_proj.approved_brief_snapshot, v_proj.deadline,
    pg_catalog.left(coalesce(v_org, ''), 160), 'OFFERED',
    pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 1000)
  )
  returning * into v_assign;

  perform public._notify_team_user(
    v_team.leader_user_id,
    'New team project offer: ' || v_proj.title,
    'A client invited "' || v_team.name || '" to work on "' || v_proj.title || '". Review and propose participating members.',
    '/freelancer/teams',
    v_proj.id,
    'team-offer:' || v_assign.id::text
  );

  insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
  values (v_team.id, v_uid, 'PROJECT_OFFERED', 'Received a project offer for "' || v_proj.title || '".');

  return pg_catalog.to_jsonb(v_assign);
end;
$$;

-- 7.11 Team Leader Proposes Participating Roster (or Declines Offer)
create or replace function public.propose_team_project_roster(
  p_assignment_id uuid,
  p_decision text,
  p_member_ids uuid[] default array[]::uuid[],
  p_role_labels jsonb default '{}'::jsonb,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_dec text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_decision, '')));
  v_assign public.team_project_assignments%rowtype;
  v_mid uuid;
  v_mname text;
  v_mskills jsonb;
  v_rlabel text;
begin
  v_uid := (select auth.uid());
  select * into v_assign from public.team_project_assignments where id = p_assignment_id for update;
  if not found or not public.is_team_leader(v_assign.team_id) then
    raise exception 'Only the team leader can respond to this project offer.' using errcode = '42501';
  end if;
  if v_assign.workflow_status not in ('OFFERED', 'ROSTER_PENDING') then
    raise exception 'Roster can only be updated while the offer is open or pending consent.' using errcode = '40001';
  end if;

  if v_dec = 'DECLINE' then
    update public.team_project_assignments
      set workflow_status = 'DECLINED',
          leader_response_note = pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 1000),
          updated_at = pg_catalog.now()
    where id = p_assignment_id
    returning * into v_assign;

    perform public._notify_team_user(
      v_assign.client_user_id,
      'Team declined offer: ' || v_assign.shared_project_title,
      v_assign.team_name_snapshot || ' declined the project offer.',
      '/client/projects',
      v_assign.project_id,
      null
    );
    return pg_catalog.to_jsonb(v_assign);
  end if;

  -- Leader is implicitly accepted coordinator on the project
  select coalesce(nullif(pg_catalog.btrim(display_name), ''), 'Team Leader'),
         coalesce(skills, '[]'::jsonb)
    into v_mname, v_mskills
  from public.freelancer_profiles where user_id = v_uid;

  insert into public.team_project_participants (
    assignment_id, project_id, team_id, user_id,
    member_name_snapshot, role_label, skills_snapshot, consent_status, responded_at
  ) values (
    v_assign.id, v_assign.project_id, v_assign.team_id, v_uid,
    coalesce(v_mname, 'Team Leader'),
    pg_catalog.left(coalesce(p_role_labels ->> v_uid::text, 'Team Leader'), 120),
    coalesce(v_mskills, '[]'::jsonb),
    'ACCEPTED',
    pg_catalog.now()
  )
  on conflict (assignment_id, user_id) do update
    set consent_status = 'ACCEPTED', role_label = excluded.role_label, responded_at = pg_catalog.now();

  -- Send explicit consent requests to each selected active team member
  foreach v_mid in array coalesce(p_member_ids, array[]::uuid[]) loop
    if v_mid = v_uid then
      continue;
    end if;
    if not exists (
      select 1 from public.team_memberships
      where team_id = v_assign.team_id and user_id = v_mid and status = 'ACTIVE'
    ) then
      continue;
    end if;

    select coalesce(nullif(pg_catalog.btrim(display_name), ''), 'Member'),
           coalesce(skills, '[]'::jsonb)
      into v_mname, v_mskills
    from public.freelancer_profiles where user_id = v_mid;

    v_rlabel := pg_catalog.left(coalesce(nullif(pg_catalog.btrim(p_role_labels ->> v_mid::text), ''), 'Contributor'), 120);

    insert into public.team_project_participants (
      assignment_id, project_id, team_id, user_id,
      member_name_snapshot, role_label, skills_snapshot, consent_status
    ) values (
      v_assign.id, v_assign.project_id, v_assign.team_id, v_mid,
      coalesce(v_mname, 'Member'), v_rlabel, coalesce(v_mskills, '[]'::jsonb), 'PENDING'
    )
    on conflict (assignment_id, user_id) do update
      set role_label = excluded.role_label,
          consent_status = case when team_project_participants.consent_status = 'ACCEPTED' then 'ACCEPTED' else 'PENDING' end,
          responded_at = case when team_project_participants.consent_status = 'ACCEPTED' then team_project_participants.responded_at else null end;

    perform public._notify_team_user(
      v_mid,
      'Project participation request: ' || v_assign.shared_project_title,
      'Your team leader requested your participation on "' || v_assign.shared_project_title || '" as ' || v_rlabel || '. Please accept or decline.',
      '/freelancer/teams',
      v_assign.project_id,
      'team-part:' || v_assign.id::text || ':' || v_mid::text
    );
  end loop;

  update public.team_project_assignments
    set workflow_status = 'ROSTER_PENDING',
        leader_response_note = pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 1000),
        updated_at = pg_catalog.now()
  where id = p_assignment_id
  returning * into v_assign;

  insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
  values (v_assign.team_id, v_uid, 'ROSTER_PROPOSED', 'Proposed participating members for "' || v_assign.shared_project_title || '".');

  return pg_catalog.to_jsonb(v_assign);
end;
$$;

-- 7.12 Member Accepts or Declines Project Participation
create or replace function public.respond_team_project_participation(
  p_assignment_id uuid,
  p_decision text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_dec text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_decision, '')));
  v_tp public.team_project_participants%rowtype;
  v_assign public.team_project_assignments%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if v_dec not in ('ACCEPTED', 'DECLINED') then
    raise exception 'Decision must be ACCEPTED or DECLINED.' using errcode = '22023';
  end if;

  select * into v_tp from public.team_project_participants
  where assignment_id = p_assignment_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Participation request not found.' using errcode = 'P0002';
  end if;

  select * into v_assign from public.team_project_assignments where id = p_assignment_id;
  if v_assign.workflow_status <> 'ROSTER_PENDING' then
    raise exception 'Participation consent can only be updated while the roster is pending.' using errcode = '40001';
  end if;

  update public.team_project_participants
    set consent_status = v_dec,
        response_note = pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 500),
        responded_at = pg_catalog.now()
  where id = v_tp.id
  returning * into v_tp;

  perform public._notify_team_user(
    v_assign.team_leader_user_id,
    v_tp.member_name_snapshot || ' ' || pg_catalog.lower(v_dec) || ' participation',
    v_tp.member_name_snapshot || ' ' || pg_catalog.lower(v_dec) || ' joining "' || v_assign.shared_project_title || '".',
    '/freelancer/teams',
    v_assign.project_id,
    null
  );

  return pg_catalog.to_jsonb(v_tp);
end;
$$;

-- 7.13 Leader Confirms Final Participating Roster
create or replace function public.confirm_team_project_roster(
  p_assignment_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_assign public.team_project_assignments%rowtype;
  v_confirmed_cnt integer;
  v_part record;
begin
  v_uid := (select auth.uid());
  select * into v_assign from public.team_project_assignments where id = p_assignment_id for update;
  if not found or not public.is_team_leader(v_assign.team_id) then
    raise exception 'Only the team leader can confirm the project roster.' using errcode = '42501';
  end if;
  if v_assign.workflow_status <> 'ROSTER_PENDING' then
    raise exception 'Project roster is not awaiting confirmation.' using errcode = '40001';
  end if;

  select count(*)::integer into v_confirmed_cnt
  from public.team_project_participants
  where assignment_id = p_assignment_id and consent_status = 'ACCEPTED';

  if v_confirmed_cnt < 2 then
    raise exception 'At least 2 confirmed participants (leader plus at least 1 accepted member) are required to confirm a team project.' using errcode = '40001';
  end if;

  update public.team_project_assignments
    set workflow_status = 'CONFIRMED',
        confirmed_at = pg_catalog.now(),
        updated_at = pg_catalog.now()
  where id = p_assignment_id
  returning * into v_assign;

  update public.client_projects
    set status = case when status in ('DRAFT', 'OPEN', 'IN_SELECTION') then 'ASSIGNED' else status end,
        updated_at = pg_catalog.now()
  where id = v_assign.project_id;

  perform public._notify_team_user(
    v_assign.client_user_id,
    'Team confirmed: ' || v_assign.team_name_snapshot,
    v_assign.team_name_snapshot || ' confirmed ' || v_confirmed_cnt::text || ' participating members for "' || v_assign.shared_project_title || '".',
    '/client/teams',
    v_assign.project_id,
    'team-conf:' || v_assign.id::text
  );

  for v_part in
    select user_id from public.team_project_participants
    where assignment_id = p_assignment_id and consent_status = 'ACCEPTED' and user_id <> v_uid
  loop
    perform public._notify_team_user(
      v_part.user_id,
      'Team project confirmed: ' || v_assign.shared_project_title,
      'Your team confirmed the roster for "' || v_assign.shared_project_title || '". Open Team Workspace to collaborate.',
      '/freelancer/teams',
      v_assign.project_id,
      null
    );
  end loop;

  insert into public.team_audit_logs (team_id, actor_user_id, event_type, summary)
  values (v_assign.team_id, v_uid, 'PROJECT_ROSTER_CONFIRMED',
          'Confirmed ' || v_confirmed_cnt::text || ' participants for "' || v_assign.shared_project_title || '".');

  return pg_catalog.to_jsonb(v_assign);
end;
$$;

-- 7.14 Mark Internal Team Messages Read
create or replace function public.mark_team_messages_read(
  p_team_id uuid,
  p_assignment_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_updated integer;
begin
  v_uid := (select auth.uid());
  if v_uid is null or not public.is_active_team_member(p_team_id) then
    raise exception 'Only active team members can update read receipts.' using errcode = '42501';
  end if;

  update public.team_internal_messages
    set read_by = read_by || pg_catalog.to_jsonb(v_uid::text)
  where team_id = p_team_id
    and (p_assignment_id is null or assignment_id = p_assignment_id)
    and not (read_by ? v_uid::text);

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

-- Lock down EXECUTE grants cleanly on ALL RPCs
revoke all on function public.create_freelancer_team(text, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, boolean) from public, anon;
revoke all on function public.search_invitable_freelancers(uuid, text, text) from public, anon;
revoke all on function public.invite_freelancer_to_team(uuid, uuid, text) from public, anon;
revoke all on function public.respond_team_invitation(uuid, text) from public, anon;
revoke all on function public.leave_or_remove_team_member(uuid, uuid, text) from public, anon;
revoke all on function public.request_team_leadership_transfer(uuid, uuid, text) from public, anon;
revoke all on function public.respond_team_leadership_transfer(uuid, text) from public, anon;
revoke all on function public.archive_or_delete_team(uuid, text) from public, anon;
revoke all on function public.get_public_teams_directory(text, text, text) from public, anon;
revoke all on function public.offer_project_to_team(uuid, uuid, text) from public, anon;
revoke all on function public.propose_team_project_roster(uuid, text, uuid[], jsonb, text) from public, anon;
revoke all on function public.respond_team_project_participation(uuid, text, text) from public, anon;
revoke all on function public.confirm_team_project_roster(uuid) from public, anon;
revoke all on function public.mark_team_messages_read(uuid, uuid) from public, anon;

grant execute on function public.create_freelancer_team(text, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, boolean) to authenticated;
grant execute on function public.search_invitable_freelancers(uuid, text, text) to authenticated;
grant execute on function public.invite_freelancer_to_team(uuid, uuid, text) to authenticated;
grant execute on function public.respond_team_invitation(uuid, text) to authenticated;
grant execute on function public.leave_or_remove_team_member(uuid, uuid, text) to authenticated;
grant execute on function public.request_team_leadership_transfer(uuid, uuid, text) to authenticated;
grant execute on function public.respond_team_leadership_transfer(uuid, text) to authenticated;
grant execute on function public.archive_or_delete_team(uuid, text) to authenticated;
grant execute on function public.get_public_teams_directory(text, text, text) to authenticated;
grant execute on function public.offer_project_to_team(uuid, uuid, text) to authenticated;
grant execute on function public.propose_team_project_roster(uuid, text, uuid[], jsonb, text) to authenticated;
grant execute on function public.respond_team_project_participation(uuid, text, text) to authenticated;
grant execute on function public.confirm_team_project_roster(uuid) to authenticated;
grant execute on function public.mark_team_messages_read(uuid, uuid) to authenticated;
