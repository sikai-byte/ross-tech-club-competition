create function public.closeout_https(p_url text)
returns boolean language sql immutable set search_path = public
as $$
  select p_url is null or (length(p_url) <= 2000
    and p_url ~* '^https://[^[:space:]\\/@?#:]+(:[0-9]+)?([/?#][^[:space:]\\]*)?$');
$$;

create table public.closeout_settings (
  event_id uuid primary key references public.events(id) on delete cascade,
  survey_url text check (public.closeout_https(survey_url)),
  survey_published boolean not null default false check (not survey_published or survey_url is not null),
  recap_summary text not null default '' check (length(recap_summary) <= 8000),
  recap_published boolean not null default false check (not recap_published or trim(recap_summary) <> ''),
  showcase_published boolean not null default false,
  retention_policy_summary text not null default '' check (length(retention_policy_summary) <= 4000),
  pii_retention_until timestamptz,
  pii_purged_at timestamptz,
  event_archived_at timestamptz,
  event_archived_by uuid references public.profiles(id) on delete set null,
  handover_owner text not null default '' check (length(handover_owner) <= 200),
  handover_notes text not null default '' check (length(handover_notes) <= 4000),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.teams add constraint teams_event_id_id_key unique (event_id, id);

create table public.sponsor_handoff_items (
  event_id uuid not null references public.events(id) on delete cascade,
  team_id uuid not null,
  team_consent_verified boolean not null default false,
  team_consent_note text not null default '' check (length(team_consent_note) <= 2000),
  team_consent_verified_at timestamptz,
  security_review_passed boolean not null default false,
  security_review_note text not null default '' check (length(security_review_note) <= 2000),
  security_review_passed_at timestamptz,
  agreement_scope_verified boolean not null default false,
  sponsor_repo_access_approved boolean not null default false,
  sponsor_repo_access_scope text not null default 'none'
    check (sponsor_repo_access_scope in ('none', 'sponsor_read_only', 'club_mediated_handoff')),
  sponsor_access_granted_at timestamptz,
  public_repo_visibility_approved boolean not null default false,
  public_repo_url text check (public.closeout_https(public_repo_url)),
  handoff_notes text not null default '' check (length(handoff_notes) <= 2000),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (event_id, team_id),
  foreign key (event_id, team_id) references public.teams(event_id, id) on delete cascade,
  constraint handoff_sponsor_prerequisites check (not sponsor_repo_access_approved
    or (team_consent_verified and security_review_passed and agreement_scope_verified)),
  constraint handoff_grant_approval check (sponsor_access_granted_at is null
    or (sponsor_repo_access_approved and sponsor_repo_access_scope <> 'none')),
  constraint handoff_public_prerequisites check (not public_repo_visibility_approved
    or (team_consent_verified and security_review_passed))
);

create table public.showcase_entries (
  event_id uuid not null references public.events(id) on delete cascade,
  team_id uuid not null,
  product_title text not null default '' check (length(product_title) <= 160),
  approved_summary text not null default '' check (length(approved_summary) <= 4000),
  award_label text not null default '' check (length(award_label) <= 120),
  walkthrough_url text check (public.closeout_https(walkthrough_url)),
  demo_url text check (public.closeout_https(demo_url)),
  public_repo_url text check (public.closeout_https(public_repo_url)),
  team_consented boolean not null default false,
  organizer_approved boolean not null default false,
  display_order integer not null default 0 check (display_order >= 0),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (event_id, team_id),
  foreign key (event_id, team_id) references public.teams(event_id, id) on delete cascade,
  constraint showcase_approval_requires_consent check (not organizer_approved or team_consented),
  constraint showcase_approval_requires_content check (not organizer_approved
    or (trim(product_title) <> '' and trim(approved_summary) <> ''))
);

alter table public.closeout_settings enable row level security;
alter table public.closeout_settings force row level security;
alter table public.sponsor_handoff_items enable row level security;
alter table public.sponsor_handoff_items force row level security;
alter table public.showcase_entries enable row level security;
alter table public.showcase_entries force row level security;

revoke all on public.closeout_settings, public.sponsor_handoff_items, public.showcase_entries
  from public, anon, authenticated;

-- Like R2–R4, the RPC caller is the server, which supplies the authenticated user's AAL.
create function public.closeout_is_mfa_organizer(p_event uuid, p_user uuid, p_aal text)
returns void language sql stable set search_path = public
as $$
  select public.kickoff_require_organizer(p_event, p_user, p_aal);
$$;

create function public.closeout_eligible(p_event uuid, p_team uuid)
returns boolean language sql stable set search_path = public
as $$
  select public.finals_is_finalist(p_event, p_team) or exists (
    select 1 from public.finals_awards a join public.teams t on t.id = a.team_id
    where a.event_id = p_event and a.team_id = p_team and t.event_id = p_event
      and t.status in ('registered', 'locked')
  );
$$;

create function public.closeout_organizer_state(p_event uuid, p_user uuid, p_aal text)
returns jsonb language plpgsql stable security definer set search_path = public
as $$
begin
  perform public.closeout_is_mfa_organizer(p_event, p_user, p_aal);
  return jsonb_build_object(
    'settings', (select to_jsonb(s) - 'updated_by' - 'event_archived_by'
      from public.closeout_settings s where s.event_id = p_event),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'team_number', t.team_number,
      'team_name', t.name, 'showcase_eligible', public.closeout_eligible(p_event, t.id))
      order by t.team_number nulls last, t.name, t.id) from public.teams t where t.event_id = p_event), '[]'),
    'handoff_items', coalesce((select jsonb_agg(to_jsonb(h) - 'updated_by' order by h.team_id)
      from public.sponsor_handoff_items h where h.event_id = p_event), '[]'),
    'showcase_entries', coalesce((select jsonb_agg(to_jsonb(s) - 'updated_by' order by s.display_order, s.team_id)
      from public.showcase_entries s where s.event_id = p_event), '[]'),
    'rollover_events', coalesce((select jsonb_agg(jsonb_build_object('slug', e.slug, 'name', e.name, 'status', e.status)
      order by e.created_at, e.id) from public.audit_events a join public.events e on e.id = a.target_id
      where a.event_id = p_event and a.action = 'closeout.create_next_year_event'), '[]'),
    'audit_summary', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'created_at', a.created_at)
      order by a.created_at desc, a.id) from (select id, action, created_at from public.audit_events
      where event_id = p_event and action like 'closeout.%' order by created_at desc, id limit 30) a), '[]')
  );
end;
$$;

create function public.closeout_save_settings(p_event uuid, p_user uuid, p_aal text, p_input jsonb)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform public.closeout_is_mfa_organizer(p_event, p_user, p_aal);
  insert into public.closeout_settings (event_id, survey_url, survey_published, recap_summary, recap_published,
    showcase_published, retention_policy_summary, pii_retention_until, handover_owner, handover_notes, updated_by)
  values (p_event, nullif(trim(p_input->>'survey_url'), ''), coalesce((p_input->>'survey_published')::boolean, false),
    coalesce(trim(p_input->>'recap_summary'), ''), coalesce((p_input->>'recap_published')::boolean, false),
    coalesce((p_input->>'showcase_published')::boolean, false), coalesce(trim(p_input->>'retention_policy_summary'), ''),
    nullif(p_input->>'pii_retention_until', '')::timestamptz, coalesce(trim(p_input->>'handover_owner'), ''),
    coalesce(trim(p_input->>'handover_notes'), ''), p_user)
  on conflict (event_id) do update set
    survey_url = excluded.survey_url, survey_published = excluded.survey_published,
    recap_summary = excluded.recap_summary, recap_published = excluded.recap_published,
    showcase_published = excluded.showcase_published, retention_policy_summary = excluded.retention_policy_summary,
    pii_retention_until = excluded.pii_retention_until, handover_owner = excluded.handover_owner,
    handover_notes = excluded.handover_notes, updated_by = p_user, updated_at = now();

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id)
  values (p_event, p_user, 'closeout.save_settings', 'event', p_event);
end;
$$;

create function public.closeout_upsert_handoff(p_event uuid, p_user uuid, p_aal text, p_team_id uuid, p_input jsonb)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform public.closeout_is_mfa_organizer(p_event, p_user, p_aal);
  if not public.closeout_eligible(p_event, p_team_id) then
    raise exception 'Only finalist or award-winning teams are eligible for handoff.';
  end if;

  insert into public.sponsor_handoff_items as h (event_id, team_id, team_consent_verified, team_consent_note,
    team_consent_verified_at, security_review_passed, security_review_note, security_review_passed_at,
    agreement_scope_verified, sponsor_repo_access_approved, sponsor_repo_access_scope, sponsor_access_granted_at,
    public_repo_visibility_approved, public_repo_url, handoff_notes, updated_by)
  values (p_event, p_team_id, coalesce((p_input->>'team_consent_verified')::boolean, false),
    coalesce(trim(p_input->>'team_consent_note'), ''), case when (p_input->>'team_consent_verified')::boolean then now() end,
    coalesce((p_input->>'security_review_passed')::boolean, false), coalesce(trim(p_input->>'security_review_note'), ''),
    case when (p_input->>'security_review_passed')::boolean then now() end,
    coalesce((p_input->>'agreement_scope_verified')::boolean, false),
    coalesce((p_input->>'sponsor_repo_access_approved')::boolean, false), coalesce(p_input->>'sponsor_repo_access_scope', 'none'),
    case when (p_input->>'sponsor_access_granted')::boolean then now() end,
    coalesce((p_input->>'public_repo_visibility_approved')::boolean, false), nullif(trim(p_input->>'public_repo_url'), ''),
    coalesce(trim(p_input->>'handoff_notes'), ''), p_user)
  on conflict (event_id, team_id) do update set
    team_consent_verified = excluded.team_consent_verified, team_consent_note = excluded.team_consent_note,
    team_consent_verified_at = case when excluded.team_consent_verified then coalesce(h.team_consent_verified_at, now()) end,
    security_review_passed = excluded.security_review_passed, security_review_note = excluded.security_review_note,
    security_review_passed_at = case when excluded.security_review_passed then coalesce(h.security_review_passed_at, now()) end,
    agreement_scope_verified = excluded.agreement_scope_verified,
    sponsor_repo_access_approved = excluded.sponsor_repo_access_approved,
    sponsor_repo_access_scope = excluded.sponsor_repo_access_scope,
    sponsor_access_granted_at = case when excluded.sponsor_access_granted_at is not null then
      case when h.sponsor_repo_access_scope = excluded.sponsor_repo_access_scope
      then coalesce(h.sponsor_access_granted_at, now()) else now() end end,
    public_repo_visibility_approved = excluded.public_repo_visibility_approved, public_repo_url = excluded.public_repo_url,
    handoff_notes = excluded.handoff_notes, updated_by = p_user, updated_at = now();

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_event, p_user, 'closeout.upsert_handoff', 'team', p_team_id,
    (select jsonb_build_object('sponsor_repo_access_approved', sponsor_repo_access_approved,
      'sponsor_repo_access_scope', sponsor_repo_access_scope, 'access_granted', sponsor_access_granted_at is not null,
      'public_repo_visibility_approved', public_repo_visibility_approved)
      from public.sponsor_handoff_items where event_id = p_event and team_id = p_team_id));
end;
$$;

create function public.closeout_upsert_showcase_entry(p_event uuid, p_user uuid, p_aal text, p_team_id uuid, p_input jsonb)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform public.closeout_is_mfa_organizer(p_event, p_user, p_aal);
  if not public.closeout_eligible(p_event, p_team_id) then
    raise exception 'Only finalist or award-winning products can be showcased.';
  end if;

  insert into public.showcase_entries (event_id, team_id, product_title, approved_summary, award_label,
    walkthrough_url, demo_url, public_repo_url, team_consented, organizer_approved, display_order, updated_by)
  values (p_event, p_team_id, coalesce(trim(p_input->>'product_title'), ''), coalesce(trim(p_input->>'approved_summary'), ''),
    coalesce(trim(p_input->>'award_label'), ''), nullif(trim(p_input->>'walkthrough_url'), ''),
    nullif(trim(p_input->>'demo_url'), ''), nullif(trim(p_input->>'public_repo_url'), ''),
    coalesce((p_input->>'team_consented')::boolean, false), coalesce((p_input->>'organizer_approved')::boolean, false),
    coalesce((p_input->>'display_order')::integer, 0), p_user)
  on conflict (event_id, team_id) do update set
    product_title = excluded.product_title, approved_summary = excluded.approved_summary, award_label = excluded.award_label,
    walkthrough_url = excluded.walkthrough_url, demo_url = excluded.demo_url, public_repo_url = excluded.public_repo_url,
    team_consented = excluded.team_consented, organizer_approved = excluded.organizer_approved,
    display_order = excluded.display_order, updated_by = p_user, updated_at = now();

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_event, p_user, 'closeout.upsert_showcase', 'team', p_team_id,
    (select jsonb_build_object('team_consented', team_consented, 'organizer_approved', organizer_approved)
      from public.showcase_entries where event_id = p_event and team_id = p_team_id));
end;
$$;

create function public.closeout_record_pii_purge(p_event uuid, p_user uuid, p_aal text, p_note text)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_note text;
begin
  perform public.closeout_is_mfa_organizer(p_event, p_user, p_aal);
  v_note := public.tr_require_reason(p_note);
  insert into public.closeout_settings (event_id, pii_purged_at, updated_by)
  values (p_event, now(), p_user)
  on conflict (event_id) do update set pii_purged_at = now(),
    updated_by = p_user, updated_at = now();

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason)
  values (p_event, p_user, 'closeout.record_pii_purge', 'event', p_event, v_note);
end;
$$;

create function public.closeout_archive_event(p_event uuid, p_user uuid, p_aal text, p_note text)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_note text;
begin
  perform public.closeout_is_mfa_organizer(p_event, p_user, p_aal);
  v_note := public.tr_require_reason(p_note);
  update public.events set status = 'archived', registration_enabled = false where id = p_event;
  insert into public.closeout_settings (event_id, event_archived_at, event_archived_by, updated_by)
  values (p_event, now(), p_user, p_user)
  on conflict (event_id) do update set event_archived_at = coalesce(closeout_settings.event_archived_at, now()),
    event_archived_by = coalesce(closeout_settings.event_archived_by, p_user), updated_by = p_user, updated_at = now();

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason)
  values (p_event, p_user, 'closeout.archive_event', 'event', p_event, v_note);
end;
$$;

create function public.closeout_create_next_year_event(p_event uuid, p_user uuid, p_aal text, p_new_slug text, p_new_name text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  v_new uuid;
begin
  perform public.closeout_is_mfa_organizer(p_event, p_user, p_aal);
  if p_new_slug is null or length(p_new_slug) > 80 or p_new_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      or p_new_name is null or length(trim(p_new_name)) not between 1 and 160 then
    raise exception 'Enter a valid next-year event slug and name.';
  end if;

  insert into public.events (slug, name, term_label, tagline, hero_summary, timezone,
    max_registered_participants, waitlist_enabled)
  select p_new_slug, trim(p_new_name), trim(p_new_name), tagline, hero_summary, timezone,
    max_registered_participants, waitlist_enabled from public.events where id = p_event
  returning id into v_new;

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id)
  values (p_event, p_user, 'closeout.create_next_year_event', 'event', v_new);
  return v_new;
end;
$$;

create function public.closeout_log_export(p_event uuid, p_user uuid, p_aal text, p_export_type text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  perform public.closeout_is_mfa_organizer(p_event, p_user, p_aal);
  if p_export_type is null or p_export_type not in ('handoff_csv', 'archive_json') then
    raise exception 'Unknown closeout export.';
  end if;
  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_event, p_user, 'closeout.export', 'event', p_event, jsonb_build_object('export_type', p_export_type));
end;
$$;

create function public.closeout_public_showcase(p_event uuid)
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'showcase_published', coalesce(c.showcase_published, false),
    'recap_summary', case when c.recap_published then c.recap_summary end,
    'survey_url', case when c.survey_published then c.survey_url end,
    'entries', case when c.showcase_published then coalesce((
      select jsonb_agg(jsonb_build_object('team_number', t.team_number,
        'team_name', t.name, 'product_title', s.product_title, 'approved_summary', s.approved_summary,
        'award_label', s.award_label, 'walkthrough_url', s.walkthrough_url, 'demo_url', s.demo_url,
        'public_repo_url', case when h.public_repo_visibility_approved and h.public_repo_url = s.public_repo_url
          then s.public_repo_url end) order by s.display_order, t.team_number, t.id)
      from public.showcase_entries s join public.teams t on t.id = s.team_id and t.event_id = s.event_id
      left join public.sponsor_handoff_items h on h.event_id = s.event_id and h.team_id = s.team_id
      where s.event_id = p_event and s.team_consented and s.organizer_approved
        and public.closeout_eligible(p_event, s.team_id)
    ), '[]') else '[]'::jsonb end
  )
  from (select p_event as id) e left join public.closeout_settings c on c.event_id = e.id;
$$;

revoke all on function public.closeout_organizer_state(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.closeout_organizer_state(uuid, uuid, text) to service_role;
revoke all on function public.closeout_save_settings(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.closeout_save_settings(uuid, uuid, text, jsonb) to service_role;
revoke all on function public.closeout_upsert_handoff(uuid, uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.closeout_upsert_handoff(uuid, uuid, text, uuid, jsonb) to service_role;
revoke all on function public.closeout_upsert_showcase_entry(uuid, uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.closeout_upsert_showcase_entry(uuid, uuid, text, uuid, jsonb) to service_role;
revoke all on function public.closeout_record_pii_purge(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.closeout_record_pii_purge(uuid, uuid, text, text) to service_role;
revoke all on function public.closeout_archive_event(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.closeout_archive_event(uuid, uuid, text, text) to service_role;
revoke all on function public.closeout_create_next_year_event(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.closeout_create_next_year_event(uuid, uuid, text, text, text) to service_role;
revoke all on function public.closeout_log_export(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.closeout_log_export(uuid, uuid, text, text) to service_role;
revoke all on function public.closeout_public_showcase(uuid) from public, anon, authenticated;
grant execute on function public.closeout_public_showcase(uuid) to service_role;

revoke all on function public.closeout_is_mfa_organizer(uuid, uuid, text),
  public.closeout_eligible(uuid, uuid), public.closeout_https(text) from public, anon, authenticated;
