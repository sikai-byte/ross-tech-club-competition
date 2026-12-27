-- DEVELOPMENT-ONLY SEED FIXTURES (SYNTHETIC DATA ONLY)
-- Never run this file against production. No real student PII or sponsor confidential data.

do $$
declare
  v_event_id uuid := '20270000-0000-4000-8000-000000000001';
begin
  -- The public content migration initializes the approved 2027 event and content.
  insert into public.milestones (
    event_id, title, starts_at, ends_at, display_label, location, sort_order, publication_status
  ) values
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

  insert into public.faq_items (event_id, question, answer, sort_order, publication_status) values
    (v_event_id, 'Will there be office hours?', 'Details are pending organizer review.', 60, 'draft');

  insert into public.announcements (event_id, title, body, audience, publication_status)
  values (v_event_id, 'Office hours planning', 'Draft update pending confirmation of times.', 'public', 'draft');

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
