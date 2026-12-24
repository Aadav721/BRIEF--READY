-- ============================================================================
-- BriefReady — Fix NULL three-valued logic in workflow sync flag guards
-- ============================================================================
-- Root cause caught by automated negative RLS matrix (FAIL [4]):
--   pg_catalog.current_setting('briefready.internal_workflow_sync', true)
--   returns NULL when unset in a session. `NULL = '1'` is NULL, and
--   `IF NOT NULL` evaluates to FALSE in PL/pgSQL, allowing the client guard
--   block to be skipped before the flag was ever set.
-- Fix: wrap current_setting() in coalesce(..., '0') so v_internal is strictly
--   boolean TRUE or FALSE (never NULL).
-- ============================================================================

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
  v_internal := coalesce(pg_catalog.current_setting('briefready.internal_workflow_sync', true), '0') = '1';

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
  v_internal := coalesce(pg_catalog.current_setting('briefready.internal_workflow_sync', true), '0') = '1';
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

revoke all on function private.guard_selection_workflow() from public, anon, authenticated;
