-- DEVELOPMENT-ONLY SEED FIXTURES (SYNTHETIC DATA ONLY)
-- Never run this file against production. No real student PII or sponsor confidential data.

do $$
declare
  v_event_id uuid := '20270000-0000-4000-8000-000000000001';
begin
  -- Tentative/draft milestones pending organizer confirmation
  insert into public.milestones (
    event_id, title, starts_at, ends_at, display_label, location, sort_order, publication_status
  ) values
    (
      v_event_id,
      'Sponsor Office Hours (Tentative)',
      '2027-01-26 17:00:00-05',
      null,
      'Tue Jan 26, 2027 (Tentative)',
      'Virtual',
      35,
      'draft'
    ),
    (
      v_event_id,
      'Sponsor Office Hours #2 (Tentative)',
      '2027-02-02 17:00:00-05',
      null,
      'Tue Feb 2, 2027 (Tentative)',
      'Virtual',
      38,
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
