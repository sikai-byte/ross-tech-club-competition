create table public.github_submission_repos (
  event_id uuid primary key references public.events(id) on delete cascade,
  repo_owner text not null check (repo_owner ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$'),
  repo_name text not null check (repo_name ~ '^[A-Za-z0-9._-]{1,100}$' and repo_name not in ('.', '..')),
  default_branch text not null default 'main' check (
    char_length(default_branch) between 1 and 100 and default_branch <> '@'
    and strpos(default_branch, '[') = 0 and strpos(default_branch, chr(92)) = 0
    and default_branch !~ '[[:cntrl:][:space:]~^:?*]|[.][.]|@[{]|^[-/]|[/.]$|//|(^|/)[.]|[.]lock(/|$)'
  ),
  branch_prefix text not null default 'team-' check (
    char_length(branch_prefix) <= 40
    and strpos(branch_prefix, '[') = 0 and strpos(branch_prefix, chr(92)) = 0
    and branch_prefix !~ '[[:cntrl:][:space:]~^:?*]|[.][.]|@[{]|^[-/]|//|(^|/)[.]|[.]lock/'
  ),
  branches_released_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table public.team_github_branches (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  branch_name text not null check (branch_name ~ '^[a-z0-9]([a-z0-9-]{0,118}[a-z0-9])?$'),
  base_branch text not null default 'main',
  base_sha text,
  provision_status text not null default 'pending' check (provision_status in ('pending', 'provisioned', 'failed')),
  provision_error text,
  provisioned_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, team_id),
  unique (event_id, branch_name)
);

alter table public.github_submission_repos enable row level security;
alter table public.github_submission_repos force row level security;
alter table public.team_github_branches enable row level security;
alter table public.team_github_branches force row level security;
revoke all on public.github_submission_repos, public.team_github_branches from public, anon, authenticated, service_role;

create function public.github_branches_read(p_event uuid, p_user uuid, p_aal text, p_manage boolean default false)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_branch jsonb;
begin
  if p_manage then
    perform public.kickoff_require_organizer(p_event, p_user, p_aal);
    return jsonb_build_object(
      'repo', (select to_jsonb(r) from public.github_submission_repos r where r.event_id = p_event),
      'gates', (select jsonb_build_object(
        'kickoff_locked', e.kickoff_locked_at is not null, 'kickoff_locked_at', e.kickoff_locked_at,
        'prompt_released', m.release_at is not null, 'prompt_released_at', m.release_at)
        from public.events e
        cross join lateral (select min(release_at) as release_at from public.kickoff_materials
          where event_id = e.id and kind = 'case_packet' and state = 'approved' and release_at <= now()) m
        where e.id = p_event),
      'teams', coalesce((select jsonb_agg(jsonb_build_object(
        'team_id', t.id, 'team_number', t.team_number, 'team_name', t.name, 'branch', to_jsonb(b))
        order by t.team_number, t.id)
        from public.teams t
        left join public.team_github_branches b on b.event_id = t.event_id and b.team_id = t.id
        where t.event_id = p_event and t.status in ('registered', 'locked')), '[]'::jsonb)
    );
  end if;

  select jsonb_build_object(
    'repo_owner', r.repo_owner, 'repo_name', r.repo_name,
    'repo_url', 'https://github.com/' || r.repo_owner || '/' || r.repo_name,
    'branch_name', b.branch_name,
    'branch_url', 'https://github.com/' || r.repo_owner || '/' || r.repo_name || '/tree/' || b.branch_name,
    'base_branch', b.base_branch, 'released_at', b.released_at)
  into v_branch
  from public.team_memberships m
  join public.teams t on t.event_id = m.event_id and t.id = m.team_id
  join public.team_github_branches b on b.event_id = t.event_id and b.team_id = t.id
  join public.github_submission_repos r on r.event_id = b.event_id
  where m.event_id = p_event and m.user_id = p_user and m.status = 'accepted'
    and t.status in ('registered', 'locked') and b.provision_status = 'provisioned' and b.released_at is not null;
  return jsonb_build_object('team_branch', v_branch);
end;
$$;

create function public.github_repo_configure(
  p_event uuid, p_user uuid, p_aal text, p_owner text, p_name text, p_default_branch text, p_branch_prefix text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_repo public.github_submission_repos;
begin
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  perform public.tr_lock_event(p_event);
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);

  if exists (select 1 from public.team_github_branches where event_id = p_event and provision_status = 'provisioned')
    and exists (select 1 from public.github_submission_repos where event_id = p_event
      and (lower(repo_owner), lower(repo_name)) is distinct from (lower(p_owner), lower(p_name))) then
    raise exception 'The shared repository cannot change after a branch has been provisioned.' using errcode = 'PT409';
  end if;

  insert into public.github_submission_repos (event_id, repo_owner, repo_name, default_branch, branch_prefix, updated_by)
  values (p_event, p_owner, p_name, p_default_branch, p_branch_prefix, p_user)
  on conflict (event_id) do update set repo_owner = excluded.repo_owner, repo_name = excluded.repo_name,
    default_branch = excluded.default_branch, branch_prefix = excluded.branch_prefix,
    updated_by = excluded.updated_by, updated_at = now()
  returning * into v_repo;

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, metadata)
    values (p_event, p_user, 'github_repo_configured', 'event', p_event, to_jsonb(v_repo));
  return to_jsonb(v_repo);
end;
$$;

create function public.github_branch_record_provision(
  p_event uuid, p_user uuid, p_aal text, p_team_id uuid, p_branch_name text,
  p_base_branch text, p_base_sha text, p_status text, p_error text default null,
  p_repo_owner text default null, p_repo_name text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_branch public.team_github_branches;
begin
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  perform public.tr_lock_event(p_event);
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);

  if (p_repo_owner is not null or p_repo_name is not null)
    and not exists (select 1 from public.github_submission_repos r where r.event_id = p_event
      and lower(r.repo_owner) = lower(p_repo_owner) and lower(r.repo_name) = lower(p_repo_name)) then
    raise exception 'The shared repository changed during provisioning.' using errcode = 'PT409';
  end if;

  if not exists (select 1 from public.teams where id = p_team_id and event_id = p_event
    and status in ('registered', 'locked')) then
    raise exception 'Confirmed team not found.' using errcode = 'PT409';
  end if;
  if p_status is null or p_status not in ('provisioned', 'failed') then
    raise exception 'Invalid provisioning result.' using errcode = '22023';
  end if;

  insert into public.team_github_branches as b (
    event_id, team_id, branch_name, base_branch, base_sha, provision_status, provision_error, provisioned_at)
  values (p_event, p_team_id, p_branch_name, p_base_branch, p_base_sha, p_status,
    case when p_status = 'failed' then p_error end, case when p_status = 'provisioned' then now() end)
  on conflict (event_id, team_id) do update set
    branch_name = excluded.branch_name, base_branch = excluded.base_branch, base_sha = excluded.base_sha,
    provision_status = excluded.provision_status, provision_error = excluded.provision_error,
    provisioned_at = excluded.provisioned_at, updated_at = now()
  where b.provision_status <> 'provisioned'
  returning * into v_branch;
  if not found then
    select * into v_branch from public.team_github_branches where event_id = p_event and team_id = p_team_id;
    return to_jsonb(v_branch);
  end if;

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, metadata)
    values (p_event, p_user, case when p_status = 'provisioned' then 'github_branch_provisioned'
      else 'github_branch_provision_failed' end, 'team', p_team_id,
      jsonb_build_object('branch_name', p_branch_name, 'base_branch', p_base_branch, 'base_sha', p_base_sha));
  return to_jsonb(v_branch);
end;
$$;

create function public.github_branches_release(p_event uuid, p_user uuid, p_aal text, p_team_id uuid default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  perform public.tr_lock_event(p_event);
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);

  if not exists (select 1 from public.events where id = p_event and kickoff_locked_at is not null)
    or not exists (select 1 from public.kickoff_materials where event_id = p_event and kind = 'case_packet'
      and state = 'approved' and release_at <= now()) then
    raise exception 'Lock team formation and release the case prompt before releasing branches.' using errcode = 'PT409';
  end if;

  update public.team_github_branches b set released_at = now(), updated_at = now()
  from public.teams t
  where b.event_id = p_event and t.event_id = b.event_id and t.id = b.team_id
    and t.status in ('registered', 'locked') and b.provision_status = 'provisioned'
    and b.released_at is null and (p_team_id is null or b.team_id = p_team_id);
  get diagnostics v_count = row_count;
  if p_team_id is null then
    update public.github_submission_repos set branches_released_at = now(), updated_at = now(), updated_by = p_user
      where event_id = p_event;
  end if;
  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, metadata)
    values (p_event, p_user, 'github_branches_released', case when p_team_id is null then 'event' else 'team' end,
      coalesce(p_team_id, p_event), jsonb_build_object('released_count', v_count));
  return jsonb_build_object('released_count', v_count);
end;
$$;

revoke execute on function public.github_branches_read(uuid, uuid, text, boolean),
  public.github_repo_configure(uuid, uuid, text, text, text, text, text),
  public.github_branch_record_provision(uuid, uuid, text, uuid, text, text, text, text, text, text, text),
  public.github_branches_release(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;

grant execute on function public.github_branches_read(uuid, uuid, text, boolean),
  public.github_repo_configure(uuid, uuid, text, text, text, text, text),
  public.github_branch_record_provision(uuid, uuid, text, uuid, text, text, text, text, text, text, text),
  public.github_branches_release(uuid, uuid, text, uuid) to service_role;
