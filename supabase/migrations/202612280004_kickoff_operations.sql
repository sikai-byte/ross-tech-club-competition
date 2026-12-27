alter table public.events add column kickoff_locked_at timestamptz;
alter table public.events add constraint kickoff_lock_closes_registration
  check (kickoff_locked_at is null or not registration_enabled);

create function public.kickoff_guard_lock()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if (tg_op = 'INSERT' and new.kickoff_locked_at is not null)
       or (tg_op = 'UPDATE' and new.kickoff_locked_at is distinct from old.kickoff_locked_at) then
      raise exception 'Use kickoff operations to lock registration.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger kickoff_guard_lock before insert or update of kickoff_locked_at on public.events
  for each row execute function public.kickoff_guard_lock();

create or replace function public.publish_event_copy(p_event_id uuid, p_copy jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_mfa_organizer(p_event_id) then
    raise insufficient_privilege;
  end if;

  update public.events set
    name = p_copy->>'name',
    term_label = p_copy->>'term_label',
    tagline = p_copy->>'tagline',
    hero_summary = p_copy->>'hero_summary',
    prize_copy = p_copy->>'prize_copy',
    maizepages_url = p_copy->>'maizepages_url',
    contact_emails = array(select jsonb_array_elements_text(p_copy->'contact_emails')),
    registration_enabled = case when p_copy ? 'registration_enabled'
      then (p_copy->>'registration_enabled')::boolean else registration_enabled end,
    registration_open_at = case when p_copy ? 'registration_open_at'
      then (p_copy->>'registration_open_at')::timestamptz else registration_open_at end,
    registration_close_at = case when p_copy ? 'registration_close_at'
      then (p_copy->>'registration_close_at')::timestamptz else registration_close_at end,
    max_registered_participants = case when p_copy ? 'max_registered_participants'
      then (p_copy->>'max_registered_participants')::integer else max_registered_participants end,
    waitlist_enabled = case when p_copy ? 'waitlist_enabled'
      then (p_copy->>'waitlist_enabled')::boolean else waitlist_enabled end
  where id = p_event_id and (kickoff_locked_at is null or (
    (not (p_copy ? 'registration_enabled') or
      registration_enabled is not distinct from (p_copy->>'registration_enabled')::boolean)
    and (not (p_copy ? 'registration_open_at') or
      registration_open_at is not distinct from (p_copy->>'registration_open_at')::timestamptz)
    and (not (p_copy ? 'registration_close_at') or
      registration_close_at is not distinct from (p_copy->>'registration_close_at')::timestamptz)
  ));

  if not found then
    if exists (select 1 from public.events where id = p_event_id and kickoff_locked_at is not null) then
      raise exception 'Registration is locked at kickoff. Reload the editor to publish copy changes.'
        using errcode = 'PT409';
    end if;
    raise no_data_found;
  end if;

  delete from public.event_content_drafts where event_id = p_event_id;
end;
$$;

create or replace function public.tr_changes_closed(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select not exists (
    select 1 from public.events e
     where e.id = p_event_id and e.status = 'published' and e.kickoff_locked_at is null
       and (e.registration_close_at is null or now() <= e.registration_close_at)
  );
$$;

create table public.kickoff_materials (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  kind text not null check (kind in ('case_packet', 'rubric', 'schema', 'sample_dataset', 'full_dataset')),
  version integer not null check (version > 0),
  title text not null check (char_length(trim(title)) between 1 and 120),
  update_note text not null default '' check (char_length(update_note) <= 1000),
  filename text not null check (char_length(filename) between 1 and 160),
  contents bytea not null check (octet_length(contents) between 1 and 3145728),
  audience public.announcement_audience not null,
  state public.publication_status not null default 'draft',
  release_at timestamptz,
  uploaded_at timestamptz not null default now(),
  unique (event_id, kind, version),
  check (state <> 'approved' or release_at is not null),
  check (kind <> 'full_dataset' or audience <> 'public')
);

create table public.kickoff_onboarding (
  event_id uuid not null references public.events(id) on delete cascade,
  state text not null check (state in ('draft', 'published', 'scheduled')),
  instructions text not null check (char_length(trim(instructions)) between 1 and 4000),
  access_url text not null check (char_length(access_url) <= 2000 and access_url like 'https://%'),
  acceptable_use text not null check (char_length(trim(acceptable_use)) between 1 and 4000),
  office_hours text not null check (char_length(office_hours) <= 2000),
  office_hours_url text check (char_length(office_hours_url) <= 2000 and office_hours_url like 'https://%'),
  updated_at timestamptz not null default now(),
  release_at timestamptz,
  primary key (event_id, state),
  check ((state = 'draft') = (release_at is null))
);

create table public.kickoff_finalists (
  team_id uuid primary key references public.teams(id) on delete cascade
);

create table public.kickoff_devin_provisioning (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('not_requested', 'invited', 'active', 'issue')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.kickoff_materials enable row level security;
alter table public.kickoff_materials force row level security;
alter table public.kickoff_onboarding enable row level security;
alter table public.kickoff_onboarding force row level security;
alter table public.kickoff_finalists enable row level security;
alter table public.kickoff_finalists force row level security;
alter table public.kickoff_devin_provisioning enable row level security;
alter table public.kickoff_devin_provisioning force row level security;

-- Both metadata and bytes go through the feature-gated server, never a client storage URL.
revoke all on public.kickoff_materials, public.kickoff_onboarding, public.kickoff_finalists, public.kickoff_devin_provisioning
  from public, anon, authenticated, service_role;

create function public.kickoff_has_role(p_event uuid, p_user uuid, p_role public.role_type)
returns boolean language sql stable set search_path = ''
as $$
  select exists (select 1 from public.role_assignments
    where event_id = p_event and user_id = p_user and role = p_role and revoked_at is null);
$$;

create function public.kickoff_team(p_event uuid, p_user uuid)
returns uuid language sql stable set search_path = ''
as $$
  select t.id from public.teams t
  join public.team_memberships m on m.team_id = t.id and m.event_id = t.event_id
  where t.event_id = p_event and t.status in ('registered', 'locked')
    and m.user_id = p_user and m.status = 'accepted'
    and public.kickoff_has_role(p_event, p_user, 'participant');
$$;

create function public.kickoff_can_read(
  p_event uuid, p_user uuid, p_audience public.announcement_audience
)
returns boolean language sql stable set search_path = ''
as $$
  select case p_audience
    when 'public' then true
    when 'participants' then public.kickoff_has_role(p_event, p_user, 'participant') and exists (
      select 1 from public.profiles p where p.id = p_user
        and p.program_category in ('mba', 'remote_mba', 'weekend_mba', 'one_year_masters'))
    when 'registered_teams' then public.kickoff_team(p_event, p_user) is not null
    when 'finalists' then exists (select 1 from public.kickoff_finalists f
      where f.team_id = public.kickoff_team(p_event, p_user))
    when 'judges' then public.kickoff_has_role(p_event, p_user, 'judge')
    else false end;
$$;

create function public.kickoff_require_organizer(p_event uuid, p_user uuid, p_aal text)
returns void language plpgsql stable set search_path = ''
as $$
begin
  if p_aal is distinct from 'aal2' or not public.kickoff_has_role(p_event, p_user, 'organizer') then
    raise exception 'Organizer access with authenticator-app MFA is required.' using errcode = '42501';
  end if;
end;
$$;

create function public.kickoff_read(p_event uuid, p_user uuid, p_aal text, p_manage boolean)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_team uuid;
  v_data jsonb;
  v_onboarding jsonb;
begin
  if p_manage then
    perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  elsif not exists (select 1 from public.events where id = p_event and status = 'published') then
    return null;
  end if;
  v_team := public.kickoff_team(p_event, p_user);
  if p_manage or v_team is not null then
    select to_jsonb(o) - 'event_id' - 'state' into v_onboarding
    from public.kickoff_onboarding o where o.event_id = p_event and o.release_at <= now()
    order by o.release_at desc limit 1;
  end if;
  select jsonb_build_object(
    'materials', coalesce((select jsonb_agg(to_jsonb(m) - 'event_id' order by m.uploaded_at desc, m.id)
      from (select id, event_id, kind, version, title, update_note, filename, audience, state, release_at,
          uploaded_at
        from public.kickoff_materials
        where event_id = p_event and (p_manage or (
          state = 'approved' and release_at <= now()
          and public.kickoff_can_read(p_event, p_user, audience)))) m), '[]'::jsonb),
    'onboarding', v_onboarding,
    'onboarding_draft', case when p_manage then (
      select to_jsonb(o) - 'event_id' - 'state' from public.kickoff_onboarding o
      where event_id = p_event and state = 'draft') end,
    'onboarding_scheduled_at', case when p_manage then (
      select release_at from public.kickoff_onboarding
      where event_id = p_event and state = 'scheduled' and release_at > now()) end,
    'devin_status', case when not p_manage and v_team is not null and v_onboarding is not null then
      coalesce((select status from public.kickoff_devin_provisioning
        where event_id = p_event and user_id = p_user), 'not_requested') end,
    'provisioning', case when p_manage then coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name,
        'team_number', t.team_number, 'status', coalesce(d.status, 'not_requested'))
        order by t.team_number, p.full_name, p.id)
      from public.teams t
      join public.team_memberships m on m.team_id = t.id and m.event_id = t.event_id and m.status = 'accepted'
      join public.profiles p on p.id = m.user_id
      left join public.kickoff_devin_provisioning d on d.event_id = t.event_id and d.user_id = p.id
      where t.event_id = p_event and t.status in ('registered', 'locked')
        and public.kickoff_has_role(p_event, p.id, 'participant')), '[]'::jsonb) end,
    'team', (select jsonb_build_object('team_number', t.team_number, 'name', t.name, 'status', t.status,
      'members', (select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.full_name, 'program_category', p.program_category, 'program_detail', p.program_detail
      ) order by p.full_name, p.id)
      from public.team_memberships m join public.profiles p on p.id = m.user_id
      where m.event_id = p_event and m.team_id = v_team and m.status = 'accepted'))
      from public.teams t where t.id = v_team),
    'next_milestone', case when v_team is not null then (
      select jsonb_build_object('title', title, 'starts_at', starts_at, 'location', location)
      from public.milestones where event_id = p_event and publication_status = 'approved'
        and starts_at > now()
      order by starts_at, sort_order, id limit 1) end,
    'lock', case when p_manage then (
      select jsonb_build_object('locked_at', e.kickoff_locked_at, 'registered_count',
        (select count(*) from public.teams where event_id = p_event and status = 'registered'),
        'locked_count', (select count(*) from public.teams where event_id = p_event and status = 'locked'))
      from public.events e where e.id = p_event) end,
    'finalist_teams', case when p_manage then coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'team_number', t.team_number,
        'name', t.name, 'finalist', f.team_id is not null) order by t.team_number)
      from public.teams t left join public.kickoff_finalists f on f.team_id = t.id
      where t.event_id = p_event and t.status in ('registered', 'locked')), '[]'::jsonb) end
  ) into v_data;
  return v_data;
end;
$$;

create function public.kickoff_download(p_event uuid, p_user uuid, p_material uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('filename', m.filename, 'content', encode(m.contents, 'base64'))
  from public.kickoff_materials m join public.events e on e.id = m.event_id
  where m.id = p_material and e.id = p_event and e.status = 'published'
    and m.state = 'approved' and m.release_at <= now()
    and public.kickoff_can_read(p_event, p_user, m.audience);
$$;

create function public.kickoff_mutate(p_event uuid, p_user uuid, p_aal text, p_action text, p_input jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_target uuid;
  v_material public.kickoff_materials;
  v_reason text;
  v_release timestamptz;
  v_count integer;
  v_metadata jsonb := '{}';
  v_type text;
  v_now timestamptz;
  v_onboarding public.kickoff_onboarding;
  v_state text;
begin
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  perform public.tr_lock_event(p_event);
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  if not exists (select 1 from public.events where id = p_event) then
    raise exception 'Competition event not found.';
  end if;
  v_now := clock_timestamp();

  case p_action
    when 'upload' then
      insert into public.kickoff_materials
        (event_id, kind, version, title, update_note, filename, contents, audience)
      values (
        p_event, p_input->>'kind',
        (select coalesce(max(version), 0) + 1 from public.kickoff_materials
         where event_id = p_event and kind = p_input->>'kind'),
        p_input->>'title', coalesce(p_input->>'update_note', ''), p_input->>'filename',
        decode(p_input->>'content', 'base64'), (p_input->>'audience')::public.announcement_audience
      ) returning * into v_material;
    when 'publish', 'schedule', 'archive' then
      v_target := (p_input->>'id')::uuid;
      select * into v_material from public.kickoff_materials where id = v_target and event_id = p_event;
      if not found then raise exception 'Material version not found.'; end if;
      if p_action = 'archive' then
        if v_material.state = 'archived' then raise exception 'Material is already archived.'; end if;
        update public.kickoff_materials set state = 'archived' where id = v_target returning * into v_material;
      else
        if v_material.state = 'archived' or (v_material.state = 'approved' and v_material.release_at <= v_now) then
          raise exception 'Only drafts or scheduled versions can be released.';
        end if;
        v_release := v_now;
        if p_action = 'schedule' then
          v_release := (p_input->>'release_at')::timestamptz;
          if v_release is null or v_release <= v_now then raise exception 'Choose a future release time.'; end if;
        end if;
        update public.kickoff_materials set state = 'approved', release_at = v_release
          where id = v_target returning * into v_material;
      end if;
    when 'onboarding' then
      insert into public.kickoff_onboarding (event_id, state, instructions, access_url, acceptable_use, office_hours, office_hours_url)
      values (p_event, 'draft', p_input->>'instructions', p_input->>'access_url', p_input->>'acceptable_use',
        coalesce(p_input->>'office_hours', ''), nullif(p_input->>'office_hours_url', ''))
      on conflict (event_id, state) do update set instructions = excluded.instructions,
        access_url = excluded.access_url, acceptable_use = excluded.acceptable_use,
        office_hours = excluded.office_hours, office_hours_url = excluded.office_hours_url, updated_at = v_now;
      v_target := p_event;
      v_type := 'kickoff_onboarding';
    when 'devin_publish', 'devin_schedule', 'devin_withdraw' then
      if p_action = 'devin_withdraw' then
        delete from public.kickoff_onboarding where event_id = p_event and state <> 'draft';
      else
        select * into v_onboarding from public.kickoff_onboarding where event_id = p_event and state = 'draft';
        if not found then raise exception 'Save onboarding as a draft before releasing it.'; end if;
        if p_action = 'devin_schedule' then
          v_release := (p_input->>'release_at')::timestamptz;
          if v_release is null or v_release <= v_now then raise exception 'Choose a future release time.'; end if;
          -- Preserve the previous scheduled version if it has already gone live.
          update public.kickoff_onboarding p
            set (instructions, access_url, acceptable_use, office_hours, office_hours_url, updated_at, release_at) =
                (s.instructions, s.access_url, s.acceptable_use, s.office_hours, s.office_hours_url, s.updated_at, s.release_at)
            from public.kickoff_onboarding s
            where p.event_id = p_event and p.state = 'published' and s.event_id = p.event_id
              and s.state = 'scheduled' and s.release_at <= v_now and s.release_at > p.release_at;
          update public.kickoff_onboarding set state = 'published'
            where event_id = p_event and state = 'scheduled' and release_at <= v_now
              and not exists (select 1 from public.kickoff_onboarding where event_id = p_event and state = 'published');
          v_state := 'scheduled';
        else
          delete from public.kickoff_onboarding where event_id = p_event and state = 'scheduled';
          v_release := v_now;
          v_state := 'published';
        end if;
        insert into public.kickoff_onboarding
          (event_id, state, instructions, access_url, acceptable_use, office_hours, office_hours_url, updated_at, release_at)
        values (p_event, v_state, v_onboarding.instructions, v_onboarding.access_url, v_onboarding.acceptable_use,
          v_onboarding.office_hours, v_onboarding.office_hours_url, v_onboarding.updated_at, v_release)
        on conflict (event_id, state) do update set instructions = excluded.instructions, access_url = excluded.access_url,
          acceptable_use = excluded.acceptable_use, office_hours = excluded.office_hours,
          office_hours_url = excluded.office_hours_url, updated_at = excluded.updated_at, release_at = excluded.release_at;
      end if;
      v_target := p_event;
      v_type := 'kickoff_onboarding';
      v_metadata := jsonb_build_object('release_at', v_release);
    when 'devin_status' then
      v_target := (p_input->>'id')::uuid;
      if public.kickoff_team(p_event, v_target) is null then raise exception 'Confirmed participant not found.'; end if;
      insert into public.kickoff_devin_provisioning (event_id, user_id, status)
        values (p_event, v_target, p_input->>'status')
        on conflict (event_id, user_id) do update set status = excluded.status, updated_at = v_now;
      v_type := 'participant';
      v_metadata := jsonb_build_object('status', p_input->>'status');
    when 'finalist' then
      v_target := (p_input->>'id')::uuid;
      v_reason := public.tr_require_reason(p_input->>'reason');
      if not exists (select 1 from public.teams
          where id = v_target and event_id = p_event and status in ('registered', 'locked')) then
        raise exception 'Confirmed team not found.';
      end if;
      if (p_input->>'enabled')::boolean then
        insert into public.kickoff_finalists (team_id) values (v_target) on conflict do nothing;
      else
        delete from public.kickoff_finalists where team_id = v_target;
      end if;
      v_type := 'team';
      v_metadata := jsonb_build_object('enabled', (p_input->>'enabled')::boolean);
    when 'lock' then
      v_reason := public.tr_require_reason(p_input->>'reason');
      update public.events set registration_enabled = false, kickoff_locked_at = v_now,
        registration_close_at = least(registration_close_at, v_now),
        registration_open_at = case when registration_open_at < v_now then registration_open_at end
        where id = p_event and kickoff_locked_at is null;
      with locked as (
        update public.teams set status = 'locked', locked_at = v_now
          where event_id = p_event and status = 'registered' returning id
      )
      insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason)
        select p_event, p_user, 'team.locked', 'team', id, v_reason from locked;
      get diagnostics v_count = row_count;
      v_target := p_event;
      v_type := 'event';
      v_metadata := jsonb_build_object('teams_locked', v_count);
    else
      raise exception 'Unknown kickoff operation.';
  end case;

  if v_material.id is not null then
    v_target := v_material.id;
    v_type := 'kickoff_material';
    v_metadata := jsonb_build_object('kind', v_material.kind, 'version', v_material.version,
      'audience', v_material.audience, 'state', v_material.state, 'release_at', v_material.release_at);
  end if;
  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason, metadata)
    values (p_event, p_user, 'kickoff.' || p_action, v_type, v_target, v_reason, v_metadata);
end;
$$;

revoke execute on function public.kickoff_guard_lock(), public.kickoff_has_role(uuid, uuid, public.role_type),
  public.kickoff_team(uuid, uuid), public.kickoff_can_read(uuid, uuid, public.announcement_audience),
  public.kickoff_require_organizer(uuid, uuid, text), public.kickoff_read(uuid, uuid, text, boolean),
  public.kickoff_download(uuid, uuid, uuid), public.kickoff_mutate(uuid, uuid, text, text, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.kickoff_read(uuid, uuid, text, boolean),
  public.kickoff_download(uuid, uuid, uuid), public.kickoff_mutate(uuid, uuid, text, text, jsonb) to service_role;
