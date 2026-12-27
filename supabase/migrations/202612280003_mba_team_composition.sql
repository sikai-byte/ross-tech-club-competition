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
         count(*) filter (where p.program_category in ('mba', 'remote_mba', 'weekend_mba')),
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
         count(*) filter (where p.program_category in ('mba', 'remote_mba', 'weekend_mba')),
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
