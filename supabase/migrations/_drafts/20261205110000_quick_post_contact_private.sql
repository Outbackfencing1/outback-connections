-- DRAFT — NOT APPLIED. Needs Josh's OK. Must be applied BEFORE the PR #31
-- branch deploys (with 20261205090000_guest_job_posts.sql, already applied).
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
-- those rows: a first-party row marked posted_via = 'quick_form'. Every row
-- that passes today still passes; nothing else changes.
--
-- Dry run, 5 Dec 2026: 0 rows change. 0 existing rows fail the new check
-- (0 rows lack all three contact fields; 0 rows are quick_form posts yet).
-- No new table, so no RLS change.
--
-- Rollback (exact; first give any quick_form row a contact or hide it, or
-- the old check will refuse to come back):
--   alter table public.listings drop constraint listings_contact_required;
--   alter table public.listings add constraint listings_contact_required
--     check (contact_email is not null or contact_phone is not null or source_url is not null);

alter table public.listings drop constraint listings_contact_required;

alter table public.listings add constraint listings_contact_required check (
  contact_email is not null
  or contact_phone is not null
  or source_url is not null
  or (data_source in ('manual', 'claimed') and metadata->>'posted_via' = 'quick_form')
);
