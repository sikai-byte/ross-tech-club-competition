create table public.finals_settings (
  event_id uuid primary key references public.events(id) on delete cascade,
  submission_due_at timestamptz not null,
  live_demo_requested boolean not null default false,
  opened_at timestamptz,
  results_published_at timestamptz,
  gallery_published_at timestamptz
);

create table public.finals_schedule (
  event_id uuid not null references public.finals_settings(event_id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  slot_order integer not null check (slot_order > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  room text not null default '' check (char_length(room) <= 200),
  notes text not null default '' check (char_length(notes) <= 1000),
  primary key (event_id, team_id),
  check (ends_at > starts_at)
);

create table public.finals_submissions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.finals_settings(event_id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  version integer not null check (version > 0),
  created_at timestamptz not null,
  late boolean not null,
  repo_url text not null check (
    char_length(repo_url) <= 2000
    and repo_url ~* '^https://(www\.)?github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+([/?#][^[:space:]\\]*)?$'
  ),
  walkthrough_url text not null check (
    char_length(walkthrough_url) <= 2000
    and walkthrough_url ~* '^https://[^[:space:]\\/@?#]+(:[0-9]+)?([/?#][^[:space:]\\]*)?$'
  ),
  live_demo_url text check (
    live_demo_url is null or (
      char_length(live_demo_url) <= 2000
      and live_demo_url ~* '^https://[^[:space:]\\/@?#]+(:[0-9]+)?([/?#][^[:space:]\\]*)?$'
    )
  ),
  demo_instructions text not null default '' check (char_length(demo_instructions) <= 4000),
  access_checked_at timestamptz,
  access_notes text not null default '' check (char_length(access_notes) <= 1000),
  frozen_at timestamptz,
  unique (event_id, team_id, version)
);

create table public.finals_rubrics (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.finals_settings(event_id) on delete cascade,
  version integer not null check (version > 0),
  weights integer[] not null check (
    array_lower(weights, 1) = 1 and array_upper(weights, 1) = 5
    and weights[1] between 1 and 100 and weights[2] between 1 and 100
    and weights[3] between 1 and 100 and weights[4] between 1 and 100 and weights[5] between 1 and 100
    and array_position(weights, null) is null
    and weights[1] + weights[2] + weights[3] + weights[4] + weights[5] = 100
  ),
  unique (event_id, version)
);

create table public.finals_assignments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.finals_settings(event_id) on delete cascade,
  submission_id uuid not null references public.finals_submissions(id) on delete cascade,
  rubric_id uuid not null references public.finals_rubrics(id) on delete restrict,
  judge_id uuid not null references public.profiles(id) on delete restrict,
  due_at timestamptz not null,
  state text not null default 'assigned' check (state in ('assigned', 'conflict', 'recused')),
  reason text,
  scores integer[] check (scores is null or (
    array_lower(scores, 1) = 1 and array_upper(scores, 1) = 5
    and array_position(scores, null) is null and 0 <= all(scores) and 5 >= all(scores)
  )),
  notes text not null default '' check (char_length(notes) <= 4000),
  submitted_at timestamptz check (submitted_at is null or (scores is not null and 1 <= all(scores))),
  unique (submission_id, judge_id)
);

create table public.finals_awards (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.finals_settings(event_id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  category text not null check (category in ('main', 'special')),
  rank_order integer not null default 1 check (rank_order > 0),
  label text not null check (char_length(trim(label)) between 1 and 120),
  cash_amount_cents integer check (cash_amount_cents is null or cash_amount_cents >= 0),
  sponsor_confirmed boolean not null default false,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  unique (event_id, team_id, category, label)
);

create table public.finals_gallery (
  event_id uuid not null references public.finals_settings(event_id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  public_title text not null default '' check (char_length(public_title) <= 160),
  public_summary text not null default '' check (char_length(public_summary) <= 2000),
  share_walkthrough boolean not null default false,
  share_live_demo boolean not null default false,
  team_consented_at timestamptz,
  team_consented_by uuid references public.profiles(id) on delete set null,
  organizer_approved_at timestamptz,
  organizer_approved_by uuid references public.profiles(id) on delete set null,
  primary key (event_id, team_id)
);

alter table public.finals_settings enable row level security;
alter table public.finals_settings force row level security;
alter table public.finals_schedule enable row level security;
alter table public.finals_schedule force row level security;
alter table public.finals_submissions enable row level security;
alter table public.finals_submissions force row level security;
alter table public.finals_rubrics enable row level security;
alter table public.finals_rubrics force row level security;
alter table public.finals_assignments enable row level security;
alter table public.finals_assignments force row level security;
alter table public.finals_awards enable row level security;
alter table public.finals_awards force row level security;
alter table public.finals_gallery enable row level security;
alter table public.finals_gallery force row level security;

revoke all on public.finals_settings, public.finals_schedule, public.finals_submissions,
  public.finals_rubrics, public.finals_assignments, public.finals_awards, public.finals_gallery
  from public, anon, authenticated;

create function public.finals_total(p_weights integer[], p_scores integer[])
returns numeric language sql immutable strict set search_path = ''
as $$
  select sum(p_weights[i] * p_scores[i]) / 5.0 from generate_series(1, 5) i
  where 1 <= all(p_scores);
$$;

create function public.finals_is_finalist(p_event uuid, p_team uuid)
returns boolean language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.kickoff_finalists f
    join public.teams t on t.id = f.team_id
    where f.team_id = p_team and t.event_id = p_event and t.status in ('registered', 'locked')
  );
$$;

create function public.finals_read(p_event uuid, p_user uuid, p_aal text, p_view text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_settings public.finals_settings;
  v_team uuid;
  v_is_finalist boolean;
  v_is_captain boolean;
begin
  select * into v_settings from public.finals_settings where event_id = p_event;
  case p_view
    when 'gallery' then
      if v_settings.results_published_at is null and v_settings.gallery_published_at is null then
        return null;
      end if;
      return jsonb_build_object(
        'results_published_at', v_settings.results_published_at,
        'gallery_published_at', v_settings.gallery_published_at,
        'awards', case when v_settings.results_published_at is not null then coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', aw.id, 'category', aw.category, 'rank_order', aw.rank_order, 'label', aw.label,
            'cash_amount_cents', aw.cash_amount_cents, 'sponsor_confirmed', aw.sponsor_confirmed,
            'team_number', t.team_number, 'team_name', t.name
          ) order by case when aw.category = 'main' then 0 else 1 end, aw.rank_order, t.team_number)
          from public.finals_awards aw
          join public.teams t on t.id = aw.team_id
          where aw.event_id = p_event and t.status in ('registered', 'locked')
        ), '[]') else '[]'::jsonb end,
        'entries', case when v_settings.gallery_published_at is not null then coalesce((
          select jsonb_agg(jsonb_build_object(
            'team_number', t.team_number, 'team_name', t.name,
            'public_title', g.public_title, 'public_summary', g.public_summary,
            'walkthrough_url', case when g.share_walkthrough then cur.walkthrough_url end,
            'live_demo_url', case when g.share_live_demo then cur.live_demo_url end
          ) order by t.team_number)
          from public.finals_gallery g
          join public.teams t on t.id = g.team_id
          join public.kickoff_finalists kf on kf.team_id = t.id
          left join lateral (
            select s.walkthrough_url, s.live_demo_url
            from public.finals_submissions s
            where s.event_id = p_event and s.team_id = t.id
            order by s.version desc limit 1
          ) cur on true
          where g.event_id = p_event and t.status in ('registered', 'locked')
            and g.team_consented_at is not null and g.organizer_approved_at is not null
        ), '[]') else '[]'::jsonb end
      );
    when 'participant' then
      v_team := public.kickoff_team(p_event, p_user);
      if v_team is null then return null; end if;
      v_is_finalist := public.finals_is_finalist(p_event, v_team);
      v_is_captain := exists (
        select 1 from public.team_memberships m
        where m.team_id = v_team and m.event_id = p_event and m.user_id = p_user
          and m.status = 'accepted' and m.member_role = 'captain'
      );
      return (select jsonb_build_object(
        'number', t.team_number,
        'name', t.name,
        'isFinalist', v_is_finalist,
        'deadline', v_settings.submission_due_at,
        'liveDemoRequested', coalesce(v_settings.live_demo_requested, false),
        'canSubmit', v_is_finalist and v_is_captain
          and v_settings.submission_due_at > now()
          and v_settings.opened_at is null
          and v_settings.results_published_at is null
          and not exists (select 1 from public.finals_submissions s
            where s.event_id = p_event and s.team_id = t.id and s.frozen_at is not null),
        'canManageConsent', v_is_finalist and v_is_captain,
        'schedule', (select jsonb_build_object(
          'slot_order', sc.slot_order, 'starts_at', sc.starts_at, 'ends_at', sc.ends_at,
          'room', sc.room, 'notes', sc.notes)
          from public.finals_schedule sc where sc.event_id = p_event and sc.team_id = t.id),
        'current', (select jsonb_build_object(
          'id', s.id, 'version', s.version, 'created_at', s.created_at, 'late', s.late,
          'repo_url', s.repo_url, 'walkthrough_url', s.walkthrough_url,
          'live_demo_url', s.live_demo_url, 'demo_instructions', s.demo_instructions,
          'access_checked_at', s.access_checked_at)
          from public.finals_submissions s where s.event_id = p_event and s.team_id = t.id
          order by s.version desc limit 1),
        'history', coalesce((select jsonb_agg(jsonb_build_object(
          'id', s.id, 'version', s.version, 'created_at', s.created_at, 'late', s.late,
          'repo_url', s.repo_url, 'walkthrough_url', s.walkthrough_url, 'live_demo_url', s.live_demo_url)
          order by s.version desc)
          from (select id, version, created_at, late, repo_url, walkthrough_url, live_demo_url
            from public.finals_submissions
            where event_id = p_event and team_id = t.id order by version desc offset 1) s), '[]'),
        'gallery', (select jsonb_build_object(
          'public_title', g.public_title, 'public_summary', g.public_summary,
          'share_walkthrough', g.share_walkthrough, 'share_live_demo', g.share_live_demo,
          'team_consented_at', g.team_consented_at, 'organizer_approved_at', g.organizer_approved_at)
          from public.finals_gallery g where g.event_id = p_event and g.team_id = t.id),
        'awards', case when v_settings.results_published_at is not null then coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', aw.id, 'category', aw.category, 'rank_order', aw.rank_order, 'label', aw.label,
            'cash_amount_cents', aw.cash_amount_cents, 'sponsor_confirmed', aw.sponsor_confirmed)
            order by case when aw.category = 'main' then 0 else 1 end, aw.rank_order)
          from public.finals_awards aw where aw.event_id = p_event and aw.team_id = t.id
        ), '[]') else '[]'::jsonb end,
        'resultsPublished', v_settings.results_published_at is not null,
        'galleryPublished', v_settings.gallery_published_at is not null
      ) from public.teams t where t.id = v_team);
    when 'judge' then
      if not public.kickoff_has_role(p_event, p_user, 'judge') then return null; end if;
      return coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', a.id, 'number', t.team_number, 'name', t.name, 'due_at', a.due_at,
          'rubric_version', r.version, 'weights', r.weights, 'scores', a.scores,
          'notes', a.notes, 'submitted_at', a.submitted_at,
          'closed', v_settings.results_published_at is not null,
          'submission', jsonb_build_object(
            'version', s.version, 'created_at', s.created_at,
            'repo_url', s.repo_url, 'walkthrough_url', s.walkthrough_url,
            'live_demo_url', s.live_demo_url, 'demo_instructions', s.demo_instructions,
            'access_notes', s.access_notes
          ),
          'schedule', (select jsonb_build_object(
            'slot_order', sc.slot_order, 'starts_at', sc.starts_at, 'ends_at', sc.ends_at,
            'room', sc.room, 'notes', sc.notes)
            from public.finals_schedule sc where sc.event_id = p_event and sc.team_id = t.id)
        ) order by coalesce((select sc.slot_order from public.finals_schedule sc
            where sc.event_id = p_event and sc.team_id = t.id), 9999), a.due_at, t.team_number)
        from public.finals_assignments a
        join public.finals_submissions s on s.id = a.submission_id
        join public.teams t on t.id = s.team_id
        join public.finals_rubrics r on r.id = a.rubric_id
        where a.event_id = p_event and a.judge_id = p_user and a.state = 'assigned'
          and s.access_checked_at is not null and t.status in ('registered', 'locked')
          and public.finals_is_finalist(p_event, t.id)
          and v_settings.opened_at is not null
          and not exists (select 1 from public.finals_submissions n where n.event_id = p_event
            and n.team_id = s.team_id and n.version > s.version)
      ), '[]');
    when 'organizer' then
      perform public.kickoff_require_organizer(p_event, p_user, p_aal);
      return jsonb_build_object(
        'settings', case when v_settings.event_id is not null then to_jsonb(v_settings) end,
        'rubrics', coalesce((select jsonb_agg(to_jsonb(r) order by version desc)
          from public.finals_rubrics r where event_id = p_event), '[]'),
        'judges', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email) order by p.email)
          from public.profiles p join public.role_assignments ra on ra.user_id = p.id
          where ra.event_id = p_event and ra.role = 'judge' and ra.revoked_at is null), '[]'),
        'awards', coalesce((select jsonb_agg(jsonb_build_object(
          'id', aw.id, 'team_id', aw.team_id, 'team_number', t.team_number, 'team_name', t.name,
          'category', aw.category, 'rank_order', aw.rank_order, 'label', aw.label,
          'cash_amount_cents', aw.cash_amount_cents, 'sponsor_confirmed', aw.sponsor_confirmed,
          'notes', aw.notes
        ) order by case when aw.category = 'main' then 0 else 1 end, aw.rank_order, t.team_number)
          from public.finals_awards aw join public.teams t on t.id = aw.team_id
          where aw.event_id = p_event), '[]'),
        'teams', coalesce((select jsonb_agg(jsonb_build_object(
          'id', t.id, 'number', t.team_number, 'name', t.name,
          'confirmed', t.status in ('registered', 'locked'),
          'isFinalist', public.finals_is_finalist(p_event, t.id),
          'schedule', (select jsonb_build_object(
            'slot_order', sc.slot_order, 'starts_at', sc.starts_at, 'ends_at', sc.ends_at,
            'room', sc.room, 'notes', sc.notes)
            from public.finals_schedule sc where sc.event_id = p_event and sc.team_id = t.id),
          'versions', coalesce((select jsonb_agg(to_jsonb(s) order by version desc)
            from public.finals_submissions s where s.event_id = p_event and s.team_id = t.id), '[]'),
          'reviews', coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object(
            'email', p.email, 'total', public.finals_total(r.weights, a.scores),
            'eligible', a.state = 'assigned' and t.status in ('registered', 'locked')
              and public.finals_is_finalist(p_event, t.id)
              and public.kickoff_has_role(p_event, a.judge_id, 'judge')
          ) order by p.email) from public.finals_assignments a
          join public.profiles p on p.id = a.judge_id join public.finals_rubrics r on r.id = a.rubric_id
          join public.finals_submissions sub on sub.id = a.submission_id
          where a.event_id = p_event and sub.team_id = t.id), '[]'),
          'gallery', (select jsonb_build_object(
            'public_title', g.public_title, 'public_summary', g.public_summary,
            'share_walkthrough', g.share_walkthrough, 'share_live_demo', g.share_live_demo,
            'team_consented_at', g.team_consented_at, 'organizer_approved_at', g.organizer_approved_at)
            from public.finals_gallery g where g.event_id = p_event and g.team_id = t.id),
          'awards', coalesce((select jsonb_agg(to_jsonb(aw)
            order by case when aw.category = 'main' then 0 else 1 end, aw.rank_order)
            from public.finals_awards aw where aw.event_id = p_event and aw.team_id = t.id), '[]')
        ) order by coalesce((select sc.slot_order from public.finals_schedule sc
            where sc.event_id = p_event and sc.team_id = t.id), 9999), t.team_number)
          from public.teams t where t.event_id = p_event and (
            exists (select 1 from public.kickoff_finalists kf where kf.team_id = t.id)
            or exists (select 1 from public.finals_submissions s where s.event_id = p_event and s.team_id = t.id)
            or exists (select 1 from public.finals_awards aw where aw.event_id = p_event and aw.team_id = t.id)
          )), '[]')
      );
    else return null;
  end case;
end;
$$;

create function public.finals_mutate(p_event uuid, p_user uuid, p_aal text, p_action text, p_input jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_settings public.finals_settings;
  v_submission public.finals_submissions;
  v_assignment public.finals_assignments;
  v_gallery public.finals_gallery;
  v_team uuid;
  v_rubric uuid;
  v_judge uuid;
  v_target uuid;
  v_reason text;
  v_now timestamptz;
  v_due timestamptz;
  v_starts timestamptz;
  v_ends timestamptz;
  v_values integer[];
  v_live_demo text;
  v_consent boolean;
  v_cash integer;
  v_meta jsonb := '{}';
begin
  if p_action in ('submit_links', 'update_consent') then
    if not public.kickoff_has_role(p_event, p_user, 'participant') then raise exception 'Forbidden.'; end if;
  elsif p_action in ('draft_review', 'submit_review', 'recuse') then
    if not public.kickoff_has_role(p_event, p_user, 'judge') then raise exception 'Forbidden.'; end if;
  end if;
  perform public.tr_lock_event(p_event);
  if p_action not in ('submit_links', 'update_consent', 'draft_review', 'submit_review', 'recuse') then
    perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  end if;
  v_now := clock_timestamp();
  select * into v_settings from public.finals_settings where event_id = p_event;
  if not found and p_action <> 'configure' then raise exception 'Set the finals submission deadline first.'; end if;

  if v_settings.results_published_at is not null and p_action not in (
    'update_consent', 'approve_gallery', 'revoke_gallery', 'publish_gallery'
  ) then
    raise exception 'Finals results are already published.';
  end if;

  case p_action
    when 'configure' then
      v_due := (p_input->>'due')::timestamptz;
      if v_due is null or v_settings.opened_at is not null or (
        exists (select 1 from public.finals_submissions where event_id = p_event)
        and (
          v_settings.submission_due_at is distinct from v_due
          or v_settings.live_demo_requested is distinct from coalesce((p_input->>'live_demo_requested')::boolean, false)
        )
      ) then
        raise exception 'Set submission settings before accepting finalist submissions.';
      end if;
      insert into public.finals_settings (event_id, submission_due_at, live_demo_requested)
        values (p_event, v_due, coalesce((p_input->>'live_demo_requested')::boolean, false))
        on conflict (event_id) do update set
          submission_due_at = excluded.submission_due_at,
          live_demo_requested = excluded.live_demo_requested;
      v_meta := jsonb_build_object(
        'due_at', v_due,
        'live_demo_requested', coalesce((p_input->>'live_demo_requested')::boolean, false)
      );

    when 'submit_links', 'override_links' then
      if p_action = 'submit_links' then
        v_team := public.kickoff_team(p_event, p_user);
        if v_team is null or not public.finals_is_finalist(p_event, v_team)
          or not exists (select 1 from public.team_memberships m where m.event_id = p_event
            and m.team_id = v_team and m.user_id = p_user and m.status = 'accepted' and m.member_role = 'captain')
          then raise exception 'Only the finalist team captain may submit.'; end if;
        if v_settings.opened_at is not null or v_now >= v_settings.submission_due_at then
          raise exception 'The finals submission deadline has passed.';
        end if;
        if (p_input->'private_repo_confirmed') is distinct from 'true'::jsonb then
          raise exception 'Confirm that your repository remains private pending organizer review.';
        end if;
      else
        v_team := (p_input->>'team')::uuid;
        v_reason := public.tr_require_reason(p_input->>'reason');
        if v_now < v_settings.submission_due_at then
          raise exception 'Override is only available after the deadline.';
        end if;
      end if;
      perform 1 from public.teams where id = v_team and event_id = p_event
        and status in ('registered', 'locked') and team_number is not null for update;
      if not found or not public.finals_is_finalist(p_event, v_team) then
        raise exception 'Finalist team not found.';
      end if;
      if exists (select 1 from public.finals_submissions s
        where s.event_id = p_event and s.team_id = v_team and s.frozen_at is not null)
        then raise exception 'This submission is frozen because finals judging has been assigned.'; end if;
      v_live_demo := nullif(trim(coalesce(p_input->>'live_demo_url', '')), '');
      if v_settings.live_demo_requested and v_live_demo is null then
        raise exception 'A live demo URL is required by the organizers.';
      end if;
      insert into public.finals_submissions (
        event_id, team_id, version, created_at, late, repo_url, walkthrough_url, live_demo_url, demo_instructions
      )
      select p_event, v_team, coalesce(max(version), 0) + 1, v_now,
        v_now >= v_settings.submission_due_at,
        trim(coalesce(p_input->>'repo_url', '')),
        trim(coalesce(p_input->>'walkthrough_url', '')),
        v_live_demo,
        trim(coalesce(p_input->>'demo_instructions', ''))
      from public.finals_submissions where event_id = p_event and team_id = v_team
      returning * into v_submission;
      update public.finals_gallery
         set organizer_approved_at = null,
             organizer_approved_by = null
       where event_id = p_event and team_id = v_team;
      v_target := v_submission.id;
      v_meta := jsonb_build_object('team_id', v_team, 'version', v_submission.version, 'late', v_submission.late);

    when 'schedule' then
      v_team := (p_input->>'team')::uuid;
      if not public.finals_is_finalist(p_event, v_team) then raise exception 'Finalist team not found.'; end if;
      v_starts := (p_input->>'starts_at')::timestamptz;
      v_ends := (p_input->>'ends_at')::timestamptz;
      if v_starts is null or v_ends is null or v_ends <= v_starts then
        raise exception 'Demo end time must be after start time.';
      end if;
      insert into public.finals_schedule (event_id, team_id, slot_order, starts_at, ends_at, room, notes)
      values (
        p_event, v_team, (p_input->>'slot_order')::integer, v_starts, v_ends,
        trim(coalesce(p_input->>'room', '')), trim(coalesce(p_input->>'notes', ''))
      )
      on conflict (event_id, team_id) do update set
        slot_order = excluded.slot_order,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        room = excluded.room,
        notes = excluded.notes;
      v_target := v_team;
      v_meta := jsonb_build_object('slot_order', (p_input->>'slot_order')::integer, 'starts_at', v_starts, 'ends_at', v_ends);

    when 'rubric' then
      if v_settings.opened_at is not null then raise exception 'The rubric is locked after finals judging opens.'; end if;
      select array_agg(value::integer order by ord) into v_values
        from jsonb_array_elements_text(p_input->'weights') with ordinality as j(value, ord);
      insert into public.finals_rubrics (event_id, version, weights)
        select p_event, coalesce(max(version), 0) + 1, v_values from public.finals_rubrics where event_id = p_event
        returning id into v_target;
      update public.finals_assignments set rubric_id = v_target where event_id = p_event;

    when 'check_access', 'assign', 'conflict' then
      select s.* into v_submission from public.finals_submissions s
        join public.teams t on t.id = s.team_id
        where s.id = (p_input->>'submission')::uuid and s.event_id = p_event
          and t.status in ('registered', 'locked') and public.finals_is_finalist(p_event, t.id)
          and not exists (select 1 from public.finals_submissions n where n.event_id = p_event
            and n.team_id = s.team_id and n.version > s.version);
      if not found or v_now < v_settings.submission_due_at then
        raise exception 'Choose a current finalist submission after the submission deadline.';
      end if;
      v_target := v_submission.id;
      if p_action = 'check_access' then
        update public.finals_submissions
           set access_checked_at = v_now,
               access_notes = trim(coalesce(p_input->>'access_notes', ''))
         where id = v_target;
        v_meta := jsonb_build_object('team_id', v_submission.team_id, 'version', v_submission.version);
      else
        select id into v_rubric from public.finals_rubrics where event_id = p_event order by version desc limit 1;
        if v_rubric is null then raise exception 'Save a finals rubric version first.'; end if;
        if p_action = 'assign' and v_submission.access_checked_at is null then
          raise exception 'Check repository and link accessibility before assigning judges.';
        end if;
        if p_action = 'assign' and v_settings.live_demo_requested and v_submission.live_demo_url is null then
          raise exception 'This submission is missing the required live demo URL.';
        end if;
        v_judge := (p_input->>'judge')::uuid;
        if not public.kickoff_has_role(p_event, v_judge, 'judge') then raise exception 'Active judge not found.'; end if;
        if p_action = 'assign' and exists (select 1 from public.finals_assignments a
          join public.finals_submissions s on s.id = a.submission_id
          where a.event_id = p_event and s.team_id = v_submission.team_id and a.judge_id = v_judge and a.state = 'conflict')
          then raise exception 'This judge has a recorded conflict with the team.'; end if;
        v_due := (p_input->>'due')::timestamptz;
        if v_due is null or v_due <= greatest(v_now, v_settings.submission_due_at) then
          raise exception 'Enter a future review due date.';
        end if;
        if p_action = 'conflict' then v_reason := public.tr_require_reason(p_input->>'reason'); end if;
        insert into public.finals_assignments (event_id, submission_id, rubric_id, judge_id, due_at, state, reason)
          values (p_event, v_submission.id, v_rubric, v_judge, v_due,
            case when p_action = 'assign' then 'assigned' else 'conflict' end, v_reason)
          returning id into v_target;
        if p_action = 'assign' then
          update public.finals_submissions set frozen_at = coalesce(frozen_at, v_now) where id = v_submission.id;
        end if;
      end if;

    when 'open' then
      if v_settings.opened_at is not null or v_now < v_settings.submission_due_at
        or not exists (select 1 from public.finals_rubrics where event_id = p_event)
        or exists (select 1 from public.finals_assignments a
          join public.finals_submissions s on s.id = a.submission_id join public.teams t on t.id = s.team_id
          where a.event_id = p_event and a.state = 'assigned' and a.due_at <= v_now
            and t.status in ('registered', 'locked') and public.finals_is_finalist(p_event, t.id))
        then raise exception 'Opening requires a closed deadline, a rubric and future assignment due dates.'; end if;
      update public.finals_settings set opened_at = v_now where event_id = p_event;

    when 'draft_review', 'submit_review', 'recuse', 'reopen', 'exclude', 'reschedule' then
      v_target := (p_input->>'id')::uuid;
      select a.* into v_assignment from public.finals_assignments a
        join public.finals_submissions s on s.id = a.submission_id join public.teams t on t.id = s.team_id
        where a.id = v_target and a.event_id = p_event and t.status in ('registered', 'locked')
          and public.finals_is_finalist(p_event, t.id)
          and not exists (select 1 from public.finals_submissions n where n.event_id = p_event
            and n.team_id = s.team_id and n.version > s.version);
      if not found then raise exception 'Review not found.'; end if;
      if p_action in ('draft_review', 'submit_review', 'recuse') then
        if v_assignment.judge_id <> p_user or v_assignment.state <> 'assigned' or v_settings.opened_at is null
          or not public.kickoff_has_role(p_event, p_user, 'judge') then raise exception 'Review not found.'; end if;
        if p_action = 'recuse' then
          v_reason := public.tr_require_reason(p_input->>'reason');
          update public.finals_assignments set state = 'recused', reason = v_reason where id = v_target;
        else
          if v_assignment.submitted_at is not null or v_now >= v_assignment.due_at then
            raise exception 'This scorecard is locked or past due.';
          end if;
          select array_agg(value::integer order by ord) into v_values
            from jsonb_array_elements_text(p_input->'scores') with ordinality as j(value, ord);
          if coalesce(array_length(v_values, 1), 0) <> 5 or exists (select 1 from unnest(v_values) v
            where v is null or v < 0 or v > 5 or (p_action = 'submit_review' and v = 0))
            then raise exception 'Enter valid rubric scores; submission requires all five.'; end if;
          update public.finals_assignments set scores = v_values, notes = coalesce(p_input->>'notes', ''),
            submitted_at = case when p_action = 'submit_review' then v_now end where id = v_target;
        end if;
      else
        v_reason := public.tr_require_reason(p_input->>'reason');
        if p_action = 'exclude' then
          if v_assignment.state <> 'assigned' then raise exception 'Review is already excluded.'; end if;
          update public.finals_assignments set state = 'conflict', reason = v_reason where id = v_target;
        else
          v_due := (p_input->>'due')::timestamptz;
          if v_assignment.state <> 'assigned' or v_due is null or v_due <= v_now
            or (p_action = 'reopen' and v_assignment.submitted_at is null)
            or (p_action = 'reschedule' and v_assignment.submitted_at is not null)
            then raise exception 'Choose an eligible review and future due date.'; end if;
          update public.finals_assignments set submitted_at = null, due_at = v_due where id = v_target;
          v_meta := jsonb_build_object('due_at', v_due);
        end if;
      end if;

    when 'save_award' then
      if v_settings.opened_at is null then raise exception 'Open finals judging before recording awards.'; end if;
      v_team := (p_input->>'team')::uuid;
      if not public.finals_is_finalist(p_event, v_team) then raise exception 'Finalist team not found.'; end if;
      v_cash := case when nullif(trim(coalesce(p_input->>'cash_amount_cents', '')), '') is null
        then null else (p_input->>'cash_amount_cents')::integer end;
      insert into public.finals_awards (
        event_id, team_id, category, rank_order, label, cash_amount_cents, sponsor_confirmed, notes
      )
      values (
        p_event, v_team, trim(p_input->>'category'), coalesce((p_input->>'rank_order')::integer, 1),
        trim(p_input->>'label'), v_cash, coalesce((p_input->>'sponsor_confirmed')::boolean, false),
        trim(coalesce(p_input->>'notes', ''))
      )
      on conflict (event_id, team_id, category, label) do update set
        rank_order = excluded.rank_order,
        cash_amount_cents = excluded.cash_amount_cents,
        sponsor_confirmed = excluded.sponsor_confirmed,
        notes = excluded.notes
      returning id into v_target;
      v_meta := jsonb_build_object(
        'team_id', v_team, 'category', trim(p_input->>'category'), 'label', trim(p_input->>'label'),
        'cash_amount_cents', v_cash, 'sponsor_confirmed', coalesce((p_input->>'sponsor_confirmed')::boolean, false)
      );

    when 'remove_award' then
      v_target := (p_input->>'id')::uuid;
      delete from public.finals_awards where id = v_target and event_id = p_event;
      if not found then raise exception 'Award not found.'; end if;

    when 'publish_results' then
      if v_settings.opened_at is null then raise exception 'Open finals judging before publishing results.'; end if;
      v_reason := public.tr_require_reason(p_input->>'reason');
      if exists (
        select 1 from public.finals_awards aw join public.teams t on t.id = aw.team_id
        where aw.event_id = p_event and (t.status not in ('registered', 'locked') or not public.finals_is_finalist(p_event, t.id))
      ) then
        raise exception 'Remove ineligible teams from the awards list before publishing.';
      end if;
      update public.finals_settings set results_published_at = v_now where event_id = p_event;

    when 'update_consent' then
      v_team := public.kickoff_team(p_event, p_user);
      if v_team is null or not public.finals_is_finalist(p_event, v_team)
        or not exists (select 1 from public.team_memberships m where m.event_id = p_event
          and m.team_id = v_team and m.user_id = p_user and m.status = 'accepted' and m.member_role = 'captain')
        then raise exception 'Only the finalist team captain may update public showcase consent.'; end if;
      v_consent := coalesce((p_input->>'consent')::boolean, false);
      if v_consent and char_length(trim(coalesce(p_input->>'public_title', ''))) = 0 then
        raise exception 'Enter a public project title before consenting to the finalist gallery.';
      end if;
      insert into public.finals_gallery (
        event_id, team_id, public_title, public_summary, share_walkthrough, share_live_demo,
        team_consented_at, team_consented_by, organizer_approved_at, organizer_approved_by
      )
      values (
        p_event, v_team,
        trim(coalesce(p_input->>'public_title', '')),
        trim(coalesce(p_input->>'public_summary', '')),
        v_consent and coalesce((p_input->>'share_walkthrough')::boolean, false),
        v_consent and coalesce((p_input->>'share_live_demo')::boolean, false),
        case when v_consent then v_now end,
        case when v_consent then p_user end,
        null, null
      )
      on conflict (event_id, team_id) do update set
        public_title = excluded.public_title,
        public_summary = excluded.public_summary,
        share_walkthrough = excluded.share_walkthrough,
        share_live_demo = excluded.share_live_demo,
        team_consented_at = excluded.team_consented_at,
        team_consented_by = excluded.team_consented_by,
        organizer_approved_at = null,
        organizer_approved_by = null;
      v_target := v_team;
      v_meta := jsonb_build_object('consented', v_consent);

    when 'approve_gallery', 'revoke_gallery' then
      v_team := (p_input->>'team')::uuid;
      v_reason := public.tr_require_reason(p_input->>'reason');
      if not public.finals_is_finalist(p_event, v_team) then raise exception 'Finalist team not found.'; end if;
      select * into v_gallery from public.finals_gallery where event_id = p_event and team_id = v_team;
      if p_action = 'approve_gallery' then
        if not found or v_gallery.team_consented_at is null then
          raise exception 'Team consent is required before approving public gallery materials.';
        end if;
        update public.finals_gallery
           set organizer_approved_at = v_now, organizer_approved_by = p_user
         where event_id = p_event and team_id = v_team;
      else
        if not found then raise exception 'Gallery entry not found.'; end if;
        update public.finals_gallery
           set organizer_approved_at = null, organizer_approved_by = null
         where event_id = p_event and team_id = v_team;
      end if;
      v_target := v_team;

    when 'publish_gallery' then
      v_reason := public.tr_require_reason(p_input->>'reason');
      if coalesce((p_input->>'publish')::boolean, true) then
        update public.finals_settings set gallery_published_at = v_now where event_id = p_event;
      else
        update public.finals_settings set gallery_published_at = null where event_id = p_event;
      end if;
      v_meta := jsonb_build_object('published', coalesce((p_input->>'publish')::boolean, true));

    else raise exception 'Unknown Finals action.';
  end case;

  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason, metadata)
    values (p_event, p_user, 'finals.' || p_action, 'finals', v_target, v_reason, v_meta);
end;
$$;

revoke execute on function public.finals_total(integer[], integer[]),
  public.finals_is_finalist(uuid, uuid),
  public.finals_read(uuid, uuid, text, text),
  public.finals_mutate(uuid, uuid, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.finals_read(uuid, uuid, text, text),
  public.finals_mutate(uuid, uuid, text, text, jsonb) to service_role;

create function public.finals_audit_export(p_event uuid, p_user uuid, p_aal text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  insert into public.audit_events (event_id, actor_user_id, action, target_type)
    values (p_event, p_user, 'finals.export', 'finals');
end;
$$;

revoke execute on function public.finals_audit_export(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.finals_audit_export(uuid, uuid, text) to service_role;
