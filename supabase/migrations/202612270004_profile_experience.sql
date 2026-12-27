alter table public.profiles
  add column experience text,
  add constraint profiles_experience_length
    check (experience is null or char_length(experience) <= 500);

-- Directory access must use a narrow projection, not a cross-user read of private profiles.
drop policy profiles_participant_read_discoverable on public.profiles;

create policy announcements_participant_read_approved
  on public.announcements for select
  to authenticated
  using (
    publication_status = 'approved'
    and audience = 'participants'
    and public.has_active_event_role(event_id, 'participant')
    and exists (
      select 1 from public.events e
      where e.id = announcements.event_id and e.status = 'published'
    )
  );

alter policy agreement_acceptances_self_insert on public.agreement_acceptances
  with check (
    user_id = auth.uid()
    and public.has_active_event_role(event_id, 'participant')
    and exists (
      select 1 from public.agreements a
      where a.id = agreement_acceptances.agreement_id
        and a.event_id = agreement_acceptances.event_id
        and a.publication_status = 'approved'
    )
  );

create function public.set_agreement_acceptance_time()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.accepted_at := now();
  return new;
end;
$$;

create trigger trg_set_agreement_acceptance_time
before insert on public.agreement_acceptances
for each row execute function public.set_agreement_acceptance_time();

create function public.preserve_published_agreement()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.publication_status <> 'draft' and new.publication_status = 'draft' then
    raise exception 'Create a new version rather than moving published terms back to draft';
  end if;
  if old.publication_status <> 'draft' and
    (new.id, new.event_id, new.version, new.title, new.body_markdown, new.is_binding)
    is distinct from
    (old.id, old.event_id, old.version, old.title, old.body_markdown, old.is_binding) then
    raise exception 'Create a new version to change published agreement terms';
  end if;
  return new;
end;
$$;

create trigger trg_preserve_published_agreement
before update on public.agreements
for each row execute function public.preserve_published_agreement();
