-- R0 Initial Schema for Ross Tech Club Competition Platform
-- All event-specific records are scoped by event_id for multi-year reuse.

create extension if not exists pgcrypto;
create extension if not exists citext;

-- Enums
create type public.event_status as enum ('draft', 'published', 'archived');
create type public.publication_status as enum ('draft', 'approved', 'archived');
create type public.program_category as enum ('mba', 'one_year_masters', 'other_needs_review');
create type public.role_type as enum ('participant', 'judge', 'organizer');
create type public.team_status as enum ('forming', 'pending_review', 'registered', 'locked', 'withdrawn');
create type public.membership_role as enum ('captain', 'member');
create type public.membership_status as enum ('accepted', 'removed', 'left');
create type public.invitation_status as enum ('pending', 'accepted', 'declined', 'expired', 'revoked');
create type public.invitation_direction as enum ('team_invite', 'join_request');
create type public.sponsor_tier as enum ('technology_partner', 'title', 'gold', 'silver', 'supporting');
create type public.announcement_audience as enum ('public', 'participants', 'registered_teams', 'finalists', 'judges');

-- 1. Events
create table public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  term_label text not null,
  tagline text not null,
  hero_summary text not null,
  timezone text not null default 'America/Detroit',
  registration_open_at timestamptz,
  registration_close_at timestamptz,
  max_registered_participants integer check (max_registered_participants is null or max_registered_participants > 0),
  waitlist_enabled boolean not null default false,
  registration_enabled boolean not null default false,
  prize_copy text not null default 'Thousands of dollars in cash prizes',
  contact_emails text[] not null default array['sikai@umich.edu', 'sajalp@umich.edu', 'rvdiora@umich.edu'],
  maizepages_url text,
  status public.event_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_registration_window_valid check (
    registration_open_at is null
    or registration_close_at is null
    or registration_close_at > registration_open_at
  )
);

-- 2. Milestones (publicly show only publication_status = 'approved')
create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  starts_at timestamptz,
  ends_at timestamptz,
  display_label text not null,
  location text,
  external_url text,
  sort_order integer not null default 0,
  publication_status public.publication_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_milestones_event_pub on public.milestones (event_id, publication_status, sort_order);

-- 3. Sponsors (status-controlled; no financial/invoice data stored here)
create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  tier public.sponsor_tier not null,
  recognition_copy text not null,
  website_url text,
  logo_asset_path text,
  sort_order integer not null default 0,
  publication_status public.publication_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_sponsors_event_pub on public.sponsors (event_id, publication_status, sort_order);

-- 4. Profiles (linked 1:1 with auth.users; never stores passwords, student IDs, or resumes)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email citext not null unique,
  full_name text not null default '',
  -- Verified @umich.edu email does not establish Ross enrollment; students declare degree program during onboarding.
  program_category public.program_category,
  program_detail text,
  bio text,
  skills text[] not null default '{}',
  interests text[] not null default '{}',
  discoverable_opt_in boolean not null default false,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_bio_length check (bio is null or char_length(bio) <= 500)
);

-- 5. Announcements
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null,
  body text not null,
  audience public.announcement_audience not null default 'public',
  publication_status public.publication_status not null default 'draft',
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_announcements_event_pub on public.announcements (event_id, publication_status, audience);

-- 6. Scoped role assignments (never trust client-provided role; organizers require TOTP MFA)
create table public.role_assignments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.role_type not null,
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (event_id, user_id, role)
);

create index idx_role_assignments_user_event on public.role_assignments (user_id, event_id) where revoked_at is null;

-- Prevent a user from being both an active participant and an active judge in the same event.
create or replace function public.enforce_no_participant_judge_conflict()
returns trigger
language plpgsql
as $$
begin
  if new.revoked_at is null and new.role in ('participant', 'judge') then
    if exists (
      select 1
      from public.role_assignments ra
      where ra.event_id = new.event_id
        and ra.user_id = new.user_id
        and ra.revoked_at is null
        and ra.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
        and ra.role in ('participant', 'judge')
        and ra.role <> new.role
    ) then
      raise exception 'A user cannot hold both participant and judge roles in the same event';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_no_participant_judge_conflict
before insert or update on public.role_assignments
for each row execute function public.enforce_no_participant_judge_conflict();

-- 7. Organizer-issued judge invitations (required for non-@umich.edu external judge auth)
create table public.judge_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  email citext not null,
  invited_by uuid not null references public.profiles(id) on delete restrict,
  status public.invitation_status not null default 'pending',
  expires_at timestamptz not null,
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint judge_invitations_expiry_future check (expires_at > created_at)
);

create unique index idx_judge_invitations_active_email
  on public.judge_invitations (event_id, email)
  where status = 'pending';

-- 8. Agreements & acceptances (versioned participation / privacy / IP notices)
create table public.agreements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  version text not null,
  title text not null,
  body_markdown text not null,
  is_binding boolean not null default false,
  publication_status public.publication_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, version)
);

create table public.agreement_acceptances (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  agreement_id uuid not null references public.agreements(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete cascade,
  accepted_at timestamptz not null default now(),
  unique (agreement_id, user_id)
);

-- 9. Teams (stable non-identifying team_number assigned upon registration)
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  team_number integer check (team_number is null or team_number > 0),
  name text not null,
  status public.team_status not null default 'forming',
  is_discoverable boolean not null default false,
  roles_sought text,
  description text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  registered_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, team_number),
  constraint teams_description_length check (description is null or char_length(description) <= 500)
);

create index idx_teams_event_status on public.teams (event_id, status);

-- 10. Team memberships (enforces <= 4 accepted members per team and <= 1 accepted team per user per event)
create table public.team_memberships (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  member_role public.membership_role not null default 'member',
  status public.membership_status not null default 'accepted',
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A user can be an accepted member of at most one team per event.
create unique index idx_one_accepted_team_per_user_per_event
  on public.team_memberships (event_id, user_id)
  where status = 'accepted';

-- Each team has at most one active captain.
create unique index idx_one_captain_per_team
  on public.team_memberships (team_id)
  where status = 'accepted' and member_role = 'captain';

create index idx_team_memberships_team_status on public.team_memberships (team_id, status);

-- Transactional team capacity (max 4 accepted members) and event consistency guard.
create or replace function public.enforce_team_membership_invariants()
returns trigger
language plpgsql
as $$
declare
  v_team_event_id uuid;
  v_accepted_count integer;
begin
  select t.event_id
    into v_team_event_id
    from public.teams t
   where t.id = new.team_id
   for update;

  if v_team_event_id is null then
    raise exception 'Team % does not exist', new.team_id;
  end if;

  if v_team_event_id <> new.event_id then
    raise exception 'Membership event_id must match team event_id';
  end if;

  if new.status = 'accepted' then
    select count(*)
      into v_accepted_count
      from public.team_memberships tm
     where tm.team_id = new.team_id
       and tm.status = 'accepted'
       and tm.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

    if v_accepted_count >= 4 then
      raise exception 'Team % already has the maximum of 4 accepted members', new.team_id;
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_team_membership_invariants
before insert or update on public.team_memberships
for each row execute function public.enforce_team_membership_invariants();

-- 11. Team invitations and join requests (pending invitations do not reserve seats indefinitely)
create table public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  direction public.invitation_direction not null,
  invitee_email citext not null,
  invitee_user_id uuid references public.profiles(id) on delete set null,
  initiated_by uuid not null references public.profiles(id) on delete restrict,
  status public.invitation_status not null default 'pending',
  expires_at timestamptz not null,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint team_invitations_expiry_future check (expires_at > created_at)
);

create unique index idx_team_invitations_pending_unique
  on public.team_invitations (team_id, invitee_email)
  where status = 'pending';

-- 12. Append-only audit log for high-value actions
-- Retain event_id and actor_user_id as immutable UUIDs without ON DELETE SET NULL FKs
-- so append-only immutability never blocks account or event deletion/retention workflows.
create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid,
  actor_user_id uuid,
  action text not null,
  target_type text not null,
  target_id uuid,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_audit_events_event_created on public.audit_events (event_id, created_at desc);

create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_events is append-only; updates and deletes are prohibited';
end;
$$;

create trigger trg_audit_events_append_only
before update or delete on public.audit_events
for each row execute function public.prevent_audit_mutation();

-- Shared updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_events_updated_at before update on public.events for each row execute function public.set_updated_at();
create trigger trg_milestones_updated_at before update on public.milestones for each row execute function public.set_updated_at();
create trigger trg_sponsors_updated_at before update on public.sponsors for each row execute function public.set_updated_at();
create trigger trg_profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger trg_announcements_updated_at before update on public.announcements for each row execute function public.set_updated_at();
create trigger trg_teams_updated_at before update on public.teams for each row execute function public.set_updated_at();
create trigger trg_team_memberships_updated_at before update on public.team_memberships for each row execute function public.set_updated_at();

-- Supabase Auth Before User Created hook:
-- Enforces registration_enabled, exact @umich.edu domain, and organizer-issued judge_invitations
-- at the GoTrue Auth layer so direct calls using the public anon key cannot bypass /api/auth/request-otp.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_domain text;
  v_registration_open boolean;
  v_has_judge_invite boolean;
begin
  v_email := lower(trim(coalesce(event -> 'user' ->> 'email', '')));
  if v_email = '' or position('@' in v_email) = 0 then
    return jsonb_build_object(
      'error',
      jsonb_build_object('http_code', 400, 'message', 'A valid email address is required.')
    );
  end if;

  v_domain := split_part(v_email, '@', 2);

  select exists (
    select 1
    from public.events e
    where e.status = 'published'
      and e.registration_enabled = true
  ) into v_registration_open;

  if v_domain = 'umich.edu' and v_registration_open then
    return '{}'::jsonb;
  end if;

  select exists (
    select 1
    from public.judge_invitations ji
    where lower(ji.email::text) = v_email
      and ji.status = 'pending'
      and ji.expires_at > now()
  ) into v_has_judge_invite;

  if v_has_judge_invite then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error',
    jsonb_build_object(
      'http_code', 403,
      'message', 'Sign-up is not available for this email address.'
    )
  );
end;
$$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    execute 'grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin';
    execute 'revoke execute on function public.hook_before_user_created(jsonb) from authenticated, anon, public';
  end if;
end $$;

-- Atomically claims a pending, unexpired judge invitation and grants/reactivates the judge role
-- in a single transaction so partial failures cannot strand an accepted invitation without a role.
create or replace function public.accept_judge_invitation(
  p_event_id uuid,
  p_user_id uuid,
  p_email text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite_id uuid;
  v_now timestamptz := now();
begin
  update public.judge_invitations
     set status = 'accepted',
         accepted_by = p_user_id,
         accepted_at = v_now
   where event_id = p_event_id
     and lower(email::text) = lower(trim(p_email))
     and status = 'pending'
     and expires_at > v_now
  returning id into v_invite_id;

  if v_invite_id is null then
    return false;
  end if;

  insert into public.role_assignments (event_id, user_id, role, granted_at, revoked_at)
  values (p_event_id, p_user_id, 'judge', v_now, null)
  on conflict (event_id, user_id, role)
  do update set granted_at = v_now, revoked_at = null;

  return true;
end;
$$;

revoke execute on function public.accept_judge_invitation(uuid, uuid, text) from authenticated, anon, public;
