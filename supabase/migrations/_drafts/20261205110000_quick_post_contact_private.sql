-- DRAFT — NOT APPLIED. Needs Josh's OK. Must be applied BEFORE the PR #31
-- branch deploys (with 20261205090000_guest_job_posts.sql, already applied).
-- Revised 5 Dec 2026 after a second read-only review (the first version's
-- check could evaluate to NULL, which Postgres accepts; see below).
--
-- Keep a no-account poster's mobile out of public.listings.
--
-- Why: anon holds column SELECT on listings.contact_phone / contact_email
-- (granted 17 Oct 2026, 20261017064007), and RLS lets anyone read active,
-- expired and closed rows. A mobile written there is readable by anyone with
-- the public API key, whatever the page shows. So the no-account form
-- (app/post/quick-actions.ts) now writes NO contact column on the listing;
-- the mobile stays in the private guest_post_contacts table (service role
-- only, purged after 12 months), and the detail pages show it to signed-in
-- viewers from the server (lib/guest-contact.ts), as the form promises.
--
-- listings_contact_required demands a phone, an email or a source URL on
-- every listing, which such a row no longer has. This widens it for exactly
-- those rows: a first-party row (manual / claimed) whose metadata contains
-- posted_via = 'quick_form'. Every row that passes today still passes, and
-- every other contact-less row is still refused.
--
-- The test is jsonb containment (metadata @> ...), not metadata->>'posted_via'
-- = 'quick_form': the latter is NULL when the key is missing, a CHECK that is
-- NULL passes, and that would have switched the check off for every
-- first-party row (140 manual + 2 claimed today, none with posted_via).
-- metadata and data_source are NOT NULL, so this check is never NULL.
--
-- Dry run, live data 5 Dec 2026 (read-only SELECTs):
--   rows that change: 0. Existing rows failing the new check: 0 of 1,029.
--   The new expression on sample rows with no phone, email or source URL:
--     manual  {}                         -> refused (old draft: NULL, accepted)
--     manual  {"utm":...}                -> refused (old draft: NULL, accepted)
--     claimed {}                         -> refused (old draft: NULL, accepted)
--     manual  {"posted_via":null}        -> refused (old draft: NULL, accepted)
--     manual  {"posted_via":"form"}      -> refused
--     manual  {"posted_via":"quick_form"} -> accepted
--     claimed {"posted_via":"quick_form"} -> accepted
--     scraped {"posted_via":"quick_form"} -> refused
--     scraped {}                         -> refused
-- No new table, so no RLS change.
--
-- Rollback (only if the no-account form is withdrawn):
--   1. Take the no-account form off first (revert app/post/quick-actions.ts),
--      or every no-account post fails the old check with "try again".
--   2. Never copy a mobile or email from guest_post_contacts into listings:
--      anon can read those columns. Hiding a row does not help either: a
--      CHECK covers every row whatever its status, unfinished drafts included.
--      Do not re-add the old check NOT VALID: a NOT VALID check still applies
--      to updates, so the daily expiry cron's bulk update would fail on the
--      first quick-form row that expires.
--   3. Run as ONE transaction. It gives each contact-less quick-form row its
--      own page on this site as source_url (no personal data; source_url is
--      only shown on scraped and syndicated rows), then restores the old check:
--   begin;
--   update public.listings
--      set source_url = 'https://www.outbackconnections.com.au/'
--            || case kind when 'job' then 'jobs/' else 'services/listing/' end || slug
--    where metadata @> '{"posted_via":"quick_form"}'::jsonb
--      and contact_email is null and contact_phone is null and source_url is null;
--   alter table public.listings drop constraint listings_contact_required;
--   alter table public.listings add constraint listings_contact_required
--     check (contact_email is not null or contact_phone is not null or source_url is not null);
--   commit;

alter table public.listings drop constraint listings_contact_required;

alter table public.listings add constraint listings_contact_required check (
  contact_email is not null
  or contact_phone is not null
  or source_url is not null
  or (data_source in ('manual', 'claimed')
      and metadata @> '{"posted_via":"quick_form"}'::jsonb)
);
