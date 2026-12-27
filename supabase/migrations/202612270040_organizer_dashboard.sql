-- P0.4 Organizer dashboard: audited organizer actions.
-- Every function re-checks organizer role + aal2 and writes its audit row in the same transaction.

-- Organizer grants/revocations only through the audited functions below (no direct table writes).
drop policy role_assignments_organizer_all on public.role_assignments;

create policy role_assignments_organizer_read
  on public.role_assignments for select
  to authenticated
  using (public.is_mfa_organizer(event_id));

create policy role_assignments_organizer_insert
  on public.role_assignments for insert
  to authenticated
  with check (public.is_mfa_organizer(event_id) and role <> 'organizer');

create policy role_assignments_organizer_update
  on public.role_assignments for update
  to authenticated
  using (public.is_mfa_organizer(event_id) and role <> 'organizer')
  with check (public.is_mfa_organizer(event_id) and role <> 'organizer');

create policy role_assignments_organizer_delete
  on public.role_assignments for delete
  to authenticated
  using (public.is_mfa_organizer(event_id) and role <> 'organizer');

create or replace function public.assert_mfa_organizer(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_event_id is null or not public.is_mfa_organizer(p_event_id) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
end;
$$;

-- Rules mirror evaluateTeamRegistrationEligibility (src/lib/domain/eligibility.ts).
create or replace function public.organizer_registration_blockers(p_team_id uuid)
returns table (code text, overridable boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_members integer;
  v_mba integer;
  v_masters integer;
  v_review integer;
  v_undeclared integer;
  v_unaccepted integer;
  v_registered integer;
begin
  select e.* into v_event
    from public.teams t join public.events e on e.id = t.event_id
   where t.id = p_team_id;
  perform public.assert_mfa_organizer(v_event.id);

  select count(*),
         count(*) filter (where p.program_category = 'mba'),
         count(*) filter (where p.program_category = 'one_year_masters'),
         count(*) filter (where p.program_category = 'other_needs_review'),
         count(*) filter (where p.program_category is null),
         count(*) filter (where not exists (
           select 1
             from public.agreement_acceptances aa
             join public.agreements a on a.id = aa.agreement_id
            where aa.user_id = tm.user_id
              and a.event_id = v_event.id
              and a.is_binding
              and a.publication_status = 'approved'
         ))
    into v_members, v_mba, v_masters, v_review, v_undeclared, v_unaccepted
    from public.team_memberships tm
    join public.profiles p on p.id = tm.user_id
   where tm.team_id = p_team_id and tm.status = 'accepted';

  select count(*) into v_registered
    from public.team_memberships tm
    join public.teams t on t.id = tm.team_id
   where t.event_id = v_event.id
     and t.id <> p_team_id
     and t.status in ('registered', 'locked')
     and tm.status = 'accepted';

  return query
    select b.code, b.overridable
      from (values
        ('team_size', false, v_members <> 4),
        ('undeclared_program', false, v_undeclared > 0),
        ('missing_agreement', false, v_unaccepted > 0),
        ('registration_closed', true, not v_event.registration_enabled),
        ('registration_not_open', true, coalesce(now() < v_event.registration_open_at, false)),
        ('deadline_passed', true, coalesce(now() > v_event.registration_close_at, false)),
        ('capacity', true, coalesce(v_registered + v_members > v_event.max_registered_participants, false)),
        ('needs_review', true, v_review > 0),
        ('composition', true, v_masters > 0 and v_mba < 2)
      ) as b(code, overridable, applies)
     where b.applies;
end;
$$;

create or replace function public.organizer_set_team_status(
  p_team_id uuid,
  p_action text,
  p_reason text default null,
  p_override boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team public.teams%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_next public.team_status;
  v_number integer;
  v_structural text;
  v_exceptions text[] := '{}';
begin
  select * into v_team from public.teams where id = p_team_id;
  perform public.assert_mfa_organizer(v_team.event_id);

  -- Serializes capacity checks and team numbering across concurrent approvals.
  perform 1 from public.events where id = v_team.event_id for update;
  select * into v_team from public.teams where id = p_team_id for update;
  v_number := v_team.team_number;

  v_next := case
    when p_action = 'register' and v_team.status in ('forming', 'pending_review') then 'registered'
    when p_action = 'return_to_forming' and v_team.status in ('pending_review', 'registered', 'withdrawn') then 'forming'
    when p_action = 'withdraw' and v_team.status in ('forming', 'pending_review', 'registered') then 'withdrawn'
    when p_action = 'lock' and v_team.status = 'registered' then 'locked'
    when p_action = 'unlock' and v_team.status = 'locked' then 'registered'
  end;
  if v_next is null then
    raise exception 'invalid_transition';
  end if;

  if p_action in ('return_to_forming', 'withdraw', 'unlock') and v_reason is null then
    raise exception 'reason_required';
  end if;

  if p_action = 'register' then
    select string_agg(b.code, ',') filter (where not b.overridable),
           coalesce(array_agg(b.code) filter (where b.overridable), '{}')
      into v_structural, v_exceptions
      from public.organizer_registration_blockers(p_team_id) b;

    if v_structural is not null then
      raise exception 'ineligible:%', v_structural;
    end if;
    if cardinality(v_exceptions) > 0 then
      if not coalesce(p_override, false) then
        raise exception 'override_required:%', array_to_string(v_exceptions, ',');
      end if;
      if v_reason is null then
        raise exception 'reason_required';
      end if;
    end if;

    if v_number is null then
      select coalesce(max(team_number), 0) + 1 into v_number
        from public.teams where event_id = v_team.event_id;
    end if;
  end if;

  update public.teams
     set status = v_next,
         team_number = v_number,
         registered_at = case when p_action = 'register' then coalesce(registered_at, now()) else registered_at end,
         locked_at = case when v_next = 'locked' then now() else null end,
         is_discoverable = case when v_next = 'forming' then is_discoverable else false end
   where id = p_team_id;

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason, metadata)
  values (
    v_team.event_id, auth.uid(),
    case when cardinality(v_exceptions) > 0 then 'team.register_override' else 'team.' || p_action end,
    'team', p_team_id, v_reason,
    jsonb_build_object(
      'team_name', v_team.name,
      'team_number', v_number,
      'from_status', v_team.status,
      'to_status', v_next,
      'exceptions', to_jsonb(v_exceptions)
    )
  );
end;
$$;

create or replace function public.organizer_revoke_invitation(p_invitation_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.team_invitations%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_invite from public.team_invitations where id = p_invitation_id;
  perform public.assert_mfa_organizer(v_invite.event_id);
  if v_reason is null then
    raise exception 'reason_required';
  end if;

  update public.team_invitations
     set status = 'revoked', responded_at = now()
   where id = p_invitation_id and status = 'pending';
  if not found then
    raise exception 'invitation_not_pending';
  end if;

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason, metadata)
  values (
    v_invite.event_id, auth.uid(), 'invitation.revoke', 'team_invitation', p_invitation_id, v_reason,
    jsonb_build_object('team_id', v_invite.team_id, 'direction', v_invite.direction)
  );
end;
$$;

create or replace function public.organizer_grant_access(p_event_id uuid, p_email text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  perform public.assert_mfa_organizer(p_event_id);
  perform 1 from public.events where id = p_event_id for update;
  perform public.assert_mfa_organizer(p_event_id);
  if v_reason is null then
    raise exception 'reason_required';
  end if;

  -- profiles.email is not updated on an Auth email change, so resolve the current owner in auth.users.
  select p.id into v_user_id
    from auth.users u join public.profiles p on p.id = u.id
   where lower(u.email) = lower(trim(p_email));
  if v_user_id is null then
    raise exception 'account_not_found';
  end if;
  if exists (
    select 1 from public.role_assignments
     where event_id = p_event_id and user_id = v_user_id and role = 'organizer' and revoked_at is null
  ) then
    raise exception 'already_organizer';
  end if;

  insert into public.role_assignments (event_id, user_id, role, granted_by)
  values (p_event_id, v_user_id, 'organizer', auth.uid())
  on conflict (event_id, user_id, role)
  do update set granted_by = auth.uid(), granted_at = now(), revoked_at = null;

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason)
  values (p_event_id, auth.uid(), 'role.grant_organizer', 'user', v_user_id, v_reason);
end;
$$;

create or replace function public.organizer_revoke_access(p_event_id uuid, p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  perform public.assert_mfa_organizer(p_event_id);
  -- Re-checked after the lock so two organizers cannot revoke each other concurrently.
  perform 1 from public.events where id = p_event_id for update;
  perform public.assert_mfa_organizer(p_event_id);
  if v_reason is null then
    raise exception 'reason_required';
  end if;

  if not exists (
    select 1 from public.role_assignments
     where event_id = p_event_id and user_id <> p_user_id and role = 'organizer' and revoked_at is null
  ) then
    raise exception 'last_organizer';
  end if;

  update public.role_assignments
     set revoked_at = now()
   where event_id = p_event_id and user_id = p_user_id and role = 'organizer' and revoked_at is null;
  if not found then
    raise exception 'not_an_organizer';
  end if;

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason)
  values (p_event_id, auth.uid(), 'role.revoke_organizer', 'user', p_user_id, v_reason);
end;
$$;

create or replace function public.organizer_record_export(p_event_id uuid, p_kind text, p_row_count integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_mfa_organizer(p_event_id);
  if p_kind not in ('roster', 'cognition_provisioning') then
    raise exception 'invalid_export';
  end if;
  insert into public.audit_events (event_id, actor_user_id, action, target_type, metadata)
  values (p_event_id, auth.uid(), 'export.' || p_kind, 'export', jsonb_build_object('row_count', p_row_count));
end;
$$;

-- Deadline and registration-setting changes are logged no matter which screen makes them.
create or replace function public.audit_registration_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, metadata)
  values (
    new.id, auth.uid(), 'event.registration_settings_change', 'event', new.id,
    jsonb_build_object(
      'before', jsonb_build_object(
        'registration_enabled', old.registration_enabled,
        'registration_open_at', old.registration_open_at,
        'registration_close_at', old.registration_close_at,
        'max_registered_participants', old.max_registered_participants,
        'waitlist_enabled', old.waitlist_enabled
      ),
      'after', jsonb_build_object(
        'registration_enabled', new.registration_enabled,
        'registration_open_at', new.registration_open_at,
        'registration_close_at', new.registration_close_at,
        'max_registered_participants', new.max_registered_participants,
        'waitlist_enabled', new.waitlist_enabled
      )
    )
  );
  return new;
end;
$$;

create trigger trg_events_audit_registration_settings
after update on public.events
for each row
when (
  old.registration_enabled is distinct from new.registration_enabled
  or old.registration_open_at is distinct from new.registration_open_at
  or old.registration_close_at is distinct from new.registration_close_at
  or old.max_registered_participants is distinct from new.max_registered_participants
  or old.waitlist_enabled is distinct from new.waitlist_enabled
)
execute function public.audit_registration_settings();

revoke execute on function
  public.assert_mfa_organizer(uuid),
  public.organizer_registration_blockers(uuid),
  public.organizer_set_team_status(uuid, text, text, boolean),
  public.organizer_revoke_invitation(uuid, text),
  public.organizer_grant_access(uuid, text, text),
  public.organizer_revoke_access(uuid, uuid, text),
  public.organizer_record_export(uuid, text, integer)
from anon, public;

-- Internal helpers, only reachable through the functions granted below.
revoke execute on function
  public.assert_mfa_organizer(uuid),
  public.organizer_registration_blockers(uuid)
from authenticated;

grant execute on function
  public.organizer_set_team_status(uuid, text, text, boolean),
  public.organizer_revoke_invitation(uuid, text),
  public.organizer_grant_access(uuid, text, text),
  public.organizer_revoke_access(uuid, uuid, text),
  public.organizer_record_export(uuid, text, integer)
to authenticated;
