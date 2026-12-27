-- R0 Row-Level Security (RLS) Policies
-- Explicit deny-by-default on every table.
-- Organizer (administrator) privileges require BOTH an active organizer role assignment
-- AND authenticator-app MFA (Supabase JWT aal = 'aal2').

-- Enable and force RLS on all public tables
alter table public.events enable row level security;
alter table public.events force row level security;

alter table public.milestones enable row level security;
alter table public.milestones force row level security;

alter table public.sponsors enable row level security;
alter table public.sponsors force row level security;

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.announcements enable row level security;
alter table public.announcements force row level security;

alter table public.role_assignments enable row level security;
alter table public.role_assignments force row level security;

alter table public.judge_invitations enable row level security;
alter table public.judge_invitations force row level security;

alter table public.agreements enable row level security;
alter table public.agreements force row level security;

alter table public.agreement_acceptances enable row level security;
alter table public.agreement_acceptances force row level security;

alter table public.teams enable row level security;
alter table public.teams force row level security;

alter table public.team_memberships enable row level security;
alter table public.team_memberships force row level security;

alter table public.team_invitations enable row level security;
alter table public.team_invitations force row level security;

alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;

-- Authorization helper functions
create or replace function public.is_mfa_aal2()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

create or replace function public.has_active_event_role(p_event_id uuid, p_role public.role_type)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.role_assignments ra
    where ra.event_id = p_event_id
      and ra.user_id = auth.uid()
      and ra.role = p_role
      and ra.revoked_at is null
  );
$$;

-- Organizer access requires active organizer role + TOTP MFA (aal2)
create or replace function public.is_mfa_organizer(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_mfa_aal2()
     and public.has_active_event_role(p_event_id, 'organizer');
$$;

-- Event-scoped: true only if caller is an MFA-verified organizer for an event
-- in which p_target_user_id holds a role assignment.
create or replace function public.is_mfa_organizer_for_user(p_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_mfa_aal2()
     and exists (
       select 1
       from public.role_assignments org_ra
       join public.role_assignments target_ra
         on target_ra.event_id = org_ra.event_id
       where org_ra.user_id = auth.uid()
         and org_ra.role = 'organizer'
         and org_ra.revoked_at is null
         and target_ra.user_id = p_target_user_id
     );
$$;

-- Event-scoped: true only if caller and p_target_user_id are both active participants
-- in the same event.
create or replace function public.shares_participant_event(p_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.role_assignments caller_ra
    join public.role_assignments target_ra
      on target_ra.event_id = caller_ra.event_id
    where caller_ra.user_id = auth.uid()
      and caller_ra.role = 'participant'
      and caller_ra.revoked_at is null
      and target_ra.user_id = p_target_user_id
      and target_ra.role = 'participant'
      and target_ra.revoked_at is null
  );
$$;

create or replace function public.is_accepted_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_memberships tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.status = 'accepted'
  );
$$;

create or replace function public.is_team_captain(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.team_memberships tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.status = 'accepted'
      and tm.member_role = 'captain'
  );
$$;

-- 1. Events policies
create policy events_public_read_published
  on public.events for select
  to anon, authenticated
  using (status = 'published');

create policy events_organizer_all
  on public.events for all
  to authenticated
  using (public.is_mfa_organizer(id))
  with check (public.is_mfa_organizer(id));

-- 2. Milestones policies (public sees only approved milestones of published events)
create policy milestones_public_read_approved
  on public.milestones for select
  to anon, authenticated
  using (
    publication_status = 'approved'
    and exists (
      select 1 from public.events e
      where e.id = milestones.event_id and e.status = 'published'
    )
  );

create policy milestones_organizer_all
  on public.milestones for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

-- 3. Sponsors policies (public sees only approved sponsors)
create policy sponsors_public_read_approved
  on public.sponsors for select
  to anon, authenticated
  using (
    publication_status = 'approved'
    and exists (
      select 1 from public.events e
      where e.id = sponsors.event_id and e.status = 'published'
    )
  );

create policy sponsors_organizer_all
  on public.sponsors for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

-- 4. Announcements policies
create policy announcements_public_read_approved
  on public.announcements for select
  to anon, authenticated
  using (
    publication_status = 'approved'
    and audience = 'public'
    and exists (
      select 1 from public.events e
      where e.id = announcements.event_id and e.status = 'published'
    )
  );

create policy announcements_organizer_all
  on public.announcements for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

-- 5. Profiles policies (never public; users read/edit own; opted-in directory only for verified participants)
create policy profiles_self_select
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

create policy profiles_self_insert
  on public.profiles for insert
  to authenticated
  with check (
    id = auth.uid()
    and lower(email::text) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

create policy profiles_self_update
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and lower(email::text) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

create policy profiles_participant_read_discoverable
  on public.profiles for select
  to authenticated
  using (
    discoverable_opt_in = true
    and public.shares_participant_event(id)
  );

create policy profiles_organizer_read_event_scoped
  on public.profiles for select
  to authenticated
  using (public.is_mfa_organizer_for_user(id));

-- 6. Role assignments policies (users can read own roles; ONLY MFA-verified organizers can grant/revoke)
create policy role_assignments_self_select
  on public.role_assignments for select
  to authenticated
  using (user_id = auth.uid());

create policy role_assignments_organizer_all
  on public.role_assignments for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

-- 7. Judge invitations policies (organizer-managed only; prevents self-issued external judge access)
create policy judge_invitations_organizer_all
  on public.judge_invitations for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

-- 8. Agreements & acceptances policies
create policy agreements_public_read_approved
  on public.agreements for select
  to anon, authenticated
  using (publication_status = 'approved');

create policy agreements_organizer_all
  on public.agreements for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

create policy agreement_acceptances_self_select
  on public.agreement_acceptances for select
  to authenticated
  using (user_id = auth.uid());

create policy agreement_acceptances_self_insert
  on public.agreement_acceptances for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.agreements a
      where a.id = agreement_acceptances.agreement_id
        and a.event_id = agreement_acceptances.event_id
        and a.publication_status = 'approved'
    )
  );

create policy agreement_acceptances_organizer_read
  on public.agreement_acceptances for select
  to authenticated
  using (public.is_mfa_organizer(event_id));

-- 9. Teams policies
create policy teams_member_read
  on public.teams for select
  to authenticated
  using (public.is_accepted_team_member(id));

create policy teams_participant_read_discoverable
  on public.teams for select
  to authenticated
  using (
    is_discoverable = true
    and status = 'forming'
    and public.has_active_event_role(event_id, 'participant')
  );

create policy teams_captain_update_forming
  on public.teams for update
  to authenticated
  using (status = 'forming' and public.is_team_captain(id))
  with check (status = 'forming' and public.is_team_captain(id));

-- Restrict non-organizer team updates to safe mutable profile fields only.
create or replace function public.enforce_captain_team_update_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' or public.is_mfa_organizer(old.event_id) then
    return new;
  end if;

  if new.event_id is distinct from old.event_id
     or new.team_number is distinct from old.team_number
     or new.status is distinct from old.status
     or new.created_by is distinct from old.created_by
     or new.registered_at is distinct from old.registered_at
     or new.locked_at is distinct from old.locked_at then
    raise exception 'Captains may only update team name, discovery flag, roles_sought, and description';
  end if;

  return new;
end;
$$;

create trigger trg_teams_captain_column_guard
before update on public.teams
for each row execute function public.enforce_captain_team_update_columns();

create policy teams_organizer_all
  on public.teams for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

-- 10. Team memberships policies
create policy team_memberships_self_or_teammate_read
  on public.team_memberships for select
  to authenticated
  using (user_id = auth.uid() or public.is_accepted_team_member(team_id));

create policy team_memberships_organizer_all
  on public.team_memberships for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

-- 11. Team invitations policies
create policy team_invitations_relevant_read
  on public.team_invitations for select
  to authenticated
  using (
    invitee_user_id = auth.uid()
    or lower(invitee_email::text) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or initiated_by = auth.uid()
    or public.is_team_captain(team_id)
  );

create policy team_invitations_organizer_all
  on public.team_invitations for all
  to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

-- 12. Audit events policies (append-only; organizer read/insert only)
create policy audit_events_organizer_read
  on public.audit_events for select
  to authenticated
  using (
    event_id is not null and public.is_mfa_organizer(event_id)
  );

create policy audit_events_organizer_insert
  on public.audit_events for insert
  to authenticated
  with check (
    event_id is not null
    and actor_user_id = auth.uid()
    and public.is_mfa_organizer(event_id)
  );
