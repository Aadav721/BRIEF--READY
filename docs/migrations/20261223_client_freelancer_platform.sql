-- ============================================================================
-- BriefReady — Client-Freelancer Platform Extension Migration (Additive Only)
-- ============================================================================
-- File: docs/migrations/20261223_client_freelancer_platform.sql
-- Target: Supabase PostgreSQL 17 (BriefReady: mtrryzpwamgavhxagxur)
-- Prerequisite: Existing migration briefready_initial_schema_v3 (20261223075242)
-- Safety: ZERO destructive operations (no DROP TABLE, no TRUNCATE, no weakened
--         existing RLS). Preserves all 7 existing tables and existing rows.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend public.profiles (additive; preserves existing profile row)
-- ----------------------------------------------------------------------------

alter table public.profiles
  add column if not exists account_role text
    check (account_role in ('client', 'freelancer'));

alter table public.profiles
  add column if not exists identity_verification_status text not null default 'UNVERIFIED'
    check (identity_verification_status in ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED'));

-- Prevent flipping account_role once chosen and block authenticated identity forgery.
create or replace function private.enforce_profile_role_and_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.account_role is not null and new.account_role is distinct from old.account_role then
    raise exception 'Changing account_role once assigned is forbidden.'
      using errcode = '42501';
  end if;

  if current_user in ('authenticated', 'anon')
     and new.identity_verification_status is distinct from old.identity_verification_status then
    raise exception 'Updating identity_verification_status directly is forbidden.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_role_and_identity on public.profiles;
create trigger trg_profiles_role_and_identity
  before update on public.profiles
  for each row execute function private.enforce_profile_role_and_identity();

-- Allow authenticated user to set account_role ONCE (NULL -> client|freelancer);
-- identity_verification_status stays strictly omitted from UPDATE grant.
grant update (display_name, avatar_url, account_role) on table public.profiles to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Private helper triggers for new tables
-- ----------------------------------------------------------------------------

create or replace function private.prevent_certificate_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'certificate_verification_audit_logs is append-only.'
    using errcode = '42501';
end;
$$;

create or replace function private.prevent_client_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.client_user_id is distinct from old.client_user_id then
    raise exception 'Changing client_user_id is forbidden.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.prevent_freelancer_owner_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.freelancer_user_id is distinct from old.freelancer_user_id then
    raise exception 'Changing freelancer_user_id is forbidden.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function private.validate_jsonb_array_bounds()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'freelancer_profiles' then
    if pg_catalog.jsonb_typeof(new.skills) is distinct from 'array'
       or pg_catalog.jsonb_array_length(new.skills) > 30
       or pg_catalog.pg_column_size(new.skills) > 8192 then
      raise exception 'Invalid freelancer skills array.' using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(new.education) is distinct from 'array'
       or pg_catalog.jsonb_array_length(new.education) > 20
       or pg_catalog.pg_column_size(new.education) > 16384 then
      raise exception 'Invalid freelancer education array.' using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(new.experience) is distinct from 'array'
       or pg_catalog.jsonb_array_length(new.experience) > 30
       or pg_catalog.pg_column_size(new.experience) > 32768 then
      raise exception 'Invalid freelancer experience array.' using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(new.portfolio_items) is distinct from 'array'
       or pg_catalog.jsonb_array_length(new.portfolio_items) > 20
       or pg_catalog.pg_column_size(new.portfolio_items) > 24576 then
      raise exception 'Invalid freelancer portfolio_items array.' using errcode = '22023';
    end if;
  elsif tg_table_name = 'client_projects' then
    if pg_catalog.jsonb_typeof(new.required_skills) is distinct from 'array'
       or pg_catalog.jsonb_array_length(new.required_skills) > 30
       or pg_catalog.pg_column_size(new.required_skills) > 8192 then
      raise exception 'Invalid required_skills array.' using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(new.deliverables) is distinct from 'array'
       or pg_catalog.jsonb_array_length(new.deliverables) > 50
       or pg_catalog.pg_column_size(new.deliverables) > 32768 then
      raise exception 'Invalid deliverables array.' using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(new.reference_links) is distinct from 'array'
       or pg_catalog.jsonb_array_length(new.reference_links) > 20
       or pg_catalog.pg_column_size(new.reference_links) > 16384 then
      raise exception 'Invalid reference_links array.' using errcode = '22023';
    end if;
    if new.brief_snapshot is not null
       and (pg_catalog.jsonb_typeof(new.brief_snapshot) is distinct from 'object'
            or pg_catalog.pg_column_size(new.brief_snapshot) > 65536) then
      raise exception 'Invalid brief_snapshot object.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. public.client_profiles (strictly owner-only)
-- ----------------------------------------------------------------------------

create table if not exists public.client_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  organization_name text not null default '' check (pg_catalog.char_length(organization_name) <= 160),
  contact_name text not null default '' check (pg_catalog.char_length(contact_name) <= 120),
  industry text not null default '' check (pg_catalog.char_length(industry) <= 100),
  company_size text not null default '' check (company_size in ('', 'solo', '2-10', '11-50', '51-200', '200+')),
  website_url text check (
    website_url is null
    or (
      pg_catalog.char_length(website_url) between 10 and 500
      and website_url ~ '^https?://[^/\s]+'
      and website_url !~ '[\r\n\t]'
    )
  ),
  location text not null default '' check (pg_catalog.char_length(location) <= 120),
  bio text not null default '' check (pg_catalog.char_length(bio) <= 2000),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

drop trigger if exists trg_client_profiles_updated_at on public.client_profiles;
create trigger trg_client_profiles_updated_at
  before update on public.client_profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_client_profiles_immutable_created_at on public.client_profiles;
create trigger trg_client_profiles_immutable_created_at
  before update on public.client_profiles
  for each row execute function private.prevent_created_at_change();

-- ----------------------------------------------------------------------------
-- 4. public.freelancer_profiles (public discovery when is_public = true; NO PII)
-- ----------------------------------------------------------------------------

create table if not exists public.freelancer_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  display_name text not null check (pg_catalog.char_length(pg_catalog.btrim(display_name)) between 2 and 120),
  headline text not null default '' check (pg_catalog.char_length(headline) <= 160),
  specialization text not null default '' check (pg_catalog.char_length(specialization) <= 120),
  bio text not null default '' check (pg_catalog.char_length(bio) <= 3000),
  years_experience smallint not null default 0 check (years_experience between 0 and 60),
  skills jsonb not null default '[]'::jsonb,
  education jsonb not null default '[]'::jsonb,
  experience jsonb not null default '[]'::jsonb,
  portfolio_items jsonb not null default '[]'::jsonb,
  hourly_rate_note text not null default '' check (pg_catalog.char_length(hourly_rate_note) <= 80),
  availability_status text not null default 'AVAILABLE' check (availability_status in ('AVAILABLE', 'LIMITED', 'UNAVAILABLE')),
  location text not null default '' check (pg_catalog.char_length(location) <= 120),
  is_public boolean not null default false,
  identity_verification_badge text not null default 'UNVERIFIED'
    check (identity_verification_badge in ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_freelancer_profiles_public
  on public.freelancer_profiles (is_public, availability_status)
  where is_public = true;

create index if not exists idx_freelancer_profiles_specialization
  on public.freelancer_profiles (specialization)
  where is_public = true;

create index if not exists idx_freelancer_profiles_skills_gin
  on public.freelancer_profiles using gin (skills)
  where is_public = true;

-- Prevent freelancer from forging identity_verification_badge directly.
create or replace function private.enforce_freelancer_identity_badge()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_real_status text;
begin
  select p.identity_verification_status into v_real_status
  from public.profiles p
  where p.id = new.user_id;

  new.identity_verification_badge := coalesce(v_real_status, 'UNVERIFIED');
  return new;
end;
$$;

drop trigger if exists trg_freelancer_profiles_identity_sync on public.freelancer_profiles;
create trigger trg_freelancer_profiles_identity_sync
  before insert or update on public.freelancer_profiles
  for each row execute function private.enforce_freelancer_identity_badge();

drop trigger if exists trg_freelancer_profiles_jsonb_bounds on public.freelancer_profiles;
create trigger trg_freelancer_profiles_jsonb_bounds
  before insert or update on public.freelancer_profiles
  for each row execute function private.validate_jsonb_array_bounds();

drop trigger if exists trg_freelancer_profiles_updated_at on public.freelancer_profiles;
create trigger trg_freelancer_profiles_updated_at
  before update on public.freelancer_profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_freelancer_profiles_immutable_created_at on public.freelancer_profiles;
create trigger trg_freelancer_profiles_immutable_created_at
  before update on public.freelancer_profiles
  for each row execute function private.prevent_created_at_change();

-- ----------------------------------------------------------------------------
-- 5. public.client_projects (separate from existing single-user public.projects)
-- ----------------------------------------------------------------------------

create table if not exists public.client_projects (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 200),
  description text not null check (pg_catalog.char_length(pg_catalog.btrim(description)) between 10 and 20000),
  required_skills jsonb not null default '[]'::jsonb,
  deliverables jsonb not null default '[]'::jsonb,
  deadline date,
  budget_note text not null default '' check (pg_catalog.char_length(budget_note) <= 120),
  reference_links jsonb not null default '[]'::jsonb,
  brief_snapshot jsonb,
  linked_brief_project_id uuid references public.projects(id) on delete set null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'OPEN', 'IN_SELECTION', 'ASSIGNED', 'ARCHIVED')),
  selected_freelancer_id uuid references public.freelancer_profiles(user_id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_client_projects_client_user_id
  on public.client_projects (client_user_id, updated_at desc);
create index if not exists idx_client_projects_selected_freelancer_id
  on public.client_projects (selected_freelancer_id)
  where selected_freelancer_id is not null;
create index if not exists idx_client_projects_linked_brief_project_id
  on public.client_projects (linked_brief_project_id)
  where linked_brief_project_id is not null;

drop trigger if exists trg_client_projects_owner_immutable on public.client_projects;
create trigger trg_client_projects_owner_immutable
  before update on public.client_projects
  for each row execute function private.prevent_client_owner_change();

drop trigger if exists trg_client_projects_jsonb_bounds on public.client_projects;
create trigger trg_client_projects_jsonb_bounds
  before insert or update on public.client_projects
  for each row execute function private.validate_jsonb_array_bounds();

drop trigger if exists trg_client_projects_updated_at on public.client_projects;
create trigger trg_client_projects_updated_at
  before update on public.client_projects
  for each row execute function private.set_updated_at();

drop trigger if exists trg_client_projects_immutable_created_at on public.client_projects;
create trigger trg_client_projects_immutable_created_at
  before update on public.client_projects
  for each row execute function private.prevent_created_at_change();

-- ----------------------------------------------------------------------------
-- 6. public.project_freelancer_selections (no private client notes leaked)
-- ----------------------------------------------------------------------------

create table if not exists public.project_freelancer_selections (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  client_user_id uuid not null references public.profiles(id) on delete cascade,
  freelancer_user_id uuid not null references public.freelancer_profiles(user_id) on delete cascade,
  selection_status text not null default 'SHORTLISTED'
    check (selection_status in ('SHORTLISTED', 'SELECTED', 'DECLINED')),
  shared_project_title text not null check (pg_catalog.char_length(shared_project_title) between 2 and 200),
  shared_project_summary text not null default '' check (pg_catalog.char_length(shared_project_summary) <= 2000),
  shared_required_skills jsonb not null default '[]'::jsonb,
  shared_deadline date,
  shared_organization_name text not null default '' check (pg_catalog.char_length(shared_organization_name) <= 160),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (project_id, freelancer_user_id)
);

create index if not exists idx_pfs_client_user_id
  on public.project_freelancer_selections (client_user_id);
create index if not exists idx_pfs_freelancer_user_id
  on public.project_freelancer_selections (freelancer_user_id);
create index if not exists idx_pfs_project_id
  on public.project_freelancer_selections (project_id);

drop trigger if exists trg_pfs_owner_immutable on public.project_freelancer_selections;
create trigger trg_pfs_owner_immutable
  before update on public.project_freelancer_selections
  for each row execute function private.prevent_client_owner_change();

drop trigger if exists trg_pfs_updated_at on public.project_freelancer_selections;
create trigger trg_pfs_updated_at
  before update on public.project_freelancer_selections
  for each row execute function private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. public.project_documents (private supporting documents metadata)
-- ----------------------------------------------------------------------------

create table if not exists public.project_documents (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  project_id uuid not null references public.client_projects(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null unique check (
    pg_catalog.char_length(storage_path) between 10 and 300
    and storage_path not like '%..%'
    and storage_path like (owner_user_id::text || '/%')
  ),
  original_filename text not null check (pg_catalog.char_length(original_filename) between 1 and 255),
  mime_type text not null check (mime_type in ('application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/markdown')),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 10485760),
  sha256_hash text not null check (sha256_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_project_documents_project_id
  on public.project_documents (project_id);
create index if not exists idx_project_documents_owner_user_id
  on public.project_documents (owner_user_id);

-- ----------------------------------------------------------------------------
-- 8. public.certificates (strictly owner-private metadata + non-forgeable status)
-- ----------------------------------------------------------------------------

create table if not exists public.certificates (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  freelancer_user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (pg_catalog.char_length(pg_catalog.btrim(title)) between 2 and 200),
  issuing_organization text not null check (pg_catalog.char_length(pg_catalog.btrim(issuing_organization)) between 2 and 200),
  credential_id text check (credential_id is null or pg_catalog.char_length(credential_id) <= 160),
  issue_date date,
  expiry_date date,
  issuer_verification_url text check (
    issuer_verification_url is null
    or (
      pg_catalog.char_length(issuer_verification_url) between 12 and 600
      and issuer_verification_url ~ '^https://[^/\s]+'
      and issuer_verification_url !~ '[\r\n\t]'
    )
  ),
  original_filename text not null check (pg_catalog.char_length(original_filename) between 1 and 255),
  storage_path text not null unique check (
    pg_catalog.char_length(storage_path) between 10 and 300
    and storage_path not like '%..%'
    and storage_path like (freelancer_user_id::text || '/%')
  ),
  mime_type text not null check (mime_type in ('application/pdf', 'image/png', 'image/jpeg')),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 5242880),
  sha256_hash text not null check (sha256_hash ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'PENDING'
    check (verification_status in ('VERIFIED', 'PENDING', 'REJECTED', 'UNVERIFIED')),
  verification_summary text not null default 'Awaiting automated analysis and/or manual review.'
    check (pg_catalog.char_length(verification_summary) <= 2000),
  rejection_reason text check (rejection_reason is null or pg_catalog.char_length(rejection_reason) <= 1000),
  verification_method_label text not null default 'Pending review'
    check (pg_catalog.char_length(verification_method_label) <= 120),
  verified_at timestamptz,
  submission_number integer not null default 1 check (submission_number >= 1),
  supersedes_certificate_id uuid references public.certificates(id) on delete set null,
  is_visible_on_profile boolean not null default false,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint certificates_status_verified_at_check check (
    (verification_status = 'VERIFIED' and verified_at is not null)
    or (verification_status <> 'VERIFIED' and verified_at is null)
  ),
  constraint certificates_date_order_check check (
    expiry_date is null or issue_date is null or expiry_date >= issue_date
  )
);

create index if not exists idx_certificates_freelancer_user_id
  on public.certificates (freelancer_user_id, created_at desc);
create index if not exists idx_certificates_supersedes_id
  on public.certificates (supersedes_certificate_id)
  where supersedes_certificate_id is not null;
create index if not exists idx_certificates_status
  on public.certificates (verification_status);

drop trigger if exists trg_certificates_owner_immutable on public.certificates;
create trigger trg_certificates_owner_immutable
  before update on public.certificates
  for each row execute function private.prevent_freelancer_owner_change();

drop trigger if exists trg_certificates_updated_at on public.certificates;
create trigger trg_certificates_updated_at
  before update on public.certificates
  for each row execute function private.set_updated_at();

drop trigger if exists trg_certificates_immutable_created_at on public.certificates;
create trigger trg_certificates_immutable_created_at
  before update on public.certificates
  for each row execute function private.prevent_created_at_change();

-- ----------------------------------------------------------------------------
-- 9. public.certificate_public_badges (sanitized projection — ZERO files/PII)
-- ----------------------------------------------------------------------------

create table if not exists public.certificate_public_badges (
  certificate_id uuid primary key references public.certificates(id) on delete cascade,
  freelancer_user_id uuid not null references public.freelancer_profiles(user_id) on delete cascade,
  title text not null,
  issuing_organization text not null,
  issue_date date,
  verification_status text not null check (verification_status in ('VERIFIED', 'PENDING', 'UNVERIFIED')),
  verification_method_label text not null,
  verified_at timestamptz,
  updated_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_cert_public_badges_freelancer
  on public.certificate_public_badges (freelancer_user_id);

-- Security-definer sync helper kept strictly inside non-exposed `private` schema.
create or replace function private.sync_certificate_public_badge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile_public boolean;
begin
  if tg_op = 'DELETE' then
    delete from public.certificate_public_badges where certificate_id = old.id;
    return old;
  end if;

  select fp.is_public into v_profile_public
  from public.freelancer_profiles fp
  where fp.user_id = new.freelancer_user_id;

  if coalesce(v_profile_public, false)
     and new.is_visible_on_profile = true
     and new.verification_status in ('VERIFIED', 'PENDING', 'UNVERIFIED') then
    insert into public.certificate_public_badges (
      certificate_id, freelancer_user_id, title, issuing_organization,
      issue_date, verification_status, verification_method_label, verified_at, updated_at
    )
    values (
      new.id, new.freelancer_user_id, new.title, new.issuing_organization,
      new.issue_date, new.verification_status, new.verification_method_label,
      new.verified_at, pg_catalog.now()
    )
    on conflict (certificate_id) do update set
      title = excluded.title,
      issuing_organization = excluded.issuing_organization,
      issue_date = excluded.issue_date,
      verification_status = excluded.verification_status,
      verification_method_label = excluded.verification_method_label,
      verified_at = excluded.verified_at,
      updated_at = pg_catalog.now();
  else
    delete from public.certificate_public_badges where certificate_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_certificates_sync_public_badge on public.certificates;
create trigger trg_certificates_sync_public_badge
  after insert or update or delete on public.certificates
  for each row execute function private.sync_certificate_public_badge();

create or replace function private.resync_freelancer_badges_on_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_public is distinct from old.is_public then
    if new.is_public = false then
      delete from public.certificate_public_badges
      where freelancer_user_id = new.user_id;
    else
      insert into public.certificate_public_badges (
        certificate_id, freelancer_user_id, title, issuing_organization,
        issue_date, verification_status, verification_method_label, verified_at, updated_at
      )
      select
        c.id, c.freelancer_user_id, c.title, c.issuing_organization,
        c.issue_date, c.verification_status, c.verification_method_label,
        c.verified_at, pg_catalog.now()
      from public.certificates c
      where c.freelancer_user_id = new.user_id
        and c.is_visible_on_profile = true
        and c.verification_status in ('VERIFIED', 'PENDING', 'UNVERIFIED')
      on conflict (certificate_id) do update set
        verification_status = excluded.verification_status,
        verification_method_label = excluded.verification_method_label,
        verified_at = excluded.verified_at,
        updated_at = pg_catalog.now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_freelancer_profiles_resync_badges on public.freelancer_profiles;
create trigger trg_freelancer_profiles_resync_badges
  after update of is_public on public.freelancer_profiles
  for each row execute function private.resync_freelancer_badges_on_visibility();

-- ----------------------------------------------------------------------------
-- 10. public.certificate_verifications (owner SELECT-only; backend writes only)
-- ----------------------------------------------------------------------------

create table if not exists public.certificate_verifications (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  certificate_id uuid not null references public.certificates(id) on delete cascade,
  freelancer_user_id uuid not null references public.profiles(id) on delete cascade,
  analyzer_version text not null,
  status_decision text not null check (status_decision in ('VERIFIED', 'PENDING', 'REJECTED', 'UNVERIFIED')),
  ocr_method text not null default 'none',
  extracted_fields jsonb not null default '{}'::jsonb,
  consistency_checks jsonb not null default '[]'::jsonb,
  issuer_verification jsonb not null default '{}'::jsonb,
  tamper_signals jsonb not null default '[]'::jsonb,
  ai_detection_signals jsonb not null default '{}'::jsonb,
  reasons jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_cert_verifications_cert_id
  on public.certificate_verifications (certificate_id, created_at desc);
create index if not exists idx_cert_verifications_freelancer_id
  on public.certificate_verifications (freelancer_user_id);

-- ----------------------------------------------------------------------------
-- 11. public.certificate_verification_audit_logs (append-only, owner SELECT-only)
-- ----------------------------------------------------------------------------

create table if not exists public.certificate_verification_audit_logs (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  certificate_id uuid not null references public.certificates(id) on delete cascade,
  freelancer_user_id uuid not null references public.profiles(id) on delete cascade,
  actor_type text not null check (actor_type in ('freelancer_submission', 'system_analyzer', 'issuer_check', 'manual_reviewer')),
  previous_status text check (previous_status is null or previous_status in ('VERIFIED', 'PENDING', 'REJECTED', 'UNVERIFIED')),
  new_status text not null check (new_status in ('VERIFIED', 'PENDING', 'REJECTED', 'UNVERIFIED')),
  reason text not null check (pg_catalog.char_length(reason) between 2 and 1500),
  evidence_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default pg_catalog.now()
);

create index if not exists idx_cert_audit_cert_id
  on public.certificate_verification_audit_logs (certificate_id, created_at desc);
create index if not exists idx_cert_audit_freelancer_id
  on public.certificate_verification_audit_logs (freelancer_user_id);

drop trigger if exists trg_cert_audit_no_update on public.certificate_verification_audit_logs;
create trigger trg_cert_audit_no_update
  before update on public.certificate_verification_audit_logs
  for each row execute function private.prevent_certificate_audit_mutation();

drop trigger if exists trg_cert_audit_no_delete on public.certificate_verification_audit_logs;
create trigger trg_cert_audit_no_delete
  before delete on public.certificate_verification_audit_logs
  for each row execute function private.prevent_certificate_audit_mutation();

-- Auto-log initial submission when freelancer inserts a certificate row.
create or replace function private.log_certificate_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.certificate_verification_audit_logs (
    certificate_id, freelancer_user_id, actor_type, previous_status, new_status, reason, evidence_summary
  )
  values (
    new.id,
    new.freelancer_user_id,
    'freelancer_submission',
    null,
    new.verification_status,
    'Certificate submitted for verification review.',
    pg_catalog.jsonb_build_object(
      'submission_number', new.submission_number,
      'mime_type', new.mime_type,
      'file_size_bytes', new.file_size_bytes
    )
  );
  return new;
end;
$$;

drop trigger if exists trg_certificates_log_submission on public.certificates;
create trigger trg_certificates_log_submission
  after insert on public.certificates
  for each row execute function private.log_certificate_submission();

-- ----------------------------------------------------------------------------
-- 12. Revoke default privileges + least-privilege table & column GRANTs
-- ----------------------------------------------------------------------------

revoke all on all functions in schema private from public, anon, authenticated;

revoke all on table public.client_profiles from public, anon, authenticated;
revoke all on table public.freelancer_profiles from public, anon, authenticated;
revoke all on table public.client_projects from public, anon, authenticated;
revoke all on table public.project_freelancer_selections from public, anon, authenticated;
revoke all on table public.project_documents from public, anon, authenticated;
revoke all on table public.certificates from public, anon, authenticated;
revoke all on table public.certificate_public_badges from public, anon, authenticated;
revoke all on table public.certificate_verifications from public, anon, authenticated;
revoke all on table public.certificate_verification_audit_logs from public, anon, authenticated;

-- client_profiles
grant select, insert, update, delete on table public.client_profiles to authenticated;

-- freelancer_profiles (identity_verification_badge omitted from INSERT/UPDATE grants)
grant select, delete on table public.freelancer_profiles to authenticated;
grant insert (
  user_id, display_name, headline, specialization, bio, years_experience,
  skills, education, experience, portfolio_items, hourly_rate_note,
  availability_status, location, is_public
) on table public.freelancer_profiles to authenticated;
grant update (
  display_name, headline, specialization, bio, years_experience,
  skills, education, experience, portfolio_items, hourly_rate_note,
  availability_status, location, is_public
) on table public.freelancer_profiles to authenticated;

-- client_projects
grant select, delete on table public.client_projects to authenticated;
grant insert (
  id, client_user_id, title, description, required_skills, deliverables,
  deadline, budget_note, reference_links, brief_snapshot,
  linked_brief_project_id, status, selected_freelancer_id
) on table public.client_projects to authenticated;
grant update (
  title, description, required_skills, deliverables, deadline,
  budget_note, reference_links, brief_snapshot, linked_brief_project_id,
  status, selected_freelancer_id
) on table public.client_projects to authenticated;

-- project_freelancer_selections
grant select, insert, update, delete on table public.project_freelancer_selections to authenticated;

-- project_documents
grant select, insert, delete on table public.project_documents to authenticated;

-- certificates (status, verified_at, summary, rejection_reason NOT writable by authenticated!)
grant select, delete on table public.certificates to authenticated;
grant insert (
  id, freelancer_user_id, title, issuing_organization, credential_id,
  issue_date, expiry_date, issuer_verification_url, original_filename,
  storage_path, mime_type, file_size_bytes, sha256_hash,
  submission_number, supersedes_certificate_id, is_visible_on_profile
) on table public.certificates to authenticated;
grant update (is_visible_on_profile) on table public.certificates to authenticated;

-- Sanitized badges + verification details + audit trail: SELECT-only for authenticated
grant select on table public.certificate_public_badges to authenticated;
grant select on table public.certificate_verifications to authenticated;
grant select on table public.certificate_verification_audit_logs to authenticated;

-- ----------------------------------------------------------------------------
-- 13. Row Level Security (RLS) on every new table
-- ----------------------------------------------------------------------------

alter table public.client_profiles enable row level security;
alter table public.freelancer_profiles enable row level security;
alter table public.client_projects enable row level security;
alter table public.project_freelancer_selections enable row level security;
alter table public.project_documents enable row level security;
alter table public.certificates enable row level security;
alter table public.certificate_public_badges enable row level security;
alter table public.certificate_verifications enable row level security;
alter table public.certificate_verification_audit_logs enable row level security;

-- client_profiles (owner only; insert requires client role)
drop policy if exists "client_profiles_select_own" on public.client_profiles;
create policy "client_profiles_select_own" on public.client_profiles
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "client_profiles_insert_own" on public.client_profiles;
create policy "client_profiles_insert_own" on public.client_profiles
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "client_profiles_update_own" on public.client_profiles;
create policy "client_profiles_update_own" on public.client_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "client_profiles_delete_own" on public.client_profiles;
create policy "client_profiles_delete_own" on public.client_profiles
  for delete to authenticated using ((select auth.uid()) = user_id);

-- freelancer_profiles (owner full CRUD; other authenticated users see only is_public=true)
drop policy if exists "freelancer_profiles_select_own_or_public" on public.freelancer_profiles;
create policy "freelancer_profiles_select_own_or_public" on public.freelancer_profiles
  for select to authenticated
  using ((select auth.uid()) = user_id or is_public = true);

drop policy if exists "freelancer_profiles_insert_own" on public.freelancer_profiles;
create policy "freelancer_profiles_insert_own" on public.freelancer_profiles
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'freelancer'
    )
  );

drop policy if exists "freelancer_profiles_update_own" on public.freelancer_profiles;
create policy "freelancer_profiles_update_own" on public.freelancer_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "freelancer_profiles_delete_own" on public.freelancer_profiles;
create policy "freelancer_profiles_delete_own" on public.freelancer_profiles
  for delete to authenticated using ((select auth.uid()) = user_id);

-- client_projects (strictly owning client)
drop policy if exists "client_projects_select_own" on public.client_projects;
create policy "client_projects_select_own" on public.client_projects
  for select to authenticated using ((select auth.uid()) = client_user_id);

drop policy if exists "client_projects_insert_own" on public.client_projects;
create policy "client_projects_insert_own" on public.client_projects
  for insert to authenticated
  with check (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'client'
    )
  );

drop policy if exists "client_projects_update_own" on public.client_projects;
create policy "client_projects_update_own" on public.client_projects
  for update to authenticated
  using ((select auth.uid()) = client_user_id)
  with check ((select auth.uid()) = client_user_id);

drop policy if exists "client_projects_delete_own" on public.client_projects;
create policy "client_projects_delete_own" on public.client_projects
  for delete to authenticated using ((select auth.uid()) = client_user_id);

-- project_freelancer_selections (client manages; invited freelancer can read own row)
drop policy if exists "pfs_select_party" on public.project_freelancer_selections;
create policy "pfs_select_party" on public.project_freelancer_selections
  for select to authenticated
  using ((select auth.uid()) = client_user_id or (select auth.uid()) = freelancer_user_id);

drop policy if exists "pfs_insert_client" on public.project_freelancer_selections;
create policy "pfs_insert_client" on public.project_freelancer_selections
  for insert to authenticated
  with check (
    (select auth.uid()) = client_user_id
    and exists (
      select 1 from public.client_projects cp
      where cp.id = project_id and cp.client_user_id = (select auth.uid())
    )
  );

drop policy if exists "pfs_update_client" on public.project_freelancer_selections;
create policy "pfs_update_client" on public.project_freelancer_selections
  for update to authenticated
  using ((select auth.uid()) = client_user_id)
  with check ((select auth.uid()) = client_user_id);

drop policy if exists "pfs_delete_client" on public.project_freelancer_selections;
create policy "pfs_delete_client" on public.project_freelancer_selections
  for delete to authenticated using ((select auth.uid()) = client_user_id);

-- project_documents (strictly owning client)
drop policy if exists "project_documents_select_own" on public.project_documents;
create policy "project_documents_select_own" on public.project_documents
  for select to authenticated using ((select auth.uid()) = owner_user_id);

drop policy if exists "project_documents_insert_own" on public.project_documents;
create policy "project_documents_insert_own" on public.project_documents
  for insert to authenticated
  with check (
    (select auth.uid()) = owner_user_id
    and exists (
      select 1 from public.client_projects cp
      where cp.id = project_id and cp.client_user_id = (select auth.uid())
    )
  );

drop policy if exists "project_documents_delete_own" on public.project_documents;
create policy "project_documents_delete_own" on public.project_documents
  for delete to authenticated using ((select auth.uid()) = owner_user_id);

-- certificates (strictly owning freelancer — clients never read raw certificate rows)
drop policy if exists "certificates_select_own" on public.certificates;
create policy "certificates_select_own" on public.certificates
  for select to authenticated using ((select auth.uid()) = freelancer_user_id);

drop policy if exists "certificates_insert_own" on public.certificates;
create policy "certificates_insert_own" on public.certificates
  for insert to authenticated
  with check (
    (select auth.uid()) = freelancer_user_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.account_role = 'freelancer'
    )
  );

drop policy if exists "certificates_update_own" on public.certificates;
create policy "certificates_update_own" on public.certificates
  for update to authenticated
  using ((select auth.uid()) = freelancer_user_id)
  with check ((select auth.uid()) = freelancer_user_id);

drop policy if exists "certificates_delete_own" on public.certificates;
create policy "certificates_delete_own" on public.certificates
  for delete to authenticated using ((select auth.uid()) = freelancer_user_id);

-- certificate_public_badges (sanitized public badges for authenticated discovery)
drop policy if exists "cert_public_badges_select_authenticated" on public.certificate_public_badges;
create policy "cert_public_badges_select_authenticated" on public.certificate_public_badges
  for select to authenticated
  using (
    (select auth.uid()) = certificate_public_badges.freelancer_user_id
    or exists (
      select 1 from public.freelancer_profiles fp
      where fp.user_id = certificate_public_badges.freelancer_user_id and fp.is_public = true
    )
  );

-- certificate_verifications (strictly owning freelancer, read-only)
drop policy if exists "cert_verifications_select_own" on public.certificate_verifications;
create policy "cert_verifications_select_own" on public.certificate_verifications
  for select to authenticated using ((select auth.uid()) = freelancer_user_id);

-- certificate_verification_audit_logs (strictly owning freelancer, append-only read-only)
drop policy if exists "cert_audit_select_own" on public.certificate_verification_audit_logs;
create policy "cert_audit_select_own" on public.certificate_verification_audit_logs
  for select to authenticated using ((select auth.uid()) = freelancer_user_id);

-- ----------------------------------------------------------------------------
-- 14. Private Supabase Storage buckets + owner-only storage.objects RLS
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('certificates', 'certificates', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg']),
  ('project-documents', 'project-documents', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/markdown'])
on conflict (id) do nothing;

-- certificates bucket: strictly owner folder & owner_id (NO client/public access)
drop policy if exists "certificates_bucket_insert_own" on storage.objects;
create policy "certificates_bucket_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'certificates'
    and (storage.foldername(name))[1] = (select auth.jwt()->>'sub')
  );

drop policy if exists "certificates_bucket_select_own" on storage.objects;
create policy "certificates_bucket_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'certificates'
    and (select auth.jwt()->>'sub') = owner_id
  );

drop policy if exists "certificates_bucket_delete_own" on storage.objects;
create policy "certificates_bucket_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'certificates'
    and (select auth.jwt()->>'sub') = owner_id
  );

-- project-documents bucket: strictly owner folder & owner_id
drop policy if exists "project_docs_bucket_insert_own" on storage.objects;
create policy "project_docs_bucket_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-documents'
    and (storage.foldername(name))[1] = (select auth.jwt()->>'sub')
  );

drop policy if exists "project_docs_bucket_select_own" on storage.objects;
create policy "project_docs_bucket_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-documents'
    and (select auth.jwt()->>'sub') = owner_id
  );

drop policy if exists "project_docs_bucket_delete_own" on storage.objects;
create policy "project_docs_bucket_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-documents'
    and (select auth.jwt()->>'sub') = owner_id
  );
