-- Confirm registration cutoff (Thu Jan 21, 2027 11:59 PM ET) and Round 1 prompt release at kickoff (Fri Jan 22, 2027 3:00 PM ET).

alter table public.events disable trigger user;
alter table public.milestones disable trigger user;

do $$
declare
  event_key uuid := '20270000-0000-4000-8000-000000000001';
begin
  update public.events
  set registration_close_at = '2027-01-21 23:59:00-05'
  where id = event_key
    and registration_close_at is null;

  if not exists (
    select 1
    from public.milestones
    where event_id = event_key
      and title = 'Registration Closes'
  ) then
    insert into public.milestones (
      event_id, title, starts_at, ends_at, display_label, location, sort_order, publication_status
    ) values (
      event_key,
      'Registration Closes',
      '2027-01-21 23:59:00-05',
      null,
      'Thu Jan 21, 2027 · 11:59 PM ET',
      'Competition Platform',
      20,
      'approved'
    );
  end if;

  update public.milestones
  set title = 'In-Person Kickoff & Round 1 Prompt Release'
  where event_id = event_key
    and title = 'In-Person Kickoff';
end $$;

alter table public.milestones enable trigger user;
alter table public.events enable trigger user;
