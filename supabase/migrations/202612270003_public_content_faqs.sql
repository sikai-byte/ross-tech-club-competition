create table public.faq_items (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  question text not null,
  answer text not null,
  sort_order integer not null default 0,
  publication_status public.publication_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_faq_items_event_pub on public.faq_items (event_id, publication_status, sort_order);
create trigger trg_faq_items_updated_at before update on public.faq_items
for each row execute function public.set_updated_at();

alter table public.faq_items enable row level security;
alter table public.faq_items force row level security;
grant select on public.faq_items to anon;
grant select, insert, update, delete on public.faq_items to authenticated;

create policy faq_items_public_read_approved
  on public.faq_items for select to anon, authenticated
  using (
    publication_status = 'approved'
    and exists (
      select 1 from public.events e
      where e.id = faq_items.event_id and e.status = 'published'
    )
  );

create policy faq_items_organizer_all
  on public.faq_items for all to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

create table public.event_content_drafts (
  event_id uuid primary key references public.events(id) on delete cascade,
  copy jsonb not null
);

alter table public.event_content_drafts enable row level security;
alter table public.event_content_drafts force row level security;
grant select, insert, update, delete on public.event_content_drafts to authenticated;

create policy event_content_drafts_organizer_all
  on public.event_content_drafts for all to authenticated
  using (public.is_mfa_organizer(event_id))
  with check (public.is_mfa_organizer(event_id));

create function public.publish_event_copy(p_event_id uuid, p_copy jsonb)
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
  where id = p_event_id;

  if not found then
    raise no_data_found;
  end if;

  delete from public.event_content_drafts where event_id = p_event_id;
end;
$$;

revoke execute on function public.publish_event_copy(uuid, jsonb) from public, anon;
grant execute on function public.publish_event_copy(uuid, jsonb) to authenticated;

create function public.stamp_announcement_publication()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.publication_status = 'approved' then
    if tg_op = 'INSERT' or old.publication_status <> 'approved' then
      new.published_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_announcements_publication
before insert or update on public.announcements for each row
execute function public.stamp_announcement_publication();

create function public.audit_content_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  row_data jsonb := coalesce(to_jsonb(new), to_jsonb(old));
  event_key uuid := coalesce(row_data->>'event_id', row_data->>'id')::uuid;
  actor uuid := auth.uid();
begin
  if actor is not null then
    insert into public.audit_events (event_id, actor_user_id, action, target_type, target_id, metadata)
    values (
      event_key, actor, 'content.' || lower(tg_op), tg_table_name,
      coalesce(row_data->>'id', row_data->>'event_id')::uuid,
      jsonb_strip_nulls(jsonb_build_object(
        'previous_status', to_jsonb(old)->>'publication_status',
        'publication_status', to_jsonb(new)->>'publication_status'
      ))
    );
  end if;
  return null;
end;
$$;

create trigger trg_events_content_audit
after update of name, term_label, tagline, hero_summary, prize_copy, maizepages_url, contact_emails
on public.events for each row execute function public.audit_content_change();
create trigger trg_event_content_drafts_audit
after insert or update or delete on public.event_content_drafts for each row execute function public.audit_content_change();
create trigger trg_milestones_content_audit
after insert or update or delete on public.milestones for each row execute function public.audit_content_change();
create trigger trg_sponsors_content_audit
after insert or update or delete on public.sponsors for each row execute function public.audit_content_change();
create trigger trg_faq_items_content_audit
after insert or update or delete on public.faq_items for each row execute function public.audit_content_change();
create trigger trg_announcements_content_audit
after insert or update or delete on public.announcements for each row execute function public.audit_content_change();

do $$
declare
  event_key uuid := '20270000-0000-4000-8000-000000000001';
  created_event uuid;
begin
  insert into public.events (
    id, slug, name, term_label, tagline, hero_summary, max_registered_participants, waitlist_enabled, status
  ) values (
    event_key, 'ross-tech-club-2027', 'Ross Tech Club Product Case Competition', 'Winter A 2027',
    'Don''t just pitch it. Build it.',
    'Move beyond slide decks. Teams of four business students direct AI software engineering agents to design and ship a working product prototype—no coding background required.',
    150, true, 'published'
  ) on conflict (id) do nothing returning id into created_event;

  if created_event is not null then
    insert into public.milestones (
      event_id, title, starts_at, ends_at, display_label, location, sort_order, publication_status
    ) values
      (event_key, 'Virtual Info Session', '2027-01-15 13:00:00-05', '2027-01-15 14:00:00-05',
        'Fri Jan 15, 2027 · 1:00–2:00 PM ET', 'Virtual (meeting link via MaizePages)', 10, 'approved'),
      (event_key, 'In-Person Kickoff', '2027-01-22 15:00:00-05', '2027-01-22 16:00:00-05',
        'Fri Jan 22, 2027 · 3:00–4:00 PM ET', 'Ross School of Business, Room R1210', 30, 'approved'),
      (event_key, 'Live Finals at Ross', '2027-02-19 08:30:00-05', '2027-02-19 11:30:00-05',
        'Fri Feb 19, 2027 · 8:30–11:30 AM ET', 'Ross School of Business', 80, 'approved');

    insert into public.sponsors (
      event_id, name, tier, recognition_copy, website_url, sort_order, publication_status
    ) values (
      event_key, 'Cognition (Devin)', 'technology_partner',
      'Confirmed technology support providing Devin AI software engineering access for competing students, subject to confirmed enrollment and provisioning.',
      'https://cognition.ai', 10, 'approved'
    );
  end if;

  insert into public.faq_items (event_id, question, answer, sort_order, publication_status) values
    (event_key, 'Do I need a coding background to participate?',
      'No coding background is required. Competing teams use AI coding agents (including Devin) to turn product strategy and specifications into working software.', 10, 'approved'),
    (event_key, 'What are the team size and eligibility rules?',
      'Teams must have four members. The competition is designed for Ross MBA and one-year master''s students. If a team includes one-year master''s students, at least two members must be MBAs. Degree program eligibility is verified during onboarding and organizer review.', 20, 'approved'),
    (event_key, 'How does the two-round format work?',
      'In Round 1, registered teams submit an anonymized written product proposal. Selected finalists advance to Round 2 to build and demonstrate a live working software prototype at Ross.', 30, 'approved'),
    (event_key, 'How do I sign in? Is this University of Michigan SSO?',
      'This is a Ross Tech Club-operated platform, not an official University of Michigan information system. Students sign in with a verified @umich.edu email using a six-digit one-time verification code.', 40, 'approved'),
    (event_key, 'Does RSVPing on MaizePages register my team for the competition?',
      'No. MaizePages is the official RSVP channel for the info session, kickoff, and finals events. Team registration happens separately on this platform once registration opens.', 50, 'approved');
end $$;
