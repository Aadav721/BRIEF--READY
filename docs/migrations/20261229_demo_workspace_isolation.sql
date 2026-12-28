-- ============================================================================
-- BriefReady — Public Demo Workspace Isolation Layer & Demo Seed
-- ============================================================================
-- File: docs/migrations/20261229_demo_workspace_isolation.sql
-- Target: Supabase PostgreSQL 17 (BriefReady: mtrryzpwamgavhxagxur)
-- Purpose:
--   1. Strictly isolate the two designated shared demo accounts:
--        Client Demo UUID:     d5dd6c27-b913-41f9-aa7f-9df65457118b
--        Freelancer Demo UUID: e606cc45-9ce1-4726-b2d1-802437eeeea5
--      from ALL real-user accounts, projects, opportunities, messages,
--      attachments, freelancer profiles, teams, and team invitations.
--   2. Enforce isolation via Postgres AS RESTRICTIVE RLS policies AND inside
--      every cross-user SECURITY DEFINER RPC.
--   3. Seed ONLY demo-owned profiles and 1 [DEMO] open project so public demo
--      visitors can immediately explore realistic end-to-end workflows
--      without touching any real user record.
-- Safety:
--   ADDITIVE ONLY. Zero table drops, zero deletions, zero RLS weakening.
-- ============================================================================

-- ── 1. Demo Identity Helpers ─────────────────────────────────────────────────

create or replace function public.is_demo_user(p_user_id uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_user_id, '00000000-0000-0000-0000-000000000000'::uuid) in (
    'd5dd6c27-b913-41f9-aa7f-9df65457118b'::uuid,
    'e606cc45-9ce1-4726-b2d1-802437eeeea5'::uuid
  );
$$;

revoke all on function public.is_demo_user(uuid) from public, anon;
grant execute on function public.is_demo_user(uuid) to authenticated;

create or replace function public.is_demo_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_projects cp
    where cp.id = p_project_id
      and public.is_demo_user(cp.client_user_id)
  );
$$;

revoke all on function public.is_demo_project(uuid) from public, anon;
grant execute on function public.is_demo_project(uuid) to authenticated;

-- ── 2. AS RESTRICTIVE RLS Policies (Demo <-> Real User Hard Firewall) ────────

drop policy if exists demo_iso_cp on public.client_projects;
create policy demo_iso_cp on public.client_projects
  as restrictive
  for all to authenticated
  using (public.is_demo_user((select auth.uid())) = public.is_demo_user(client_user_id))
  with check (public.is_demo_user((select auth.uid())) = public.is_demo_user(client_user_id));

drop policy if exists demo_iso_opp on public.open_project_opportunities;
create policy demo_iso_opp on public.open_project_opportunities
  as restrictive
  for select to authenticated
  using (public.is_demo_user((select auth.uid())) = public.is_demo_project(project_id));

drop policy if exists demo_iso_fp on public.freelancer_profiles;
create policy demo_iso_fp on public.freelancer_profiles
  as restrictive
  for all to authenticated
  using (public.is_demo_user((select auth.uid())) = public.is_demo_user(user_id))
  with check (public.is_demo_user((select auth.uid())) = public.is_demo_user(user_id));

drop policy if exists demo_iso_pfs on public.project_freelancer_selections;
create policy demo_iso_pfs on public.project_freelancer_selections
  as restrictive
  for all to authenticated
  using (
    public.is_demo_user((select auth.uid())) = public.is_demo_user(client_user_id)
    and public.is_demo_user(client_user_id) = public.is_demo_user(freelancer_user_id)
  )
  with check (
    public.is_demo_user((select auth.uid())) = public.is_demo_user(client_user_id)
    and public.is_demo_user(client_user_id) = public.is_demo_user(freelancer_user_id)
  );

drop policy if exists demo_iso_ft on public.freelancer_teams;
create policy demo_iso_ft on public.freelancer_teams
  as restrictive
  for all to authenticated
  using (public.is_demo_user((select auth.uid())) = public.is_demo_user(leader_user_id))
  with check (public.is_demo_user((select auth.uid())) = public.is_demo_user(leader_user_id));

drop policy if exists demo_iso_tm on public.team_memberships;
create policy demo_iso_tm on public.team_memberships
  as restrictive
  for all to authenticated
  using (public.is_demo_user((select auth.uid())) = public.is_demo_user(user_id))
  with check (public.is_demo_user((select auth.uid())) = public.is_demo_user(user_id));

drop policy if exists demo_iso_ti on public.team_invitations;
create policy demo_iso_ti on public.team_invitations
  as restrictive
  for all to authenticated
  using (
    public.is_demo_user((select auth.uid())) = public.is_demo_user(invited_user_id)
    and public.is_demo_user(invited_user_id) = public.is_demo_user(invited_by_user_id)
  )
  with check (
    public.is_demo_user((select auth.uid())) = public.is_demo_user(invited_user_id)
    and public.is_demo_user(invited_user_id) = public.is_demo_user(invited_by_user_id)
  );

drop policy if exists demo_iso_tpa on public.team_project_assignments;
create policy demo_iso_tpa on public.team_project_assignments
  as restrictive
  for all to authenticated
  using (
    public.is_demo_user((select auth.uid())) = public.is_demo_user(client_user_id)
    and public.is_demo_user(client_user_id) = public.is_demo_user(team_leader_user_id)
  )
  with check (
    public.is_demo_user((select auth.uid())) = public.is_demo_user(client_user_id)
    and public.is_demo_user(client_user_id) = public.is_demo_user(team_leader_user_id)
  );

-- ── 3. Cross-User SECURITY DEFINER RPC Guards ────────────────────────────────

create or replace function public.accept_open_project_opportunity(p_project_id uuid, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_role text;
  v_profile_name text;
  v_freelancer_name text;
  v_proj public.client_projects%rowtype;
  v_sel public.project_freelancer_selections%rowtype;
  v_org_name text := '';
  v_clean_note text;
  v_sel_id uuid;
  v_body text;
  v_dedupe text;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select p.account_role, coalesce(p.display_name, '')
    into v_role, v_profile_name
  from public.profiles p
  where p.id = v_uid;

  if v_role is distinct from 'freelancer' then
    raise exception 'Only freelancer accounts can accept open projects.' using errcode = '42501';
  end if;

  select fp.display_name
    into v_freelancer_name
  from public.freelancer_profiles fp
  where fp.user_id = v_uid;

  if not found then
    raise exception 'Please complete your freelancer profile before accepting a project.' using errcode = 'P0001';
  end if;

  v_freelancer_name := coalesce(nullif(pg_catalog.btrim(v_freelancer_name), ''), nullif(pg_catalog.btrim(v_profile_name), ''), 'A freelancer');
  v_clean_note := pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 1000);

  select * into v_proj from public.client_projects cp where cp.id = p_project_id for update;
  if not found or public.is_demo_user(v_uid) is distinct from public.is_demo_user(v_proj.client_user_id) then
    raise exception 'Project opportunity not found.' using errcode = 'P0002';
  end if;
  if v_proj.client_user_id = v_uid then
    raise exception 'You cannot accept your own project.' using errcode = '42501';
  end if;

  select * into v_sel from public.project_freelancer_selections s
  where s.project_id = p_project_id and s.freelancer_user_id = v_uid;

  if found then
    if v_sel.workflow_status in ('ACCEPTED', 'WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'COMPLETED') then
      return pg_catalog.jsonb_build_object('selection', pg_catalog.to_jsonb(v_sel), 'already_accepted', true, 'notified_client', true);
    end if;
    if v_sel.workflow_status = 'DECLINED' then
      raise exception 'You previously declined this project.' using errcode = '23505';
    end if;
    v_sel_id := v_sel.id;
  else
    if v_proj.status not in ('OPEN', 'IN_SELECTION') then
      raise exception 'This project is no longer open for acceptance.' using errcode = '23505';
    end if;
    if v_proj.selected_freelancer_id is not null and v_proj.selected_freelancer_id <> v_uid then
      raise exception 'This project has already been assigned to another freelancer.' using errcode = '23505';
    end if;
    select coalesce(cp.organization_name, '') into v_org_name from public.client_profiles cp where cp.user_id = v_proj.client_user_id;
    insert into public.project_freelancer_selections (
      project_id, client_user_id, freelancer_user_id, selection_status,
      shared_project_title, shared_project_summary, shared_required_skills,
      shared_deadline, shared_organization_name, shared_approved_brief
    )
    values (
      v_proj.id, v_proj.client_user_id, v_uid, 'SELECTED',
      pg_catalog.left(coalesce(nullif(pg_catalog.btrim(v_proj.title), ''), 'Project'), 200),
      pg_catalog.left(coalesce(v_proj.description, ''), 2000),
      case when pg_catalog.jsonb_typeof(v_proj.required_skills) = 'array' then v_proj.required_skills else '[]'::jsonb end,
      v_proj.deadline, pg_catalog.left(coalesce(v_org_name, ''), 160),
      case when v_proj.brief_approved then v_proj.approved_brief_snapshot else null end
    )
    returning id into v_sel_id;
    delete from public.notifications where dedupe_key = 'inv-' || v_sel_id::text;
  end if;

  update public.project_freelancer_selections
  set workflow_status = 'ACCEPTED', freelancer_response_note = v_clean_note
  where id = v_sel_id and freelancer_user_id = v_uid
  returning * into v_sel;

  v_body := pg_catalog.left(v_freelancer_name, 80) || ' accepted your project "' || pg_catalog.left(coalesce(v_proj.title, v_sel.shared_project_title, 'Project'), 140) || '".';
  if v_clean_note <> '' then
    v_body := v_body || ' Message: "' || pg_catalog.left(v_clean_note, 300) || '"';
  end if;
  v_body := pg_catalog.left(v_body, 1000);
  v_dedupe := 'resp-' || v_sel_id::text || '-ACCEPTED';

  insert into public.notifications (user_id, category, title, body, related_project_id, link_path, dedupe_key, is_read, read_at)
  values (v_proj.client_user_id, 'RESPONSE', 'Freelancer Accepted Project', v_body, v_proj.id, '/client/projects', v_dedupe, false, null)
  on conflict (dedupe_key) do update set title = excluded.title, body = excluded.body, link_path = excluded.link_path, is_read = false, read_at = null;

  return pg_catalog.jsonb_build_object('selection', pg_catalog.to_jsonb(v_sel), 'already_accepted', false, 'notified_client', true);
end;
$$;

create or replace function public.get_conversation_partner_names()
returns table(user_id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  with my_partners as (
    select case when s.client_user_id = (select auth.uid()) then s.freelancer_user_id else s.client_user_id end as partner_id
    from public.project_freelancer_selections s
    where (s.client_user_id = (select auth.uid()) or s.freelancer_user_id = (select auth.uid()))
      and public.is_demo_user((select auth.uid())) = public.is_demo_user(s.client_user_id)
      and public.is_demo_user((select auth.uid())) = public.is_demo_user(s.freelancer_user_id)
  )
  select distinct p.id as user_id, coalesce(p.display_name, '') as display_name
  from my_partners mp join public.profiles p on p.id = mp.partner_id
  where (select auth.uid()) is not null
    and public.is_demo_user((select auth.uid())) = public.is_demo_user(p.id);
$$;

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
  v_uid uuid := (select auth.uid());
  v_q text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_search, '')));
  v_sk text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_skill, '')));
  v_cat text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_category, '')));
  v_result jsonb;
begin
  if v_uid is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  select coalesce(pg_catalog.jsonb_agg(team_obj), '[]'::jsonb) into v_result from (
    select pg_catalog.jsonb_build_object(
      'id', t.id, 'slug', t.slug, 'name', t.name, 'description', t.description, 'public_intro', t.public_intro, 'logo_url', t.logo_url,
      'primary_categories', t.primary_categories, 'specializations', t.specializations, 'skills', t.skills, 'expertise_areas', t.expertise_areas,
      'preferred_project_categories', t.preferred_project_categories, 'availability_status', t.availability_status,
      'active_member_count', t.active_member_count, 'leader_user_id', t.leader_user_id, 'created_at', t.created_at,
      'members', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'user_id', tm.user_id, 'role', tm.role, 'display_name', coalesce(fp.display_name, pr.display_name, 'Member'),
          'headline', coalesce(fp.headline, ''), 'specialization', coalesce(nullif(tm.specialization_summary, ''), fp.specialization, ''),
          'skills', coalesce(fp.skills, '[]'::jsonb), 'years_experience', coalesce(fp.years_experience, 0),
          'availability_status', coalesce(fp.availability_status, 'AVAILABLE'),
          'portfolio_count', case when pg_catalog.jsonb_typeof(coalesce(fp.portfolio_items, '[]'::jsonb)) = 'array' then pg_catalog.jsonb_array_length(fp.portfolio_items) else 0 end,
          'verified_certificates', (select count(*)::integer from public.certificate_public_badges cb where cb.freelancer_user_id = tm.user_id and cb.verification_status = 'VERIFIED')
        ) order by case when tm.role = 'LEADER' then 0 else 1 end, tm.joined_at asc)
        from public.team_memberships tm left join public.freelancer_profiles fp on fp.user_id = tm.user_id left join public.profiles pr on pr.id = tm.user_id
        where tm.team_id = t.id and tm.status = 'ACTIVE'
          and public.is_demo_user(v_uid) = public.is_demo_user(tm.user_id)
      ), '[]'::jsonb)
    ) as team_obj
    from public.freelancer_teams t
    where t.status = 'ACTIVE' and t.is_public = true and t.active_member_count >= 2
      and public.is_demo_user(v_uid) = public.is_demo_user(t.leader_user_id)
      and (v_q = '' or pg_catalog.lower(t.name) like '%'||v_q||'%' or pg_catalog.lower(t.description) like '%'||v_q||'%' or pg_catalog.lower(t.skills::text) like '%'||v_q||'%' or pg_catalog.lower(t.specializations::text) like '%'||v_q||'%')
      and (v_sk = '' or pg_catalog.lower(t.skills::text) like '%'||v_sk||'%')
      and (v_cat = '' or pg_catalog.lower(t.primary_categories::text) like '%'||v_cat||'%' or pg_catalog.lower(t.preferred_project_categories::text) like '%'||v_cat||'%')
    order by t.active_member_count desc, t.created_at desc limit 50
  ) sub;
  return v_result;
end;
$$;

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
  select coalesce(pg_catalog.jsonb_agg(row_obj), '[]'::jsonb) into v_result from (
    select pg_catalog.jsonb_build_object(
      'user_id', fp.user_id, 'display_name', fp.display_name, 'headline', fp.headline,
      'specialization', fp.specialization, 'skills', fp.skills, 'years_experience', fp.years_experience,
      'availability_status', fp.availability_status,
      'already_invited', exists (select 1 from public.team_invitations ti where ti.team_id = p_team_id and ti.invited_user_id = fp.user_id and ti.status = 'PENDING')
    ) as row_obj
    from public.freelancer_profiles fp
    join public.profiles p on p.id = fp.user_id and p.account_role = 'freelancer'
    where fp.user_id <> v_uid
      and public.is_demo_user(v_uid) = public.is_demo_user(fp.user_id)
      and not exists (select 1 from public.team_memberships tm where tm.team_id = p_team_id and tm.user_id = fp.user_id and tm.status = 'ACTIVE')
      and (v_q = '' or pg_catalog.lower(fp.display_name) like '%'||v_q||'%' or pg_catalog.lower(fp.headline) like '%'||v_q||'%' or pg_catalog.lower(fp.specialization) like '%'||v_q||'%' or pg_catalog.lower(fp.skills::text) like '%'||v_q||'%')
      and (v_sk = '' or pg_catalog.lower(fp.skills::text) like '%'||v_sk||'%')
    order by fp.display_name asc limit 40
  ) sub;
  return v_result;
end;
$$;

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

  if public.is_demo_user(v_uid) is distinct from public.is_demo_user(p_invited_user_id) then
    raise exception 'Freelancer not available in this workspace.' using errcode = '42501';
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
  if not found or v_team.status <> 'ACTIVE' or not v_team.is_public or v_team.active_member_count < 2
     or public.is_demo_user(v_uid) is distinct from public.is_demo_user(v_team.leader_user_id) then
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

-- ── 4. Seed Shared Public Demo Profiles & 1 Open Demo Project ────────────────

insert into public.client_profiles (user_id, organization_name, contact_name, industry, company_size, location, bio, timezone)
values (
  'd5dd6c27-b913-41f9-aa7f-9df65457118b'::uuid,
  'BriefReady Public Demo Org',
  'Demo Client',
  'Software & Digital Services',
  '2-10',
  'Remote',
  'Shared public demonstration client workspace. Changes may be visible to other demo visitors.',
  'UTC'
)
on conflict (user_id) do nothing;

insert into public.freelancer_profiles (
  user_id, display_name, headline, specialization, bio, years_experience,
  skills, hourly_rate_note, availability_status, location, is_public, timezone
)
values (
  'e606cc45-9ce1-4726-b2d1-802437eeeea5'::uuid,
  'Demo Freelancer',
  'Full-Stack Web & UI Developer (Public Demo Profile)',
  'Full-Stack Development',
  'Shared public demonstration freelancer profile for exploring BriefReady workflows.',
  4,
  '["Next.js", "React", "FastAPI", "PostgreSQL", "UI/UX Design"]'::jsonb,
  'Demo Workspace',
  'AVAILABLE',
  'Remote',
  true,
  'UTC'
)
on conflict (user_id) do nothing;

insert into public.client_projects (
  id, client_user_id, title, description, required_skills, deliverables,
  budget_note, status, brief_approved, brief_approved_at, approved_brief_snapshot,
  currency, budget_min, budget_max, estimated_duration_days, category, complexity
)
values (
  '00000000-de00-4000-a000-000000000001'::uuid,
  'd5dd6c27-b913-41f9-aa7f-9df65457118b'::uuid,
  '[DEMO] Community Event Booking Platform',
  'Build a responsive web app where local organizers publish events, attendees reserve tickets, and admins track registrations. Public demo project isolated strictly inside the shared demo workspace.',
  '["Next.js", "React", "FastAPI", "PostgreSQL"]'::jsonb,
  '[{"id":"demo-d1","title":"Responsive event discovery and registration flow","status":"pending"},{"id":"demo-d2","title":"Organizer event management dashboard","status":"pending"},{"id":"demo-d3","title":"API docs and deployment guide","status":"pending"}]'::jsonb,
  'Demo planning range',
  'OPEN',
  true,
  pg_catalog.now(),
  '{"source":"demo_seed","project_title":"[DEMO] Community Event Booking Platform","project_summary":"Responsive local event discovery and booking platform for public demo exploration.","confirmed_requirements":[],"unclear_requirements":[],"missing_requirements":[],"deliverables":["Responsive event discovery and registration flow","Organizer event management dashboard","API docs and deployment guide"]}'::jsonb,
  'USD',
  1200,
  2400,
  21,
  'Web Application',
  'MEDIUM'
)
on conflict (id) do nothing;

insert into public.open_project_opportunities (
  project_id, title, summary, required_skills, deliverable_titles,
  organization_name, status, brief_approved, approved_brief_snapshot,
  currency, budget_min, budget_max, estimated_duration_days, category, complexity
)
values (
  '00000000-de00-4000-a000-000000000001'::uuid,
  '[DEMO] Community Event Booking Platform',
  'Build a responsive web app where local organizers publish events, attendees reserve tickets, and admins track registrations. Public demo project isolated strictly inside the shared demo workspace.',
  '["Next.js", "React", "FastAPI", "PostgreSQL"]'::jsonb,
  '["Responsive event discovery and registration flow","Organizer event management dashboard","API docs and deployment guide"]'::jsonb,
  'BriefReady Public Demo Org',
  'OPEN',
  true,
  '{"source":"demo_seed","project_title":"[DEMO] Community Event Booking Platform","project_summary":"Responsive local event discovery and booking platform for public demo exploration.","confirmed_requirements":[],"unclear_requirements":[],"missing_requirements":[],"deliverables":["Responsive event discovery and registration flow","Organizer event management dashboard","API docs and deployment guide"]}'::jsonb,
  'USD',
  1200,
  2400,
  21,
  'Web Application',
  'MEDIUM'
)
on conflict (project_id) do nothing;
