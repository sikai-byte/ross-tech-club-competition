# Ross Tech Club Competition Platform

Operating platform for the **2027 Ross Tech Club Product Case Competition** (Winter A 2027), built by the Ross Tech Club organizing committee ("Team Zero") with Devin.

> **Scope notice:** This repository is the competition's administration and participant portal—not a solution to the student case prompt. It is a club-operated application, not an official University of Michigan information system or UMich SSO integration.

## Current Status: R0 — Foundation

R0 establishes the repository, design shell, public landing page (approved copy only), Supabase PostgreSQL schema and deny-by-default RLS policies, passwordless 6-digit OTP auth scaffolding, synthetic dev fixtures, and CI checks. Registration, email delivery, and R1–R5 features remain disabled behind feature flags pending organizer review.

## Local Setup

### Prerequisites
- Node.js 20+ (tested on Node 22/24) and npm
- Optional for local database testing: [Supabase CLI](https://supabase.com/docs/guides/cli) + Docker

### Quick Start
```bash
npm install
cp .env.example .env.local
npm run dev
```
Open `http://localhost:3000`. The public landing page renders without Supabase credentials configured, using approved static defaults.

To inspect the editor with read-only sample content, run `DEV_PREVIEW_ORGANIZER=true npm run dev`
and open `http://localhost:3000/organizer/content`. The preview is unavailable in production and does not enable API writes.

To preview the participant screens without Supabase or email, run `DEV_SYNTHETIC_SESSION=true npm run dev` and open `/onboarding`, `/profile`, `/agreements`, or `/dashboard`. This local-only session displays a synthetic student and does not write to a database. Signing out clears the preview for that browser; use a fresh browser session or clear the site cookies to restore it.

### Quality Checks
```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Environment Variables

Documented in `.env.example` (never commit real secrets):

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | Supabase publishable anon key (safe for browser; protected by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Privileged key for OTP profile and role provisioning; never exposed to client |
| `RESEND_SMTP_API_KEY` | Supabase Auth SMTP | Resend API key for custom SMTP (`smtp.resend.com`, port `465`, user `resend`) |
| `AUTH_FROM_EMAIL` | Supabase Auth SMTP | Verified sender email address in Resend (e.g., `noreply@<club-domain>`) |
| `NEXT_PUBLIC_FEATURE_REGISTRATION` | Client & Server | Enables R1 registration & OTP sign-in (default `false` in R0) |
| `NEXT_PUBLIC_FEATURE_TEAM_DISCOVERY` | Client & Server | Enables R1 teammate directory (default `false`) |
| `NEXT_PUBLIC_FEATURE_RESOURCES` | Client & Server | Enables R2 kickoff operations and participant resources (default `false`) |
| `NEXT_PUBLIC_FEATURE_ROUND1_SUBMISSIONS` | Client & Server | Enables R3 PDF white-paper submissions (default `false`) |
| `NEXT_PUBLIC_FEATURE_FINALS` | Client & Server | Enables R4 finalist links & live finals scoring (default `false`) |
| `NEXT_PUBLIC_FEATURE_CLOSEOUT` | Client & Server | Enables R5 closeout, sponsor handoff & showcase (default `false`) |

## Supabase & Resend Auth Setup (Human Setup Required Before R1)

1. Create a club-owned **Supabase** project (separate staging/preview and production projects).
2. Apply migrations in order:
   - `supabase/migrations/202612270001_initial_schema.sql`
   - `supabase/migrations/202612270002_rls_policies.sql`
   - `supabase/migrations/202612270003_public_content_faqs.sql`
   - `supabase/migrations/202612270040_organizer_dashboard.sql`
   - `supabase/migrations/202612270041_profile_experience.sql`
   - `supabase/migrations/202612280001_team_registration.sql`
3. For **local/staging development only**, optionally load `supabase/seed.sql` (synthetic data only; never run in production).
4. Configure **Supabase Auth** to match `supabase/config.toml`:
   - Passwordless 6-digit email OTP (`otp_length = 6`, `otp_expiry = 600` seconds, `max_frequency = 60s`).
   - Custom SMTP via **Resend** (`smtp.resend.com`, port `465`, username `resend`, password = `RESEND_SMTP_API_KEY`, verified sender domain).
   - Enable **TOTP Authenticator-App MFA** (`auth.mfa.totp`) for all organizer accounts.
   - Disable anonymous sign-ins and password-based auth in the UI.
5. Provision initial organizer accounts explicitly in `role_assignments` and require TOTP enrollment before granting admin access.

Keep the registration feature flag and new student signup disabled until organizers approve launch. The Auth Before User Created hook must be enabled on the hosted Supabase project. The Rules & Privacy page shows a non-binding provisional notice until organizers publish terms; publish changed binding terms as a new version and archive superseded versions.

### Publishing event content

With Supabase configured, the public site reads the published event and its approved entries from
the database. Sign in with an organizer account at MFA assurance level `aal2`, then open
`/organizer/content`. Save a draft of event copy and registration settings to leave live values
unchanged, or publish to apply it. Registration settings include the ET window, participant cap,
and waitlist. For milestones, sponsors, FAQs and announcements, **Publish** makes the
entry eligible for display; **Save draft** or **Archive** hides it. Only public-audience
announcements appear on the public site. Add official MaizePages URLs once confirmed. Publishing
changes, including deadline and sponsor edits, are recorded in the audit log.

## Organizer Dashboard

`/organizer` provides overview counts, roster and team review, a registered teams tab (registered and locked teams only), private CSV exports, organizer access management and the audit log. It requires an active `organizer` role and an `aal2` session; organizers set up or enter their authenticator code at `/organizer/mfa`. Sign-in currently requires `NEXT_PUBLIC_FEATURE_REGISTRATION=true`.

- Create the first organizer's `role_assignments` row with the service role. Later organizer grants and revocations happen on `/organizer/access`; RLS blocks direct writes to organizer roles.
- Team status changes, exceptions, invitation revocations and exports are written to `audit_events`, as are changes to the event's registration settings.
- The roster CSV holds name, verified email, program, team number and status. The Cognition provisioning list holds only name and email of registered participants; do not share it without approval and notice to participants.

## Kickoff Operations (R2)

After applying the kickoff migration in a non-production environment, set
`NEXT_PUBLIC_FEATURE_RESOURCES=true` and provide the existing server-only `SUPABASE_SERVICE_ROLE_KEY`.
The usual participant and organizer sign-in requirements still apply. No R2 data or actions are
exposed while the flag is off.

- Open `/organizer/kickoff` with organizer MFA. The event registration lock is persistent: it
  closes participant registration and roster changes and locks confirmed teams without promoting
  incomplete teams. Existing audited organizer review tools handle exceptions; return here to lock
  any additional confirmed teams. Disabling the flag does not undo a lock.
- Upload a new version of the case packet, rubric, schema, sample dataset, or full dataset (3 MiB
  per file). Use synthetic data only, select an audience, and publish a draft immediately or
  approve a scheduled release in Eastern Time. The sample and full datasets have independent
  release controls; the full dataset cannot be public. Archive a version to remove access. For
  finalist-only materials, grant access to confirmed teams from the approved finalist list.
- `/resources` lists released materials and version announcements by audience. Confirmed teams
  also see the accepted roster, next approved dated milestone, and organizer-edited Devin access
  instructions, acceptable use, and office hours after the organizer publishes or schedules
  the **Access Devin** draft. The same section appears on `/team`. Organizers track individual
  provisioning statuses manually, and participants see only their own status after release.
  Cognition provisions access and credits manually.
- Files are kept alongside their version records in private PostgreSQL storage and served as
  uncached attachments only after a live release and audience check.

## Round 1 Submissions and Blind Judging (R3)

Apply the Round 1 migration, then set `NEXT_PUBLIC_FEATURE_ROUND1_SUBMISSIONS=true` in staging
alongside registration/sign-in and the existing server-only service role key. With the flag
off, Round 1 navigation, pages and HTTP actions are unavailable. Disabling the flag preserves
records; any already-issued download URL expires after at most 60 seconds.

- With organizer MFA, open `/organizer/round1` to set the submission deadline and save the
  draft scoring weights. Participants open `/submissions` from their dashboard. Only a confirmed
  team's captain can upload or replace its anonymized PDF (1–5 pages, up to 3 MiB).
- After the cutoff, organizers can accept a late version with an audit reason, download earlier
  versions, and verify the current PDF's contents and metadata manually before assignment.
  Assignments freeze the current paper; verify anonymity first. The platform does not rewrite PDFs.
- Use the event's existing judge invitation/role provisioning. Assign active judges and review
  deadlines, recording known conflicts. Judges sign in to `/judge/round1`, see only their own
  assigned papers, and save drafts or submit locked assessments. Organizers can reopen a locked
  review with a reason and a new due date; judge recusals and organizer exclusions are audited.
- Deliberation averages only eligible completed scores, never missing entries. Organizers choose
  finalists manually and explicitly approve publication. The published list uses team numbers
  only (no team profiles are published); each registered team sees its own private outcome.
  Use the organizer CSV for manual fallback and keep the export in approved private storage.
- Round 1 tables and the private PDF bucket deny client access. The authenticated application
  checks each download before issuing a 60-second signed URL; do not forward the URLs or files.
  `round1-db.test.ts` exercises the real PostgreSQL policies and independent identities;
  `round1-app.test.ts` covers flag, route authorization, PDF limits and download signing.

## Finals Submissions, Live Judging, and Awards (R4)

Apply `supabase/migrations/202612280006_finals.sql`, then set `NEXT_PUBLIC_FEATURE_FINALS=true` in
staging alongside registration/sign-in and the existing server-only service role key. With the flag
off, Finals navigation, pages (`/finals/submissions`, `/judge/finals`, `/organizer/finals`,
`/finals/gallery`), and `/api/finals/[role]` return 404.

- With organizer MFA (`aal2`), open `/organizer/finals` to configure the finalist submission
  deadline, whether a live demo URL is optional or required, live demo presentation slots, and the
  weighted 5-criterion rubric (default 30/25/15/15/15).
- Finalist captains submit and replace versioned HTTPS links at `/finals/submissions` (private
  club-org GitHub repository, two-minute walkthrough, optional/required live demo URL, and demo
  instructions). URLs are validated for scheme and format without server-side fetching.
- After cutoff, organizers can record an audited late override, verify repository access scopes and
  secret hygiene before assigning judges, record conflicts/exclusions, open live judging, and reopen
  locked scorecards with a reason. Judges score only their assigned finalists at `/judge/finals`.
- Deliberation ranks teams using only eligible completed scorecards, applies automatic tie-breaks
  (Working prototype, then Business value, then organizer/judge deliberation), manages main ranking
  awards separately from special awards (such as a sponsor-confirmed Best Use of Devin award), and
  exports an audited CSV.
- Results publication and the optional public finalist gallery (`/finals/gallery`) are manually
  controlled by organizers. Gallery entries require both explicit team consent and deliberate
  organizer approval; confidential judge scores, notes, and private repository URLs are never
  exposed publicly.
- `finals-db.test.ts` verifies RLS, authorization, versioning, access checks, judging isolation,
  tie-breaks, awards, and public gallery privacy against embedded PostgreSQL 15; `finals-app.test.ts`
  and `finals-ui.test.tsx` cover feature flags, URL validation without server-side fetching, CSV
  auditing/escaping, and UI controls.

## Closeout and Sponsor Handoff (R5)

Apply `supabase/migrations/202612280007_closeout.sql` after R4 in staging first. Deploy with the
existing server-only `SUPABASE_SERVICE_ROLE_KEY`, set `NEXT_PUBLIC_FEATURE_CLOSEOUT=true`, and
confirm `features.closeoutWorkflowEnabled` at `/api/health`. Leave the flag off in production
until organizers approve the rollout. Disabling it hides closeout pages, navigation and APIs
without changing saved decisions or undoing an archive.

- Sign in with organizer MFA and open `/organizer/closeout`. Verify team consent, security
  review, and the approved agreement scope before approving sponsor repository access. Record
  access granted externally, if applicable. Public repo visibility is a separate approval.
  The app does not grant or transfer repositories or disclose participant contact details.
- Publish the recap and participant survey independently. `/showcase` displays only
  consented, organizer-approved finalist or award-winning entries after publication. A public
  repository link must match the URL approved separately on the handoff checklist.
- Set a retention policy and target with university guidance. Purge private data using the
  approved processes for the database, storage, and connected services; **Record PII purge**
  is an audited attestation, not a delete action. Archive closes registration without
  removing published closeout content. Both organizer exports are audited and omit student
  contact data, private links, and free-text notes.
- Record the deployment owner and handover notes. Create a draft for next year, then review
  dates, agreements, roles, and active event configuration before publishing. The draft
  uses the same shared degree-program rules and inherits the participant cap and waitlist
  setting, with registration disabled and no student data, teams, submissions or scores copied.

## Preview Deployment Instructions (Vercel)

1. Connect the club-owned GitHub repository to a club-owned **Vercel** project.
2. Configure Preview environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) pointing to the **staging** Supabase project, keeping all `NEXT_PUBLIC_FEATURE_*` flags `false` for R0.
3. Open a pull request to generate an isolated Vercel Preview URL. Do not deploy to production until the R1 launch checklist in PRD Section 8 is signed off.

## Architecture Decisions

- **Single Next.js (App Router) + TypeScript codebase:** Avoids a separate backend service while keeping server-side authorization and database access co-located and typed.
- **Event-scoped multi-year schema:** Every competition table carries `event_id` so the 2027 event can be archived and reused next year without schema rewrites.
- **Defense-in-depth authorization:** Every table enables and forces PostgreSQL Row-Level Security (`ENABLE` + `FORCE ROW LEVEL SECURITY`) with explicit deny defaults. Server code never trusts client-supplied roles or email domains.
- **Passwordless 6-digit OTP + Resend SMTP:** Public sign-up is restricted server-side to verified `@umich.edu` addresses; external judges can only authenticate via an active, unexpired organizer-issued `judge_invitations` row. No official UMich SSO integration or custom passwords.
- **Mandatory TOTP MFA for organizers:** Both server helpers (`evaluateRoleAccess`) and PostgreSQL RLS (`is_mfa_organizer`) require Supabase JWT `aal = 'aal2'` in addition to an active `organizer` role assignment.
- **Transactional team invariants:** Database partial unique indexes and a row-locking trigger (`enforce_team_membership_invariants`) prevent a student from holding accepted membership on two teams or exceeding 4 accepted members under concurrent joins.
- **Append-only audit log:** `audit_events` blocks `UPDATE` and `DELETE` via trigger and RLS.
- **Strict publication controls:** Draft milestones, unapproved sponsors, and draft agreements are filtered by `publication_status = 'approved'` in both RLS and app defaults.

## Test Plan

### Automated in CI (R0)
- **Auth & RBAC unit tests** (`src/__tests__/auth-policy.test.ts`): expired 6-digit codes (>10 min), single-use replay, brute-force attempts, unauthorized/lookalike domains, duplicate account casing detection, external judge invitation restrictions (active, expired, revoked, mismatched), resend cooldowns/rate limits, privilege escalation, organizer TOTP MFA (`aal1` vs `aal2`), participant-judge conflict, and degree-program onboarding requirement.
- **Team eligibility tests** (`src/__tests__/eligibility.test.ts`): valid 4-MBA team, valid 2-MBA/2-master's team, invalid 1-MBA/3-master's team, 3-person incomplete team, duplicate membership, missing binding agreement, capacity reached, deadline cutoff, and organizer override.
- **Public content & feature-flag tests** (`src/__tests__/event-defaults.test.ts`): R1+ flags off by default, approved milestones/sponsors only, no unapproved title sponsor.
- **Schema & RLS static checks** (`src/__tests__/migrations-rls.test.ts`): every table has `ENABLE` + `FORCE ROW LEVEL SECURITY`, `aal2` MFA check present, capacity/uniqueness/append-only triggers present, `supabase/config.toml` OTP/SMTP/MFA settings verified.
- **Organizer authorization tests** (`src/__tests__/organizer-db.test.ts`, `src/__tests__/organizer-app.test.ts`): organizer `aal2` enforcement in the database functions (run against in-process PostgreSQL via PGlite), server actions, pages and export route; exceptions, audit entries, counts, filters and CSV contents.

- **Team registration tests** (`src/__tests__/team-registration.test.ts`): applies the migrations to an embedded PostgreSQL 15 server and runs the P0.3 acceptance scenarios, including concurrent joins, against the real functions and RLS policies.

### Integration & E2E Plan (R1+ with Staging Supabase)
- Run RLS integration tests against a live Supabase instance using independent synthetic JWTs (anonymous, student A, student B, captain, judge, organizer `aal1`, organizer `aal2`) to verify direct REST/PostgREST calls cannot bypass policies.
- End-to-end Playwright flows for OTP sign-in, onboarding degree declaration, team creation/invites, concurrent 5th-member join rejection, and organizer CSV export.
