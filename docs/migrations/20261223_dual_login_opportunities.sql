-- ============================================================================
-- BriefReady — Dual Login & Portal Extension Migration (Additive Only)
-- ============================================================================
-- File: docs/migrations/20261223_dual_login_opportunities.sql
-- Target: Supabase PostgreSQL 17 (BriefReady: mtrryzpwamgavhxagxur)
-- Safety: ZERO destructive operations. Preserves all 16 tables, data, and RLS.
-- Adds:
--   1. public.open_project_opportunities (sanitized trigger-synced view table
--      so freelancers discover OPEN/IN_SELECTION projects without reading
--      private client_projects budgets, reference_links, or documents).
--   2. freelancer_profiles.profile_photo_path + private Storage bucket
--      'profile-photos' (2 MB, PNG/JPEG/WEBP, owner-only RLS).
-- ============================================================================

-- 1. Optional private profile photo storage reference on freelancer_profiles
alter table public.freelancer_profiles
  add column if not exists profile_photo_path text
    check (
      profile_photo_path is null
      or (
        pg_catalog.char_length(profile_photo_path) between 10 and 300
        and profile_photo_path not like '%..%'
        and profile_photo_path like (user_id::text || '/%')
      )
    );

grant insert (profile_photo_path) on table public.freelancer_profiles to authenticated;
grant update (profile_photo_path) on table public.freelancer_profiles to authenticated;

-- 2. Private profile-photos bucket (owner-only upload/read/delete)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "profile_photos_insert_own" on storage.objects;
create policy "profile_photos_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.jwt()->>'sub')
  );

drop policy if exists "profile_photos_select_own" on storage.objects;
create policy "profile_photos_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and (select auth.jwt()->>'sub') = owner_id
  );

drop policy if exists "profile_photos_delete_own" on storage.objects;
create policy "profile_photos_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and (select auth.jwt()->>'sub') = owner_id
  );

-- 3. Sanitized open_project_opportunities projection for Freelancers
create table if not exists public.open_project_opportunities (
  project_id uuid primary key references public.client_projects(id) on delete cascade,
  title text not null,
  summary text not null default '',
  required_skills jsonb not null default '[]'::jsonb,
  deliverable_titles jsonb not null default '[]'::jsonb,
  deadline date,
  organization_name text not null default '',
  status text not null check (status in ('OPEN', 'IN_SELECTION')),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_open_project_opp_updated
  on public.open_project_opportunities (updated_at desc);

create or replace function private.sync_open_project_opportunity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org text;
  v_deliv_titles jsonb;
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

    insert into public.open_project_opportunities (
      project_id, title, summary, required_skills, deliverable_titles,
      deadline, organization_name, status, updated_at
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
      updated_at = pg_catalog.now();
  else
    delete from public.open_project_opportunities where project_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_client_projects_sync_opportunities on public.client_projects;
create trigger trg_client_projects_sync_opportunities
  after insert or update or delete on public.client_projects
  for each row execute function private.sync_open_project_opportunity();

revoke all on function private.sync_open_project_opportunity() from public, anon, authenticated;

revoke all on table public.open_project_opportunities from public, anon, authenticated;
grant select on table public.open_project_opportunities to authenticated;

alter table public.open_project_opportunities enable row level security;

drop policy if exists "open_opp_select_freelancers" on public.open_project_opportunities;
create policy "open_opp_select_freelancers" on public.open_project_opportunities
  for select to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'freelancer'
    )
  );
