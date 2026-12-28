-- ============================================================================
-- BriefReady — Least-Privilege RPCs for Direct Project Accept,
-- Meeting Reminders, and Conversation Partner Display Names
-- ============================================================================
-- File: docs/migrations/20261228_direct_accept_and_reminders_rpc.sql
-- Target: Supabase PostgreSQL 17 (BriefReady: mtrryzpwamgavhxagxur)
-- Safety: ADDITIVE ONLY. Zero table drops, zero data deletions, zero RLS changes.
--
-- Why: Allows the FastAPI backend to perform atomic cross-role operations
-- strictly under the caller's verified JWT (`bearer_token`) without requiring
-- SUPABASE_SERVICE_ROLE_KEY on the hosting service.
-- ============================================================================

-- ── 1. Direct Freelancer Acceptance of Open Client Projects ──────────────────

create or replace function public.accept_open_project_opportunity(
  p_project_id uuid,
  p_note text default ''
)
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

  select *
    into v_proj
  from public.client_projects cp
  where cp.id = p_project_id
  for update;

  if not found then
    raise exception 'Project opportunity not found.' using errcode = 'P0002';
  end if;

  if v_proj.client_user_id = v_uid then
    raise exception 'You cannot accept your own project.' using errcode = '42501';
  end if;

  select *
    into v_sel
  from public.project_freelancer_selections s
  where s.project_id = p_project_id
    and s.freelancer_user_id = v_uid;

  if found then
    if v_sel.workflow_status in ('ACCEPTED', 'WORK_IN_PROGRESS', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED', 'COMPLETED') then
      return pg_catalog.jsonb_build_object(
        'selection', pg_catalog.to_jsonb(v_sel),
        'already_accepted', true,
        'notified_client', true
      );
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

    select coalesce(cp.organization_name, '')
      into v_org_name
    from public.client_profiles cp
    where cp.user_id = v_proj.client_user_id;

    insert into public.project_freelancer_selections (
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
    )
    values (
      v_proj.id,
      v_proj.client_user_id,
      v_uid,
      'SELECTED',
      pg_catalog.left(coalesce(nullif(pg_catalog.btrim(v_proj.title), ''), 'Project'), 200),
      pg_catalog.left(coalesce(v_proj.description, ''), 2000),
      case when pg_catalog.jsonb_typeof(v_proj.required_skills) = 'array' then v_proj.required_skills else '[]'::jsonb end,
      v_proj.deadline,
      pg_catalog.left(coalesce(v_org_name, ''), 160),
      case when v_proj.brief_approved then v_proj.approved_brief_snapshot else null end
    )
    returning id into v_sel_id;

    -- Remove synthetic self-invitation notification created by the INSERT trigger.
    delete from public.notifications
    where dedupe_key = 'inv-' || v_sel_id::text;
  end if;

  -- Trigger-guarded transition INVITED -> ACCEPTED (also marks client_projects ASSIGNED & notifies client).
  update public.project_freelancer_selections
  set
    workflow_status = 'ACCEPTED',
    freelancer_response_note = v_clean_note
  where id = v_sel_id
    and freelancer_user_id = v_uid
  returning * into v_sel;

  v_body := pg_catalog.left(v_freelancer_name, 80)
    || ' accepted your project "'
    || pg_catalog.left(coalesce(v_proj.title, v_sel.shared_project_title, 'Project'), 140)
    || '".';
  if v_clean_note <> '' then
    v_body := v_body || ' Message: "' || pg_catalog.left(v_clean_note, 300) || '"';
  end if;
  v_body := pg_catalog.left(v_body, 1000);
  v_dedupe := 'resp-' || v_sel_id::text || '-ACCEPTED';

  insert into public.notifications (
    user_id, category, title, body, related_project_id, link_path, dedupe_key, is_read, read_at
  )
  values (
    v_proj.client_user_id,
    'RESPONSE',
    'Freelancer Accepted Project',
    v_body,
    v_proj.id,
    '/client/projects',
    v_dedupe,
    false,
    null
  )
  on conflict (dedupe_key) do update set
    title = excluded.title,
    body = excluded.body,
    link_path = excluded.link_path,
    is_read = false,
    read_at = null;

  return pg_catalog.jsonb_build_object(
    'selection', pg_catalog.to_jsonb(v_sel),
    'already_accepted', false,
    'notified_client', true
  );
end;
$$;

revoke all on function public.accept_open_project_opportunity(uuid, text) from public, anon;
grant execute on function public.accept_open_project_opportunity(uuid, text) to authenticated;

-- ── 2. In-App Meeting Reminder Notification (Client OR Freelancer) ───────────

create or replace function public.send_meeting_reminder(
  p_meeting_id uuid,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_role text;
  v_sender_name text;
  v_mtg public.project_meetings%rowtype;
  v_sel public.project_freelancer_selections%rowtype;
  v_is_client boolean;
  v_recipient_id uuid;
  v_recipient_role text;
  v_link text;
  v_clean_note text;
  v_body text;
  v_bucket bigint;
  v_dedupe text;
  v_notif_id uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select p.account_role, coalesce(p.display_name, '')
    into v_role, v_sender_name
  from public.profiles p
  where p.id = v_uid;

  select *
    into v_mtg
  from public.project_meetings m
  where m.id = p_meeting_id;

  if not found then
    raise exception 'Meeting not found.' using errcode = 'P0002';
  end if;

  select *
    into v_sel
  from public.project_freelancer_selections s
  where s.id = v_mtg.selection_id;

  if not found or (v_sel.client_user_id <> v_uid and v_sel.freelancer_user_id <> v_uid) then
    raise exception 'Access denied.' using errcode = '42501';
  end if;

  if v_sel.workflow_status = 'DECLINED' then
    raise exception 'Cannot send a reminder on a declined collaboration.' using errcode = '23505';
  end if;

  if v_mtg.status in ('CANCELLED', 'DECLINED', 'COMPLETED') then
    raise exception 'Reminders can only be sent for proposed, rescheduled, or accepted meetings.' using errcode = '23505';
  end if;

  v_is_client := (v_sel.client_user_id = v_uid);
  v_recipient_id := case when v_is_client then v_sel.freelancer_user_id else v_sel.client_user_id end;
  v_recipient_role := case when v_is_client then 'freelancer' else 'client' end;
  v_link := case when v_is_client then '/freelancer/meetings' else '/client/meetings' end;
  v_sender_name := coalesce(nullif(pg_catalog.btrim(v_sender_name), ''), case when v_role = 'client' then 'Client' else 'Freelancer' end);
  v_clean_note := pg_catalog.left(pg_catalog.btrim(coalesce(p_note, '')), 400);

  v_body := pg_catalog.left(v_sender_name, 80)
    || ' sent a reminder for "'
    || pg_catalog.left(coalesce(v_mtg.title, 'Project Meeting'), 120)
    || '" ('
    || pg_catalog.left(coalesce(v_sel.shared_project_title, 'Project'), 120)
    || ') scheduled at '
    || pg_catalog.to_char(v_mtg.start_at at time zone coalesce(nullif(v_mtg.timezone, ''), 'UTC'), 'YYYY-MM-DD HH24:MI')
    || ' ('
    || coalesce(nullif(v_mtg.timezone, ''), 'UTC')
    || ').';
  if v_clean_note <> '' then
    v_body := v_body || ' Note: "' || v_clean_note || '"';
  end if;
  v_body := pg_catalog.left(v_body, 1000);

  v_bucket := (pg_catalog.floor(pg_catalog.date_part('epoch', pg_catalog.now()))::bigint / 60);
  v_dedupe := 'mtg-rem-' || p_meeting_id::text || '-' || v_uid::text || '-' || v_bucket::text;

  insert into public.notifications (
    user_id, category, title, body, related_project_id, link_path, dedupe_key
  )
  values (
    v_recipient_id,
    'MEETING',
    pg_catalog.left('Meeting Reminder: ' || coalesce(v_mtg.title, 'Project Meeting'), 160),
    v_body,
    v_mtg.project_id,
    v_link,
    v_dedupe
  )
  on conflict (dedupe_key) do nothing
  returning id into v_notif_id;

  return pg_catalog.jsonb_build_object(
    'reminded', true,
    'recipient_role', v_recipient_role,
    'already_sent_recently', v_notif_id is null
  );
end;
$$;

revoke all on function public.send_meeting_reminder(uuid, text) from public, anon;
grant execute on function public.send_meeting_reminder(uuid, text) to authenticated;

-- ── 3. Scoped Counterparty Display Names for Own Project Collaborations ──────

create or replace function public.get_conversation_partner_names()
returns table (
  user_id uuid,
  display_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  with my_partners as (
    select
      case
        when s.client_user_id = (select auth.uid()) then s.freelancer_user_id
        else s.client_user_id
      end as partner_id
    from public.project_freelancer_selections s
    where s.client_user_id = (select auth.uid())
       or s.freelancer_user_id = (select auth.uid())
  )
  select distinct p.id as user_id, coalesce(p.display_name, '') as display_name
  from my_partners mp
  join public.profiles p on p.id = mp.partner_id
  where (select auth.uid()) is not null;
$$;

revoke all on function public.get_conversation_partner_names() from public, anon;
grant execute on function public.get_conversation_partner_names() to authenticated;
