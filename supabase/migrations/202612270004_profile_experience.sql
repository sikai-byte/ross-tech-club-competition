alter table public.profiles
  add column experience text,
  add column graduation_year integer check (graduation_year between 2020 and 2040),
  add column prior_industry text check (char_length(prior_industry) <= 120),
  add column target_industry text check (char_length(target_industry) <= 120),
  add column cv_storage_path text check (cv_storage_path = id::text || '/cv.pdf'),
  add column cv_filename text check (char_length(cv_filename) <= 255),
  add column cv_uploaded_at timestamptz,
  add constraint profiles_experience_length
    check (experience is null or char_length(experience) <= 500);

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('participant-cvs', 'participant-cvs', false, 5242880, array['application/pdf'])
    on conflict (id) do update set
      public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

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
