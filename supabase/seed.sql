-- DEVELOPMENT-ONLY SEED FIXTURES (SYNTHETIC DATA ONLY)
-- Never run this file against production. No real student PII or sponsor confidential data.

do $$
declare
  v_event_id uuid := '20270000-0000-4000-8000-000000000001';
begin
  -- Published 2027 event with registration disabled in R0
  insert into public.events (
    id,
    slug,
    name,
    term_label,
    tagline,
    hero_summary,
    timezone,
    max_registered_participants,
    waitlist_enabled,
    registration_enabled,
    prize_copy,
    contact_emails,
    maizepages_url,
    status
  ) values (
    v_event_id,
    'ross-tech-club-2027',
    'Ross Tech Club Product Case Competition',
    'Winter A 2027',
    'Don''t just pitch it. Build it.',
    'Move beyond slide decks. Teams of four business students use AI coding agents to design and ship a working product prototype.',
    'America/Detroit',
    150,
    true,
    false,
    'Thousands of dollars in cash prizes',
    array['sikai@umich.edu', 'sajalp@umich.edu', 'rvdiora@umich.edu'],
    null,
    'published'
  ) on conflict (slug) do nothing;

  -- Established milestones (approved for public display)
  insert into public.milestones (
    event_id, title, starts_at, ends_at, display_label, location, sort_order, publication_status
  ) values
    (
      v_event_id,
      'Virtual Info Session',
      '2027-01-15 13:00:00-05',
      '2027-01-15 14:00:00-05',
      'Fri Jan 15, 2027 · 1:00–2:00 PM ET',
      'Virtual (meeting link via MaizePages)',
      10,
      'approved'
    ),
    (
      v_event_id,
      'In-Person Kickoff',
      '2027-01-22 15:00:00-05',
      '2027-01-22 16:00:00-05',
      'Fri Jan 22, 2027 · 3:00–4:00 PM ET',
      'Ross School of Business, Room R1210',
      30,
      'approved'
    ),
    (
      v_event_id,
      'Live Finals at Ross',
      '2027-02-19 08:30:00-05',
      '2027-02-19 11:30:00-05',
      'Fri Feb 19, 2027 · 8:30–11:30 AM ET',
      'Ross School of Business',
      80,
      'approved'
    ),
    -- Proposed/draft milestones remain hidden until organizer approval
    (
      v_event_id,
      'Registration Closes (Proposed)',
      '2027-01-19 23:59:00-05',
      null,
      'Tue Jan 19, 2027 (cutoff TBD)',
      'Online',
      20,
      'draft'
    ),
    (
      v_event_id,
      'Round 1 White Paper Deadline (Draft Packet)',
      '2027-02-05 23:59:00-05',
      null,
      'Fri Feb 5, 2027 · 11:59 PM ET',
      'Online',
      50,
      'draft'
    ),
    (
      v_event_id,
      'Finalist Announcement (Draft Packet)',
      '2027-02-08 23:59:00-05',
      null,
      'Mon Feb 8, 2027 · by 11:59 PM ET',
      'Online',
      60,
      'draft'
    ),
    (
      v_event_id,
      'Final Repo + Walkthrough Deadline (Draft Packet)',
      '2027-02-18 23:59:00-05',
      null,
      'Thu Feb 18, 2027 · 11:59 PM ET',
      'Online',
      70,
      'draft'
    );

  -- Confirmed technology partner only (no unapproved title sponsor published)
  insert into public.sponsors (
    event_id, name, tier, recognition_copy, website_url, sort_order, publication_status
  ) values (
    v_event_id,
    'Cognition (Devin)',
    'technology_partner',
    'Confirmed technology support providing Devin AI software engineering access for competing teams (subject to confirmed enrollment and provisioning).',
    'https://cognition.ai',
    10,
    'approved'
  );

  -- Draft provisional agreement (not binding until organizer approval)
  insert into public.agreements (
    event_id, version, title, body_markdown, is_binding, publication_status
  ) values (
    v_event_id,
    '0.1-draft',
    'Provisional Participation & Privacy Notice (Draft)',
    'Draft notice pending organizing committee approval. Do not enforce as binding registration terms until approved.',
    false,
    'draft'
  ) on conflict (event_id, version) do nothing;
end $$;
