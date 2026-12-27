-- P0.3 team discovery and registration.
-- Every participant team mutation goes through a SECURITY DEFINER function that takes a
-- per-event advisory lock, so membership, cutoff and capacity checks are transactional.

alter table public.teams add column waitlisted_at timestamptz;
alter table public.events add column last_team_number integer not null default 0;
-- Invitations sent from the team finder keep the invitee's address private from the captain.
alter table public.team_invitations add column via_directory boolean not null default false;

-- An address the captain typed never conflicts with one the captain cannot see.
drop index public.idx_team_invitations_pending_unique;
create unique index idx_team_invitations_pending_unique
  on public.team_invitations (team_id, invitee_email, ((direction = 'team_invite' and not via_directory)))
  where status = 'pending';

-- Team-finder publication choices. The opt-in itself is profiles.discoverable_opt_in.
create table public.directory_listings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  show_bio boolean not null default false,
  show_skills boolean not null default false,
  availability text,
  updated_at timestamptz not null default now(),
  constraint directory_listings_availability_length check (availability is null or char_length(availability) <= 200)
);

alter table public.directory_listings enable row level security;
alter table public.directory_listings force row level security;

create policy directory_listings_self_select
  on public.directory_listings for select
  to authenticated
  using (user_id = auth.uid());

-- Students never read other students' profile rows or invitation rows directly (they carry
-- email addresses and unpublished fields); get_team_directory / get_team_workspace redact them.
drop policy if exists profiles_participant_read_discoverable on public.profiles;

drop policy team_invitations_relevant_read on public.team_invitations;
create policy team_invitations_invitee_read
  on public.team_invitations for select
  to authenticated
  using (
    direction = 'team_invite'
    and (
      invitee_user_id = auth.uid()
      or lower(invitee_email::text) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- SECURITY INVOKER so that current_user distinguishes a direct API update from the
-- definer functions below.
create or replace function public.enforce_captain_team_update_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('anon', 'authenticated') or public.is_mfa_organizer(old.event_id) then
    return new;
  end if;

  if new.event_id is distinct from old.event_id
     or new.team_number is distinct from old.team_number
     or new.status is distinct from old.status
     or new.created_by is distinct from old.created_by
     or new.registered_at is distinct from old.registered_at
     or new.locked_at is distinct from old.locked_at
     or new.waitlisted_at is distinct from old.waitlisted_at then
    raise exception 'Captains may only update team name, discovery flag, roles_sought, and description';
  end if;

  return new;
end;
$$;

create or replace function public.enforce_stable_team_number()
returns trigger
language plpgsql
as $$
begin
  if old.team_number is not null and new.team_number is distinct from old.team_number then
    raise exception 'Team numbers are permanent once assigned';
  end if;
  return new;
end;
$$;

create trigger trg_teams_stable_number
before update on public.teams
for each row execute function public.enforce_stable_team_number();

-- A registered or locked team always has a number and exactly four accepted members.
create or replace function public.enforce_no_phantom_registered_team()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team_id uuid;
begin
  if tg_table_name = 'teams' then
    v_team_id := new.id;
  else
    v_team_id := new.team_id;
  end if;

  if exists (
    select 1 from public.teams t
     where t.id = v_team_id
       and t.status in ('registered', 'locked')
       and (
         t.team_number is null
         or (select count(*) from public.team_memberships m
              where m.team_id = t.id and m.status = 'accepted') <> 4
       )
  ) then
    raise exception 'A registered team must have a team number and exactly 4 accepted members';
  end if;
  return null;
end;
$$;

create constraint trigger trg_teams_no_phantom
after insert or update on public.teams
deferrable initially deferred
for each row execute function public.enforce_no_phantom_registered_team();

create constraint trigger trg_memberships_no_phantom
after insert or update on public.team_memberships
deferrable initially deferred
for each row execute function public.enforce_no_phantom_registered_team();

create or replace function public.clear_stale_waitlist()
returns trigger
language plpgsql
as $$
begin
  if new.status <> 'pending_review' then
    new.waitlisted_at := null;
  end if;
  return new;
end;
$$;

create trigger trg_teams_clear_waitlist
before update on public.teams
for each row execute function public.clear_stale_waitlist();

-- A withdrawn team whose members have all moved on has nobody to reinstate.
create or replace function public.prevent_empty_team_reinstatement()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'withdrawn' and new.status <> 'withdrawn' and not exists (
    select 1 from public.team_memberships where team_id = new.id and status = 'accepted'
  ) then
    raise exception 'no_members_to_reinstate';
  end if;
  return new;
end;
$$;

create trigger trg_teams_prevent_empty_reinstatement
before update on public.teams
for each row execute function public.prevent_empty_team_reinstatement();

-- Withdrawing by any path closes the team's invitations and join requests for good.
create or replace function public.revoke_invitations_of_withdrawn_team()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update public.team_invitations set status = 'revoked', responded_at = now()
   where team_id = new.id and status = 'pending';
  return null;
end;
$$;

create trigger trg_teams_revoke_invitations
after update on public.teams
for each row
when (new.status = 'withdrawn' and old.status <> 'withdrawn')
execute function public.revoke_invitations_of_withdrawn_team();

-- A student cannot change their program once their team has requested registration.
create or replace function public.enforce_program_frozen_for_submitted_team()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated'
     and new.program_category is distinct from old.program_category
     and exists (
       select 1
         from public.team_memberships m
         join public.teams t on t.id = m.team_id
        where m.user_id = old.id
          and m.status = 'accepted'
          and t.status in ('pending_review', 'registered', 'locked')
     ) then
    raise exception 'Your degree program cannot change after your team has requested registration. Contact the organizers.';
  end if;
  return new;
end;
$$;

create trigger trg_profiles_program_frozen
before update on public.profiles
for each row execute function public.enforce_program_frozen_for_submitted_team();

---------------------------------------------------------------------------------------------
-- Internal helpers (not callable through the API)
---------------------------------------------------------------------------------------------

create or replace function public.tr_lock_event(p_event_id uuid)
returns void
language plpgsql
as $$
begin
  -- The same row organizer_set_team_status locks, so decisions from either path serialize.
  perform 1 from public.events where id = p_event_id for no key update;
end;
$$;

create or replace function public.tr_require_participant(p_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_active_event_role(p_event_id, 'participant') then
    raise exception 'Only verified competition participants can use team features.';
  end if;
  return auth.uid();
end;
$$;

create or replace function public.tr_require_organizer(p_event_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_event_id is null or not public.is_mfa_organizer(p_event_id) then
    raise exception 'Organizer access with authenticator-app MFA is required.';
  end if;
  return auth.uid();
end;
$$;

create or replace function public.tr_require_reason(p_reason text)
returns text
language plpgsql
as $$
begin
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required and will be logged.';
  end if;
  return trim(p_reason);
end;
$$;

create or replace function public.tr_changes_closed(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.events e
     where e.id = p_event_id
       and e.status = 'published'
       and (e.registration_close_at is null or now() <= e.registration_close_at)
  );
$$;

create or replace function public.tr_require_changes_open(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.tr_changes_closed(p_event_id) then
    raise exception 'Registration deadline has passed.';
  end if;
end;
$$;

create or replace function public.tr_member_count(p_team_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer from public.team_memberships
   where team_id = p_team_id and status = 'accepted';
$$;

create or replace function public.tr_binding_agreement(p_event_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.agreements
   where event_id = p_event_id and publication_status = 'approved' and is_binding
   order by published_at desc nulls last, created_at desc
   limit 1;
$$;

create or replace function public.tr_capacity_exceeded(p_event_id uuid, p_adding integer)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select (
      select count(*) from public.team_memberships m
        join public.teams t on t.id = m.team_id
       where t.event_id = e.id and t.status in ('registered', 'locked') and m.status = 'accepted'
    ) + p_adding > e.max_registered_participants
      from public.events e
     where e.id = p_event_id
  ), false);
$$;

-- Reason strings mirror evaluateTeamRegistrationEligibility in src/lib/domain/eligibility.ts.
-- p_stage: 'request' (captain), 'approve' (organizer review) or 'override' (organizer exception).
create or replace function public.tr_blockers(p_team_id uuid, p_stage text)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_event public.events;
  v_agreement uuid;
  v_total integer;
  v_mba integer;
  v_masters integer;
  v_other integer;
  v_undeclared integer;
  v_unsigned integer;
  v_inactive integer;
  v_reasons text[] := '{}';
begin
  select e.* into v_event
    from public.events e join public.teams t on t.event_id = e.id
   where t.id = p_team_id;
  v_agreement := public.tr_binding_agreement(v_event.id);

  select count(*),
         count(*) filter (where p.program_category = 'mba'),
         count(*) filter (where p.program_category = 'one_year_masters'),
         count(*) filter (where p.program_category = 'other_needs_review'),
         count(*) filter (where p.program_category is null),
         count(*) filter (where not exists (
           select 1 from public.agreement_acceptances a
            where a.agreement_id = v_agreement and a.user_id = m.user_id)),
         count(*) filter (where not exists (
           select 1 from public.role_assignments r
            where r.event_id = v_event.id and r.user_id = m.user_id
              and r.role = 'participant' and r.revoked_at is null))
    into v_total, v_mba, v_masters, v_other, v_undeclared, v_unsigned, v_inactive
    from public.team_memberships m
    join public.profiles p on p.id = m.user_id
   where m.team_id = p_team_id and m.status = 'accepted';

  if p_stage = 'request' then
    if v_event.status <> 'published' or not v_event.registration_enabled
       or (v_event.registration_open_at is not null and now() < v_event.registration_open_at) then
      v_reasons := v_reasons || 'Competition registration is not currently open.'::text;
    end if;
    if v_event.registration_close_at is not null and now() > v_event.registration_close_at then
      v_reasons := v_reasons || 'Registration deadline has passed.'::text;
    end if;
  end if;
  if p_stage <> 'override' and public.tr_capacity_exceeded(v_event.id, v_total) then
    v_reasons := v_reasons || 'Registration capacity has been reached.'::text;
  end if;
  if v_total <> 4 then
    v_reasons := v_reasons || format('Teams must have exactly 4 accepted members (currently %s).', v_total);
  end if;
  if v_unsigned > 0 then
    v_reasons := v_reasons || 'All team members must accept the approved participation agreement.'::text;
  end if;
  if v_undeclared > 0 then
    v_reasons := v_reasons || 'All team members must declare their degree program before registering.'::text;
  end if;
  if v_inactive > 0 then
    v_reasons := v_reasons || 'All team members must be active participants.'::text;
  end if;
  if p_stage <> 'override' then
    if v_other > 0 then
      v_reasons := v_reasons || 'One or more members require organizer eligibility review.'::text;
    end if;
    if v_masters > 0 and v_mba < 2 then
      v_reasons := v_reasons || 'Teams with one-year master''s students must include at least 2 MBA members.'::text;
    end if;
  end if;
  return v_reasons;
end;
$$;

create or replace function public.tr_audit(
  p_event_id uuid, p_action text, p_team_id uuid, p_reason text default null, p_metadata jsonb default '{}'
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason, metadata)
  values (p_event_id, auth.uid(), p_action, 'team', p_team_id, p_reason, p_metadata);
$$;

-- Returns the caller's team after checking captaincy. Takes the event lock.
create or replace function public.tr_captain_team(p_team_id uuid)
returns public.teams
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams;
begin
  select * into v_team from public.teams where id = p_team_id;
  perform public.tr_require_participant(v_team.event_id);
  perform public.tr_lock_event(v_team.event_id);
  select * into v_team from public.teams where id = p_team_id;
  if not public.is_team_captain(p_team_id) then
    raise exception 'Only the team captain can do that.';
  end if;
  return v_team;
end;
$$;

-- organizer_set_team_status keeps the members of a withdrawn team so it can be reinstated,
-- but they no longer count as being on a team.
create or replace function public.tr_on_team(p_event_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.team_memberships m join public.teams t on t.id = m.team_id
     where m.event_id = p_event_id and m.user_id = p_user_id and m.status = 'accepted'
       and t.status <> 'withdrawn'
  );
$$;

create or replace function public.tr_leave_withdrawn_team(p_event_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team_id uuid;
  v_role public.membership_role;
begin
  select m.team_id, m.member_role into v_team_id, v_role
    from public.team_memberships m join public.teams t on t.id = m.team_id
   where m.event_id = p_event_id and m.user_id = p_user_id and m.status = 'accepted'
     and t.status = 'withdrawn';
  if v_team_id is null then
    return;
  end if;
  update public.team_memberships set status = 'left'
   where team_id = v_team_id and user_id = p_user_id and status = 'accepted';
  if v_role = 'captain' then
    update public.team_memberships set member_role = 'captain'
     where id = (select id from public.team_memberships
                  where team_id = v_team_id and status = 'accepted'
                  order by joined_at, user_id limit 1);
  end if;
end;
$$;

create or replace function public.tr_add_member(p_team public.teams, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_team.status <> 'forming' then
    raise exception 'This team is no longer accepting members.';
  end if;
  if public.tr_on_team(p_team.event_id, p_user_id) then
    raise exception 'A participant cannot be an accepted member of more than one team.';
  end if;
  if public.tr_member_count(p_team.id) >= 4 then
    raise exception 'This team is already full (4 of 4 members).';
  end if;
  perform public.tr_leave_withdrawn_team(p_team.event_id, p_user_id);
  insert into public.team_memberships (event_id, team_id, user_id)
  values (p_team.event_id, p_team.id, p_user_id);
  update public.team_invitations
     set status = 'revoked', responded_at = now()
   where event_id = p_team.event_id and status = 'pending'
     and ((direction = 'join_request' and initiated_by = p_user_id)
       or (team_id = p_team.id
         and (invitee_user_id = p_user_id
           or invitee_email = (select email from public.profiles where id = p_user_id))));
end;
$$;

create or replace function public.tr_close_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.team_memberships set status = 'left' where team_id = p_team_id and status = 'accepted';
  update public.team_invitations set status = 'revoked', responded_at = now()
   where team_id = p_team_id and status = 'pending';
  update public.teams
     set status = 'withdrawn', is_discoverable = false, waitlisted_at = null
   where id = p_team_id;
end;
$$;

create or replace function public.tr_register(p_team_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams;
  v_number integer;
begin
  select * into v_team from public.teams where id = p_team_id;
  v_number := v_team.team_number;
  if v_number is null then
    update public.events e
       set last_team_number = greatest(
             e.last_team_number,
             coalesce((select max(t.team_number) from public.teams t where t.event_id = e.id), 0)
           ) + 1
     where e.id = v_team.event_id
    returning last_team_number into v_number;
  end if;
  update public.teams
     set status = 'registered', team_number = v_number, registered_at = now(),
         waitlisted_at = null, is_discoverable = false
   where id = p_team_id;
  update public.team_invitations set status = 'revoked', responded_at = now()
   where team_id = p_team_id and status = 'pending';
  return v_number;
end;
$$;

---------------------------------------------------------------------------------------------
-- Participant actions
---------------------------------------------------------------------------------------------

create or replace function public.set_directory_listing(
  p_event_id uuid, p_opt_in boolean,
  p_show_bio boolean default false, p_show_skills boolean default false, p_availability text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public.tr_require_participant(p_event_id);
begin
  if p_opt_in and not exists (
    select 1 from public.profiles
     where id = v_uid and trim(full_name) <> '' and program_category is not null
  ) then
    raise exception 'Add your name and degree program to your profile before joining the team finder.';
  end if;
  update public.profiles set discoverable_opt_in = p_opt_in where id = v_uid;
  insert into public.directory_listings (user_id, show_bio, show_skills, availability)
  values (v_uid, p_show_bio, p_show_skills, nullif(trim(p_availability), ''))
  on conflict (user_id) do update
    set show_bio = excluded.show_bio, show_skills = excluded.show_skills,
        availability = excluded.availability, updated_at = now();
end;
$$;

create or replace function public.create_team(p_event_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := public.tr_require_participant(p_event_id);
  v_team_id uuid;
begin
  perform public.tr_lock_event(p_event_id);
  perform public.tr_require_changes_open(p_event_id);
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'Team name must be between 1 and 80 characters.';
  end if;
  if public.tr_on_team(p_event_id, v_uid) then
    raise exception 'A participant cannot be an accepted member of more than one team.';
  end if;
  perform public.tr_leave_withdrawn_team(p_event_id, v_uid);
  insert into public.teams (event_id, name, created_by)
  values (p_event_id, trim(p_name), v_uid)
  returning id into v_team_id;
  insert into public.team_memberships (event_id, team_id, user_id, member_role)
  values (p_event_id, v_team_id, v_uid, 'captain');
  update public.team_invitations set status = 'revoked', responded_at = now()
   where event_id = p_event_id and status = 'pending' and direction = 'join_request' and initiated_by = v_uid;
  return v_team_id;
end;
$$;

create or replace function public.update_team_listing(
  p_team_id uuid, p_name text, p_discoverable boolean, p_roles_sought text, p_description text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_captain_team(p_team_id);
begin
  if v_team.status <> 'forming' then
    raise exception 'Only a forming team can edit its listing.';
  end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'Team name must be between 1 and 80 characters.';
  end if;
  if char_length(coalesce(p_roles_sought, '')) > 200 or char_length(coalesce(p_description, '')) > 500 then
    raise exception 'Roles sought is limited to 200 characters and the description to 500.';
  end if;
  update public.teams
     set name = trim(p_name), is_discoverable = p_discoverable,
         roles_sought = nullif(trim(p_roles_sought), ''), description = nullif(trim(p_description), '')
   where id = p_team_id;
end;
$$;

-- Invite by email (any @umich.edu address; only its verified owner can accept) or by the
-- user id of a student listed in the team finder (whose email is never revealed).
create or replace function public.invite_to_team(
  p_team_id uuid, p_email text default null, p_user_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_captain_team(p_team_id);
  v_email text := lower(trim(coalesce(p_email, '')));
  v_invitee uuid;
begin
  perform public.tr_require_changes_open(v_team.event_id);
  if v_team.status <> 'forming' then
    raise exception 'Only a forming team can invite members.';
  end if;
  if public.tr_member_count(p_team_id) >= 4 then
    raise exception 'This team is already full (4 of 4 members).';
  end if;
  if p_user_id is not null then
    select id, lower(email::text) into v_invitee, v_email
      from public.profiles where id = p_user_id and discoverable_opt_in;
    if v_invitee is null then
      raise exception 'That student is no longer listed in the team finder.';
    end if;
  else
    if v_email !~ '^[^@[:space:]]+@umich\.edu$' then
      raise exception 'Enter a student''s @umich.edu email address.';
    end if;
    select id into v_invitee from public.profiles where email = v_email::citext;
  end if;
  if exists (select 1 from public.team_memberships
              where team_id = p_team_id and user_id = v_invitee and status = 'accepted') then
    raise exception 'That student is already on your team.';
  end if;
  update public.team_invitations set status = 'expired'
   where team_id = p_team_id and invitee_email = v_email::citext and status = 'pending' and expires_at <= now();
  if exists (select 1 from public.team_invitations
              where team_id = p_team_id and invitee_email = v_email::citext and status = 'pending'
                and (direction = 'team_invite' and not via_directory) = (p_user_id is null)) then
    raise exception 'There is already a pending invitation or join request for that student.';
  end if;
  insert into public.team_invitations
    (event_id, team_id, direction, invitee_email, invitee_user_id, initiated_by, expires_at, via_directory)
  values
    (v_team.event_id, p_team_id, 'team_invite', v_email, v_invitee, auth.uid(), now() + interval '7 days',
     p_user_id is not null);
end;
$$;

create or replace function public.request_to_join(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams;
  v_uid uuid;
  v_email citext;
begin
  select * into v_team from public.teams where id = p_team_id;
  v_uid := public.tr_require_participant(v_team.event_id);
  perform public.tr_lock_event(v_team.event_id);
  select * into v_team from public.teams where id = p_team_id;
  perform public.tr_require_changes_open(v_team.event_id);
  if v_team.status <> 'forming' or not v_team.is_discoverable then
    raise exception 'This team is not accepting join requests.';
  end if;
  if public.tr_member_count(p_team_id) >= 4 then
    raise exception 'This team is already full (4 of 4 members).';
  end if;
  if public.tr_on_team(v_team.event_id, v_uid) then
    raise exception 'A participant cannot be an accepted member of more than one team.';
  end if;
  select email into v_email from public.profiles where id = v_uid;
  update public.team_invitations set status = 'expired'
   where team_id = p_team_id and invitee_email = v_email and status = 'pending' and expires_at <= now();
  if exists (select 1 from public.team_invitations
              where team_id = p_team_id and invitee_email = v_email and status = 'pending') then
    raise exception 'You already have a pending invitation or join request with this team.';
  end if;
  insert into public.team_invitations
    (event_id, team_id, direction, invitee_email, invitee_user_id, initiated_by, expires_at)
  values
    (v_team.event_id, p_team_id, 'join_request', v_email, v_uid, v_uid, now() + interval '7 days');
end;
$$;

-- The invitee answers a team invitation; the captain answers a join request.
create or replace function public.respond_to_invitation(p_invitation_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.team_invitations;
  v_team public.teams;
  v_uid uuid;
begin
  select * into v_inv from public.team_invitations where id = p_invitation_id;
  v_uid := public.tr_require_participant(v_inv.event_id);
  perform public.tr_lock_event(v_inv.event_id);
  select * into v_inv from public.team_invitations where id = p_invitation_id;
  select * into v_team from public.teams where id = v_inv.team_id;

  if v_inv.direction = 'team_invite' then
    if not exists (select 1 from public.profiles
                    where id = v_uid and (id = v_inv.invitee_user_id or email = v_inv.invitee_email)) then
      raise exception 'This invitation is not addressed to you.';
    end if;
  elsif not public.is_team_captain(v_inv.team_id) then
    raise exception 'Only the team captain can do that.';
  end if;
  if v_inv.status <> 'pending' or v_inv.expires_at <= now() then
    raise exception 'This invitation is no longer pending.';
  end if;

  if p_accept then
    perform public.tr_require_changes_open(v_inv.event_id);
    if v_inv.direction = 'join_request' and not exists (
      select 1 from public.role_assignments
       where event_id = v_inv.event_id and user_id = v_inv.initiated_by
         and role = 'participant' and revoked_at is null
    ) then
      raise exception 'That student is no longer a verified participant.';
    end if;
    perform public.tr_add_member(
      v_team, case when v_inv.direction = 'team_invite' then v_uid else v_inv.initiated_by end);
  end if;
  update public.team_invitations
     set status = case when p_accept then 'accepted' else 'declined' end::public.invitation_status,
         responded_at = now(),
         invitee_user_id = case when v_inv.direction = 'team_invite' then v_uid else invitee_user_id end
   where id = p_invitation_id;
end;
$$;

-- The captain cancels an invitation; the requester cancels their own join request.
create or replace function public.cancel_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.team_invitations;
  v_uid uuid;
begin
  select * into v_inv from public.team_invitations where id = p_invitation_id;
  v_uid := public.tr_require_participant(v_inv.event_id);
  perform public.tr_lock_event(v_inv.event_id);
  if not (
    (v_inv.direction = 'team_invite' and public.is_team_captain(v_inv.team_id))
    or (v_inv.direction = 'join_request' and v_inv.initiated_by = v_uid)
  ) then
    raise exception 'You cannot cancel this invitation.';
  end if;
  update public.team_invitations set status = 'revoked', responded_at = now()
   where id = p_invitation_id and status = 'pending';
end;
$$;

create or replace function public.leave_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams;
  v_uid uuid;
begin
  select * into v_team from public.teams where id = p_team_id;
  v_uid := public.tr_require_participant(v_team.event_id);
  perform public.tr_lock_event(v_team.event_id);
  select * into v_team from public.teams where id = p_team_id;
  perform public.tr_require_changes_open(v_team.event_id);
  if not public.is_accepted_team_member(p_team_id) then
    raise exception 'You are not on this team.';
  end if;
  if v_team.status <> 'forming' then
    raise exception 'You can only leave a forming team. Ask your captain to cancel the registration request, or contact the organizers.';
  end if;
  if public.is_team_captain(p_team_id) then
    if public.tr_member_count(p_team_id) > 1 then
      raise exception 'Transfer captaincy to a teammate before leaving.';
    end if;
    perform public.tr_close_team(p_team_id);
  else
    update public.team_memberships set status = 'left'
     where team_id = p_team_id and user_id = v_uid and status = 'accepted';
  end if;
end;
$$;

create or replace function public.remove_member(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_captain_team(p_team_id);
begin
  perform public.tr_require_changes_open(v_team.event_id);
  if v_team.status <> 'forming' then
    raise exception 'Members can only be removed before registration is finalized.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Use "Leave team" to remove yourself.';
  end if;
  update public.team_memberships set status = 'removed'
   where team_id = p_team_id and user_id = p_user_id and status = 'accepted';
  if not found then
    raise exception 'That student is not on your team.';
  end if;
end;
$$;

create or replace function public.tr_set_captain(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.team_memberships
                  where team_id = p_team_id and user_id = p_user_id and status = 'accepted') then
    raise exception 'Captaincy can only go to a current team member.';
  end if;
  update public.team_memberships set member_role = 'member'
   where team_id = p_team_id and status = 'accepted' and member_role = 'captain';
  update public.team_memberships set member_role = 'captain'
   where team_id = p_team_id and status = 'accepted' and user_id = p_user_id;
end;
$$;

create or replace function public.transfer_captaincy(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_captain_team(p_team_id);
begin
  if v_team.status in ('locked', 'withdrawn') then
    raise exception 'Contact the organizers to change the captain of this team.';
  end if;
  perform public.tr_set_captain(p_team_id, p_user_id);
  perform public.tr_audit(v_team.event_id, 'team.captain_transferred', p_team_id, null,
    jsonb_build_object('new_captain', p_user_id));
end;
$$;

-- Returns 'pending_review' or 'waitlisted'.
create or replace function public.request_registration(p_team_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_captain_team(p_team_id);
  v_blockers text[];
  v_waitlist boolean;
  v_full constant text := 'Registration capacity has been reached.';
begin
  if v_team.status <> 'forming' then
    raise exception 'Only a forming team can request registration.';
  end if;
  v_blockers := public.tr_blockers(p_team_id, 'request');
  select waitlist_enabled into v_waitlist from public.events where id = v_team.event_id;
  v_waitlist := v_waitlist and v_full = any (v_blockers);
  if v_waitlist then
    v_blockers := array_remove(v_blockers, v_full);
  end if;
  if cardinality(v_blockers) > 0 then
    raise exception '%', array_to_string(v_blockers, ' ');
  end if;
  update public.teams
     set status = 'pending_review', is_discoverable = false,
         waitlisted_at = case when v_waitlist then now() end
   where id = p_team_id;
  update public.team_invitations set status = 'revoked', responded_at = now()
   where team_id = p_team_id and status = 'pending';
  perform public.tr_audit(v_team.event_id, 'team.registration_requested', p_team_id, null,
    jsonb_build_object('waitlisted', v_waitlist));
  return case when v_waitlist then 'waitlisted' else 'pending_review' end;
end;
$$;

create or replace function public.cancel_registration_request(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_captain_team(p_team_id);
begin
  perform public.tr_require_changes_open(v_team.event_id);
  if v_team.status <> 'pending_review' then
    raise exception 'There is no pending registration request to cancel.';
  end if;
  update public.teams set status = 'forming', waitlisted_at = null where id = p_team_id;
  perform public.tr_audit(v_team.event_id, 'team.registration_request_cancelled', p_team_id);
end;
$$;

create or replace function public.withdraw_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_captain_team(p_team_id);
begin
  perform public.tr_require_changes_open(v_team.event_id);
  if v_team.status not in ('forming', 'pending_review') then
    raise exception 'A registered team can only be withdrawn by the organizers.';
  end if;
  perform public.tr_close_team(p_team_id);
  perform public.tr_audit(v_team.event_id, 'team.withdrawn', p_team_id);
end;
$$;

---------------------------------------------------------------------------------------------
-- Participant reads (redacted)
---------------------------------------------------------------------------------------------

create or replace function public.get_team_directory(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := public.tr_require_participant(p_event_id);
begin
  return jsonb_build_object(
    'students', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'userId', p.id,
        'name', p.full_name,
        'program', p.program_category,
        -- The profile form's opt-in covers bio and skills until a listing narrows it.
        'bio', case when coalesce(l.show_bio, true) then p.bio end,
        'skills', case when coalesce(l.show_skills, true) then to_jsonb(p.skills) else '[]'::jsonb end,
        'availability', l.availability
      ) order by p.full_name, p.id), '[]'::jsonb)
      from public.profiles p
      left join public.directory_listings l on l.user_id = p.id
      where p.discoverable_opt_in
        and p.full_name <> ''
        and p.program_category is not null
        and p.id <> v_uid
        and exists (select 1 from public.role_assignments r
                     where r.event_id = p_event_id and r.user_id = p.id
                       and r.role = 'participant' and r.revoked_at is null)
        and not public.tr_on_team(p_event_id, p.id)
    ),
    'teams', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'teamId', t.id,
        'name', t.name,
        'openSeats', 4 - public.tr_member_count(t.id),
        'rolesSought', t.roles_sought,
        'description', t.description,
        'requested', exists (select 1 from public.team_invitations i
                              where i.team_id = t.id and i.initiated_by = v_uid and i.direction = 'join_request'
                                and i.status = 'pending' and i.expires_at > now())
      ) order by t.name, t.id), '[]'::jsonb)
      from public.teams t
      where t.event_id = p_event_id and t.status = 'forming' and t.is_discoverable
        and public.tr_member_count(t.id) < 4
    )
  );
end;
$$;

create or replace function public.get_team_workspace(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := public.tr_require_participant(p_event_id);
  v_event public.events;
  v_profile public.profiles;
  v_team public.teams;
  v_is_captain boolean := false;
  v_agreement uuid := public.tr_binding_agreement(p_event_id);
  v_team_json jsonb;
begin
  select * into v_event from public.events where id = p_event_id;
  select * into v_profile from public.profiles where id = v_uid;
  select t.* into v_team
    from public.teams t join public.team_memberships m on m.team_id = t.id
   where m.event_id = p_event_id and m.user_id = v_uid and m.status = 'accepted'
     and t.status <> 'withdrawn';

  if v_team.id is not null then
    v_is_captain := public.is_team_captain(v_team.id);
    v_team_json := jsonb_build_object(
      'id', v_team.id,
      'name', v_team.name,
      'status', v_team.status,
      'teamNumber', v_team.team_number,
      'waitlisted', v_team.waitlisted_at is not null,
      'isDiscoverable', v_team.is_discoverable,
      'rolesSought', v_team.roles_sought,
      'description', v_team.description,
      'isCaptain', v_is_captain,
      'blockers', case when v_team.status = 'forming'
        then to_jsonb(public.tr_blockers(v_team.id, 'request')) else '[]'::jsonb end,
      'members', (
        select jsonb_agg(jsonb_build_object(
          'userId', m.user_id,
          'name', p.full_name,
          'program', p.program_category,
          'role', m.member_role,
          'agreementAccepted', exists (select 1 from public.agreement_acceptances a
                                        where a.agreement_id = v_agreement and a.user_id = m.user_id)
        ) order by m.member_role, m.joined_at, m.user_id)
        from public.team_memberships m join public.profiles p on p.id = m.user_id
        where m.team_id = v_team.id and m.status = 'accepted'
      ),
      'pending', case when v_is_captain then (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', i.id,
          'direction', i.direction,
          'name', case when i.direction = 'join_request' or i.via_directory then p.full_name end,
          'program', case when i.direction = 'join_request' then p.program_category end,
          'email', case when i.direction = 'team_invite' and not i.via_directory then i.invitee_email end,
          'expiresAt', i.expires_at
        ) order by i.created_at, i.id), '[]'::jsonb)
        from public.team_invitations i
        left join public.profiles p on p.id = i.invitee_user_id
        where i.team_id = v_team.id and i.status = 'pending' and i.expires_at > now()
      ) else '[]'::jsonb end
    );
  end if;

  return jsonb_build_object(
    'userId', v_uid,
    'registration', jsonb_build_object(
      'enabled', v_event.registration_enabled
        and (v_event.registration_open_at is null or now() >= v_event.registration_open_at),
      'closed', public.tr_changes_closed(p_event_id),
      'closesAt', v_event.registration_close_at,
      'full', public.tr_capacity_exceeded(p_event_id, 4),
      'waitlist', v_event.waitlist_enabled,
      'agreementPublished', v_agreement is not null
    ),
    'listing', (
      select jsonb_build_object(
        'optedIn', v_profile.discoverable_opt_in,
        'showBio', coalesce(l.show_bio, v_profile.discoverable_opt_in),
        'showSkills', coalesce(l.show_skills, v_profile.discoverable_opt_in),
        'availability', l.availability,
        'profileComplete', trim(v_profile.full_name) <> '' and v_profile.program_category is not null
      )
      from (select 1) one left join public.directory_listings l on l.user_id = v_uid
    ),
    'team', v_team_json,
    'invitations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id,
        'direction', i.direction,
        'teamName', t.name,
        'memberCount', public.tr_member_count(t.id),
        'expiresAt', i.expires_at
      ) order by i.created_at, i.id), '[]'::jsonb)
      from public.team_invitations i join public.teams t on t.id = i.team_id
      where i.event_id = p_event_id and i.status = 'pending' and i.expires_at > now()
        and t.status = 'forming'
        and (
          (i.direction = 'team_invite' and (i.invitee_user_id = v_uid or i.invitee_email = v_profile.email))
          or (i.direction = 'join_request' and i.initiated_by = v_uid)
        )
    )
  );
end;
$$;

---------------------------------------------------------------------------------------------
-- Organizer review and overrides (active organizer role + MFA; every action is logged)
---------------------------------------------------------------------------------------------

create or replace function public.tr_organizer_team(p_team_id uuid)
returns public.teams
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams;
begin
  select * into v_team from public.teams where id = p_team_id;
  perform public.tr_require_organizer(v_team.event_id);
  perform public.tr_lock_event(v_team.event_id);
  select * into v_team from public.teams where id = p_team_id;
  return v_team;
end;
$$;

create or replace function public.organizer_approve_team(p_team_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_organizer_team(p_team_id);
  v_blockers text[];
  v_number integer;
begin
  if v_team.status <> 'pending_review' then
    raise exception 'Only a team pending review can be approved.';
  end if;
  v_blockers := public.tr_blockers(p_team_id, 'approve');
  if cardinality(v_blockers) > 0 then
    raise exception '%', array_to_string(v_blockers, ' ');
  end if;
  v_number := public.tr_register(p_team_id);
  perform public.tr_audit(v_team.event_id, 'team.registration_approved', p_team_id);
  return v_number;
end;
$$;

-- Registers despite the cutoff, capacity, composition, program review or closed-registration
-- rules. Four accepted members, declared programs and agreement consent are never waived.
create or replace function public.organizer_override_registration(p_team_id uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_organizer_team(p_team_id);
  v_reason text := public.tr_require_reason(p_reason);
  v_blockers text[];
  v_waived text[];
  v_number integer;
begin
  if v_team.status not in ('forming', 'pending_review') then
    raise exception 'Only a forming or pending team can be registered by override.';
  end if;
  v_blockers := public.tr_blockers(p_team_id, 'override');
  if cardinality(v_blockers) > 0 then
    raise exception '%', array_to_string(v_blockers, ' ');
  end if;
  v_waived := public.tr_blockers(p_team_id, 'request');
  v_number := public.tr_register(p_team_id);
  perform public.tr_audit(v_team.event_id, 'team.registration_override', p_team_id, v_reason,
    jsonb_build_object('waived', v_waived));
  return v_number;
end;
$$;

create or replace function public.organizer_return_team(p_team_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_organizer_team(p_team_id);
  v_reason text := public.tr_require_reason(p_reason);
begin
  if v_team.status not in ('pending_review', 'registered', 'locked') then
    raise exception 'This team has no registration to return.';
  end if;
  update public.teams
     set status = 'forming', waitlisted_at = null, registered_at = null, locked_at = null
   where id = p_team_id;
  perform public.tr_audit(v_team.event_id, 'team.returned_to_forming', p_team_id, v_reason);
end;
$$;

create or replace function public.organizer_lock_team(p_team_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_organizer_team(p_team_id);
  v_reason text := public.tr_require_reason(p_reason);
begin
  if v_team.status <> 'registered' then
    raise exception 'Only a registered team can be locked.';
  end if;
  update public.teams set status = 'locked', locked_at = now() where id = p_team_id;
  perform public.tr_audit(v_team.event_id, 'team.locked', p_team_id, v_reason);
end;
$$;

create or replace function public.organizer_withdraw_team(p_team_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_organizer_team(p_team_id);
  v_reason text := public.tr_require_reason(p_reason);
begin
  if v_team.status = 'withdrawn' then
    raise exception 'This team is already withdrawn.';
  end if;
  perform public.tr_close_team(p_team_id);
  perform public.tr_audit(v_team.event_id, 'team.withdrawn_by_organizer', p_team_id, v_reason);
end;
$$;

create or replace function public.organizer_set_captain(p_team_id uuid, p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams := public.tr_organizer_team(p_team_id);
  v_reason text := public.tr_require_reason(p_reason);
begin
  perform public.tr_set_captain(p_team_id, p_user_id);
  perform public.tr_audit(v_team.event_id, 'team.captain_set_by_organizer', p_team_id, v_reason,
    jsonb_build_object('new_captain', p_user_id));
end;
$$;

create or replace function public.organizer_list_teams(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.tr_require_organizer(p_event_id);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id,
      'name', t.name,
      'status', t.status,
      'teamNumber', t.team_number,
      'waitlisted', t.waitlisted_at is not null,
      'blockers', case when t.status in ('forming', 'pending_review')
        then to_jsonb(public.tr_blockers(t.id, 'approve')) else '[]'::jsonb end,
      'members', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'userId', m.user_id, 'name', p.full_name, 'program', p.program_category, 'role', m.member_role
        ) order by m.member_role, m.joined_at, m.user_id), '[]'::jsonb)
        from public.team_memberships m join public.profiles p on p.id = m.user_id
        where m.team_id = t.id and m.status = 'accepted'
      )
    ) order by (t.status <> 'pending_review'), t.waitlisted_at nulls first, t.created_at, t.id), '[]'::jsonb)
    from public.teams t
    where t.event_id = p_event_id and t.status <> 'withdrawn'
  );
end;
$$;

---------------------------------------------------------------------------------------------
-- Function privileges: helpers are internal, actions require a signed-in user
---------------------------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature, p.proname
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and (p.proname like 'tr\_%' or p.proname = any (array[
         'set_directory_listing', 'create_team', 'update_team_listing', 'invite_to_team', 'request_to_join',
         'respond_to_invitation', 'cancel_invitation', 'leave_team', 'remove_member', 'transfer_captaincy',
         'request_registration', 'cancel_registration_request', 'withdraw_team', 'get_team_directory',
         'get_team_workspace', 'organizer_approve_team', 'organizer_override_registration',
         'organizer_return_team', 'organizer_lock_team', 'organizer_withdraw_team',
         'organizer_set_captain', 'organizer_list_teams']))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.signature);
    if f.proname not like 'tr\_%' then
      execute format('grant execute on function %s to authenticated', f.signature);
    end if;
  end loop;
end $$;
