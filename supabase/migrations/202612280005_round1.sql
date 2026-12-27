create table public.round1_settings (
  event_id uuid primary key references public.events(id) on delete cascade,
  submission_due_at timestamptz not null,
  opened_at timestamptz,
  published_at timestamptz
);

create table public.round1_submissions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.round1_settings(event_id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  version integer not null check (version > 0),
  created_at timestamptz not null,
  late boolean not null,
  pages integer not null check (pages between 1 and 5),
  anonymity_checked_at timestamptz,
  frozen_at timestamptz,
  unique (event_id, team_id, version)
);

create table public.round1_rubrics (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.round1_settings(event_id) on delete cascade,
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

create table public.round1_assignments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.round1_settings(event_id) on delete cascade,
  submission_id uuid not null references public.round1_submissions(id) on delete cascade,
  rubric_id uuid not null references public.round1_rubrics(id) on delete restrict,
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

create table public.round1_selections (
  event_id uuid not null references public.round1_settings(event_id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  primary key (event_id, team_id)
);

alter table public.round1_settings enable row level security;
alter table public.round1_settings force row level security;
alter table public.round1_submissions enable row level security;
alter table public.round1_submissions force row level security;
alter table public.round1_rubrics enable row level security;
alter table public.round1_rubrics force row level security;
alter table public.round1_assignments enable row level security;
alter table public.round1_assignments force row level security;
alter table public.round1_selections enable row level security;
alter table public.round1_selections force row level security;

revoke all on public.round1_settings, public.round1_submissions, public.round1_rubrics,
  public.round1_assignments, public.round1_selections from public, anon, authenticated;

-- Only the server may upload or sign. The UUID receipt is also the object key;
-- no original filename, team path, or uploader metadata is stored with the object.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('round1-submissions', 'round1-submissions', false, 3145728, array['application/pdf']);
    execute 'create policy round1_no_direct_objects on storage.objects as restrictive for all
      to anon, authenticated using (bucket_id <> ''round1-submissions'')
      with check (bucket_id <> ''round1-submissions'')';
  end if;
end;
$$;

create function public.round1_total(p_weights integer[], p_scores integer[])
returns numeric language sql immutable strict set search_path = ''
as $$
  select sum(p_weights[i] * p_scores[i]) / 5.0 from generate_series(1, 5) i
  where 1 <= all(p_scores);
$$;

create function public.round1_read(p_event uuid, p_user uuid, p_aal text, p_view text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_settings public.round1_settings;
  v_team uuid;
begin
  select * into v_settings from public.round1_settings where event_id = p_event;
  case p_view
    when 'finalists' then
      if v_settings.published_at is null then return null; end if;
      return coalesce((select jsonb_agg(t.team_number order by t.team_number)
        from public.round1_selections f join public.teams t on t.id = f.team_id
        where f.event_id = p_event), '[]');
    when 'participant' then
      v_team := public.kickoff_team(p_event, p_user);
      if v_team is null then return null; end if;
      return (select jsonb_build_object(
        'number', t.team_number,
        'deadline', v_settings.submission_due_at,
        'canSubmit', v_settings.submission_due_at > now() and v_settings.opened_at is null
          and exists (select 1 from public.team_memberships m where m.team_id = t.id
            and m.event_id = p_event and m.user_id = p_user and m.status = 'accepted' and m.member_role = 'captain'),
        'current', (select jsonb_build_object('id', s.id, 'version', s.version, 'created_at', s.created_at, 'late', s.late)
          from public.round1_submissions s where s.event_id = p_event and s.team_id = t.id
          order by s.version desc limit 1),
        'history', coalesce((select jsonb_agg(jsonb_build_object(
          'id', s.id, 'version', s.version, 'created_at', s.created_at, 'late', s.late) order by s.version desc)
          from (select id, version, created_at, late from public.round1_submissions
            where event_id = p_event and team_id = t.id order by version desc offset 1) s), '[]'),
        'outcome', case when v_settings.published_at is not null then
          case when exists (select 1 from public.round1_selections f where f.event_id = p_event and f.team_id = t.id)
            then 'finalist' else 'not_selected' end end
        ) from public.teams t where t.id = v_team);
    when 'judge' then
      if not public.kickoff_has_role(p_event, p_user, 'judge') then return null; end if;
      return coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', a.id, 'number', t.team_number, 'due_at', a.due_at, 'rubric_version', r.version,
          'weights', r.weights, 'scores', a.scores, 'notes', a.notes, 'submitted_at', a.submitted_at,
          'closed', v_settings.published_at is not null
        ) order by a.due_at, t.team_number)
        from public.round1_assignments a
        join public.round1_submissions s on s.id = a.submission_id
        join public.teams t on t.id = s.team_id
        join public.round1_rubrics r on r.id = a.rubric_id
        where a.event_id = p_event and a.judge_id = p_user and a.state = 'assigned'
          and s.anonymity_checked_at is not null and t.status in ('registered', 'locked')
          and v_settings.opened_at is not null
          and not exists (select 1 from public.round1_submissions n where n.event_id = p_event
            and n.team_id = s.team_id and n.version > s.version)
      ), '[]');
    when 'organizer' then
      perform public.kickoff_require_organizer(p_event, p_user, p_aal);
      return jsonb_build_object(
        'settings', case when v_settings.event_id is not null then to_jsonb(v_settings) end,
        'rubrics', coalesce((select jsonb_agg(to_jsonb(r) order by version desc)
          from public.round1_rubrics r where event_id = p_event), '[]'),
        'judges', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'email', p.email) order by p.email)
          from public.profiles p join public.role_assignments ra on ra.user_id = p.id
          where ra.event_id = p_event and ra.role = 'judge' and ra.revoked_at is null), '[]'),
        'teams', coalesce((select jsonb_agg(jsonb_build_object(
          'id', t.id, 'number', t.team_number, 'name', t.name, 'confirmed', t.status in ('registered', 'locked'),
          'selected', exists (select 1 from public.round1_selections f where f.event_id = p_event and f.team_id = t.id),
          'versions', coalesce((select jsonb_agg(to_jsonb(s) order by version desc)
            from public.round1_submissions s where s.event_id = p_event and s.team_id = t.id), '[]'),
          'reviews', coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object(
            'email', p.email, 'total', public.round1_total(r.weights, a.scores),
            'eligible', a.state = 'assigned' and t.status in ('registered', 'locked')
              and public.kickoff_has_role(p_event, a.judge_id, 'judge')
          ) order by p.email) from public.round1_assignments a
          join public.profiles p on p.id = a.judge_id join public.round1_rubrics r on r.id = a.rubric_id
          join public.round1_submissions paper on paper.id = a.submission_id
          where a.event_id = p_event and paper.team_id = t.id), '[]')
        ) order by t.team_number) from public.teams t where t.event_id = p_event
          and (t.status in ('registered', 'locked') or exists (select 1 from public.round1_submissions s
            where s.event_id = p_event and s.team_id = t.id)
            or exists (select 1 from public.round1_selections f where f.event_id = p_event and f.team_id = t.id))), '[]')
      );
    else return null;
  end case;
end;
$$;

create function public.round1_download(p_event uuid, p_user uuid, p_aal text, p_view text, p_id uuid)
returns uuid language plpgsql stable security definer set search_path = ''
as $$
begin
  case p_view
    when 'organizer' then
      perform public.kickoff_require_organizer(p_event, p_user, p_aal);
      return (select id from public.round1_submissions where event_id = p_event and id = p_id);
    when 'participant' then
      return (select id from public.round1_submissions where event_id = p_event and id = p_id
        and team_id = public.kickoff_team(p_event, p_user)
        and version = (select max(n.version) from public.round1_submissions n
          where n.event_id = p_event and n.team_id = public.kickoff_team(p_event, p_user)));
    when 'judge' then
      if exists (select 1 from jsonb_array_elements(public.round1_read(p_event, p_user, p_aal, 'judge')) x
        where x->>'id' = p_id::text) then
        return (select submission_id from public.round1_assignments where id = p_id and event_id = p_event);
      end if;
    else null;
  end case;
  return null;
end;
$$;

create function public.round1_mutate(p_event uuid, p_user uuid, p_aal text, p_action text, p_input jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_settings public.round1_settings;
  v_submission public.round1_submissions;
  v_assignment public.round1_assignments;
  v_team uuid;
  v_rubric uuid;
  v_judge uuid;
  v_target uuid;
  v_reason text;
  v_now timestamptz;
  v_due timestamptz;
  v_values integer[];
  v_meta jsonb := '{}';
begin
  if p_action = 'submit_paper' then
    if not public.kickoff_has_role(p_event, p_user, 'participant') then raise exception 'Forbidden.'; end if;
  elsif p_action in ('draft_review', 'submit_review', 'recuse') then
    if not public.kickoff_has_role(p_event, p_user, 'judge') then raise exception 'Forbidden.'; end if;
  end if;
  perform public.tr_lock_event(p_event);
  if p_action not in ('submit_paper', 'draft_review', 'submit_review', 'recuse') then
    perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  end if;
  v_now := clock_timestamp();
  select * into v_settings from public.round1_settings where event_id = p_event;
  if not found and p_action <> 'configure' then raise exception 'Set the submission deadline first.'; end if;
  if v_settings.published_at is not null then raise exception 'Finalist outcomes are already published.'; end if;

  case p_action
    when 'configure' then
      v_due := (p_input->>'due')::timestamptz;
      if v_due is null or v_settings.opened_at is not null or exists (
        select 1 from public.round1_submissions where event_id = p_event
      ) then raise exception 'Set the deadline before accepting papers.'; end if;
      insert into public.round1_settings (event_id, submission_due_at) values (p_event, v_due)
        on conflict (event_id) do update set submission_due_at = excluded.submission_due_at;
      v_meta := jsonb_build_object('due_at', v_due);
    when 'submit_paper', 'override_paper' then
      if p_action = 'submit_paper' then
        v_team := public.kickoff_team(p_event, p_user);
        if v_team is null or not exists (select 1 from public.team_memberships m where m.event_id = p_event
          and m.team_id = v_team and m.user_id = p_user and m.status = 'accepted' and m.member_role = 'captain')
          then raise exception 'Only the registered team captain may submit.'; end if;
        if v_now >= v_settings.submission_due_at then raise exception 'The submission deadline has passed.'; end if;
        if (p_input->'anonymity_confirmed') is distinct from 'true'::jsonb
          then raise exception 'Confirm you checked this PDF for identifying information.'; end if;
      else
        perform public.kickoff_require_organizer(p_event, p_user, p_aal);
        v_team := (p_input->>'team')::uuid;
        v_reason := public.tr_require_reason(p_input->>'reason');
        if v_now < v_settings.submission_due_at then raise exception 'Override is only available after the deadline.'; end if;
      end if;
      perform 1 from public.teams where id = v_team and event_id = p_event
        and status in ('registered', 'locked') and team_number is not null for update;
      if not found then raise exception 'Registered team not found.'; end if;
      if exists (select 1 from public.round1_submissions s
        where s.event_id = p_event and s.team_id = v_team and s.frozen_at is not null)
        then raise exception 'This paper is frozen because review has been assigned.'; end if;
      v_target := (p_input->>'id')::uuid;
      insert into public.round1_submissions (id, event_id, team_id, version, created_at, late, pages)
        select v_target, p_event, v_team, coalesce(max(version), 0) + 1, v_now,
          v_now >= v_settings.submission_due_at, (p_input->>'pages')::integer
        from public.round1_submissions where event_id = p_event and team_id = v_team
        returning * into v_submission;
      v_meta := jsonb_build_object('team_id', v_team, 'version', v_submission.version, 'late', v_submission.late);
    when 'rubric' then
      if v_settings.opened_at is not null then raise exception 'The rubric is locked after review opens.'; end if;
      select array_agg(value::integer order by ord) into v_values
        from jsonb_array_elements_text(p_input->'weights') with ordinality as j(value, ord);
      insert into public.round1_rubrics (event_id, version, weights)
        select p_event, coalesce(max(version), 0) + 1, v_values from public.round1_rubrics where event_id = p_event
        returning id into v_target;
      -- Pending assignments follow the latest rubric until opening.
      update public.round1_assignments set rubric_id = v_target where event_id = p_event;
    when 'check_anonymity', 'assign', 'conflict' then
      select s.* into v_submission from public.round1_submissions s join public.teams t on t.id = s.team_id
        where s.id = (p_input->>'paper')::uuid and s.event_id = p_event and t.status in ('registered', 'locked')
        and not exists (select 1 from public.round1_submissions n where n.event_id = p_event
          and n.team_id = s.team_id and n.version > s.version);
      if not found or v_now < v_settings.submission_due_at then
        raise exception 'Choose a current paper after the submission deadline.';
      end if;
      v_target := v_submission.id;
      if p_action = 'check_anonymity' then
        update public.round1_submissions set anonymity_checked_at = v_now where id = v_target;
      else
        select id into v_rubric from public.round1_rubrics where event_id = p_event order by version desc limit 1;
        if v_rubric is null then raise exception 'Save a rubric version first.'; end if;
        if p_action = 'assign' and v_submission.anonymity_checked_at is null then
          raise exception 'Check the paper for anonymity before assignment.';
        end if;
        v_judge := (p_input->>'judge')::uuid;
        if not public.kickoff_has_role(p_event, v_judge, 'judge') then raise exception 'Active judge not found.'; end if;
        if p_action = 'assign' and exists (select 1 from public.round1_assignments a
          join public.round1_submissions s on s.id = a.submission_id
          where a.event_id = p_event and s.team_id = v_submission.team_id and a.judge_id = v_judge and a.state = 'conflict')
          then raise exception 'This judge has a recorded conflict with the team.'; end if;
        v_due := (p_input->>'due')::timestamptz;
        if v_due is null or v_due <= greatest(v_now, v_settings.submission_due_at) then
          raise exception 'Enter a future review due date.';
        end if;
        if p_action = 'conflict' then v_reason := public.tr_require_reason(p_input->>'reason'); end if;
        insert into public.round1_assignments (event_id, submission_id, rubric_id, judge_id, due_at, state, reason)
          values (p_event, v_submission.id, v_rubric, v_judge, v_due,
            case when p_action = 'assign' then 'assigned' else 'conflict' end, v_reason)
          returning id into v_target;
        if p_action = 'assign' then
          update public.round1_submissions set frozen_at = coalesce(frozen_at, v_now) where id = v_submission.id;
        end if;
      end if;
    when 'open' then
      if v_settings.opened_at is not null or v_now < v_settings.submission_due_at
        or not exists (select 1 from public.round1_rubrics where event_id = p_event)
        or exists (select 1 from public.round1_assignments a
          join public.round1_submissions s on s.id = a.submission_id join public.teams t on t.id = s.team_id
          where a.event_id = p_event and a.state = 'assigned' and a.due_at <= v_now
            and t.status in ('registered', 'locked'))
        then raise exception 'Opening requires a closed deadline, a rubric and future assignment due dates.'; end if;
      update public.round1_settings set opened_at = v_now where event_id = p_event;
    when 'draft_review', 'submit_review', 'recuse', 'reopen', 'exclude', 'reschedule' then
      v_target := (p_input->>'id')::uuid;
      select a.* into v_assignment from public.round1_assignments a
        join public.round1_submissions s on s.id = a.submission_id join public.teams t on t.id = s.team_id
        where a.id = v_target and a.event_id = p_event and t.status in ('registered', 'locked')
        and not exists (select 1 from public.round1_submissions n where n.event_id = p_event
          and n.team_id = s.team_id and n.version > s.version);
      if not found then raise exception 'Review not found.'; end if;
      if p_action in ('draft_review', 'submit_review', 'recuse') then
        if v_assignment.judge_id <> p_user or v_assignment.state <> 'assigned' or v_settings.opened_at is null
          or not public.kickoff_has_role(p_event, p_user, 'judge') then raise exception 'Review not found.'; end if;
        if p_action = 'recuse' then
          v_reason := public.tr_require_reason(p_input->>'reason');
          update public.round1_assignments set state = 'recused', reason = v_reason where id = v_target;
        else
          if v_assignment.submitted_at is not null or v_now >= v_assignment.due_at then
            raise exception 'This review is locked or past due.';
          end if;
          select array_agg(value::integer order by ord) into v_values
            from jsonb_array_elements_text(p_input->'scores') with ordinality as j(value, ord);
          -- Zero is the form's incomplete sentinel; only a complete review can be locked.
          if coalesce(array_length(v_values, 1), 0) <> 5 or exists (select 1 from unnest(v_values) v
            where v is null or v < 0 or v > 5 or (p_action = 'submit_review' and v = 0))
            then raise exception 'Enter valid rubric scores; submission requires all five.'; end if;
          update public.round1_assignments set scores = v_values, notes = coalesce(p_input->>'notes', ''),
            submitted_at = case when p_action = 'submit_review' then v_now end where id = v_target;
        end if;
      else
        v_reason := public.tr_require_reason(p_input->>'reason');
        if p_action = 'exclude' then
          if v_assignment.state <> 'assigned' then raise exception 'Review is already excluded.'; end if;
          update public.round1_assignments set state = 'conflict', reason = v_reason where id = v_target;
        else
          v_due := (p_input->>'due')::timestamptz;
          if v_assignment.state <> 'assigned' or v_due is null or v_due <= v_now
            or (p_action = 'reopen' and v_assignment.submitted_at is null)
            or (p_action = 'reschedule' and v_assignment.submitted_at is not null)
            then raise exception 'Choose an eligible review and future due date.'; end if;
          update public.round1_assignments set submitted_at = null, due_at = v_due where id = v_target;
          v_meta := jsonb_build_object('due_at', v_due);
        end if;
      end if;
    when 'select', 'unselect' then
      if v_settings.opened_at is null then raise exception 'Open review before deliberation.'; end if;
      v_target := (p_input->>'team')::uuid;
      if p_action = 'select' then
        if not exists (select 1 from public.teams where id = v_target and event_id = p_event
          and status in ('registered', 'locked')) then raise exception 'Registered team not found.'; end if;
        insert into public.round1_selections (event_id, team_id) values (p_event, v_target) on conflict do nothing;
      else
        delete from public.round1_selections where event_id = p_event and team_id = v_target;
      end if;
    when 'publish' then
      if v_settings.opened_at is null then raise exception 'Open review before publishing outcomes.'; end if;
      v_reason := public.tr_require_reason(p_input->>'reason');
      if exists (select 1 from public.round1_selections f join public.teams t on t.id = f.team_id
        where f.event_id = p_event and t.status not in ('registered', 'locked'))
        then raise exception 'Remove ineligible teams from the finalist list first.'; end if;
      update public.round1_settings set published_at = v_now where event_id = p_event;
      insert into public.kickoff_finalists (team_id)
        select team_id from public.round1_selections where event_id = p_event on conflict do nothing;
    else raise exception 'Unknown Round 1 action.';
  end case;
  insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, reason, metadata)
    values (p_event, p_user, 'round1.' || p_action, 'round1', v_target, v_reason, v_meta);
end;
$$;

revoke execute on function public.round1_total(integer[], integer[]),
  public.round1_read(uuid, uuid, text, text), public.round1_download(uuid, uuid, text, text, uuid),
  public.round1_mutate(uuid, uuid, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.round1_read(uuid, uuid, text, text),
  public.round1_download(uuid, uuid, text, text, uuid), public.round1_mutate(uuid, uuid, text, text, jsonb)
  to service_role;

create function public.round1_audit_export(p_event uuid, p_user uuid, p_aal text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform public.kickoff_require_organizer(p_event, p_user, p_aal);
  insert into public.audit_events (event_id, actor_user_id, action, target_type)
    values (p_event, p_user, 'round1.export', 'round1');
end;
$$;

revoke execute on function public.round1_audit_export(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.round1_audit_export(uuid, uuid, text) to service_role;
