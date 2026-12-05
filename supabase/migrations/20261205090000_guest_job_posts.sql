-- ============================================================
-- No-account job posts (QR inserts, paid ads): private poster details,
-- a public bucket for job photos, and sign-up attribution.
-- ============================================================
-- Applied to production 5 Dec 2026 on Josh's OK (PR #31), via the Supabase
-- MCP apply_migration (remote version = its apply time, not this filename).
--
-- 1. public.guest_post_contacts: the private half of a job posted without an
--    account. The public listing row (listings) carries the first name
--    (in metadata.poster_first_name), postcode and description. The full
--    name, mobile, optional email, IP and user agent stay HERE: RLS on, no policy
--    for anon/authenticated, no grants to them. Staff read it through the
--    service role (server actions only). Purged after 12 months, like
--    listing_enquiries (purge_old_guest_post_contacts, run by the existing
--    /api/cron/purge-auth-events job).
--    consent_ip doubles as the per-IP rate-limit key (index below).
-- 2. storage bucket listing-photos: public read (the photos are part of the
--    public job ad), 2 MB per file, JPG/PNG/WebP only. Uploads only through
--    the service role in the server action; the browser strips EXIF/GPS and
--    shrinks each photo before upload (lib/shrink-photo.ts). No storage RLS
--    policies are added, so anon/authenticated cannot upload or list.
-- 3. user_profiles.signup_utm: the utm_source/medium/campaign a person
--    arrived with when they created their account (contractor door /fencer,
--    ads). Cleaned server-side (lib/utm.ts); never contains contact details.
--
-- Dry run (read-only, 5 Dec 2026): 0 rows in any existing table change.
--   guest_post_contacts: new, 0 rows.  storage.buckets: +1 row.
--   user_profiles: column added, nullable, no default, 0 rows rewritten.
--
-- Rollback (exact):
--   drop function if exists public.purge_old_guest_post_contacts();
--   drop table if exists public.guest_post_contacts;
--   alter table public.user_profiles drop column if exists signup_utm;
--   Bucket: NOT by SQL. storage.protect_delete() blocks direct DELETE on
--   storage.objects and storage.buckets, and a SQL delete would orphan the
--   files. Use Dashboard > Storage > listing-photos > Empty bucket, then
--   Delete bucket (or a service-role client: emptyBucket, then deleteBucket).
-- ============================================================

-- ---------- 1. private poster details ----------
create table if not exists public.guest_post_contacts (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  listing_id      uuid not null unique references public.listings(id) on delete cascade,
  full_name       text not null check (char_length(full_name) between 1 and 60),
  mobile          text not null check (mobile ~ '^\+614[0-9]{8}$'),
  email           text check (email is null or char_length(email) <= 255),
  postcode        text not null check (postcode ~ '^[0-9]{4}$'),
  consent_at      timestamptz not null default now(),
  consent_ip      inet,
  user_agent      text check (user_agent is null or char_length(user_agent) <= 512),
  utm_source      text,
  utm_medium      text,
  utm_campaign    text,
  turnstile       text not null default 'not_configured'
                    check (turnstile in ('passed', 'not_configured', 'unavailable')),
  claimed_user_id uuid references auth.users(id) on delete set null,
  claimed_at      timestamptz
);

create index if not exists idx_guest_post_contacts_ip_recent
  on public.guest_post_contacts (consent_ip, created_at desc);
create index if not exists idx_guest_post_contacts_mobile_recent
  on public.guest_post_contacts (mobile, created_at desc);
create index if not exists idx_guest_post_contacts_created
  on public.guest_post_contacts (created_at desc);

comment on table public.guest_post_contacts is
  'Private details of jobs posted without an account (full name, email, IP). Service role only; purged after 12 months.';

alter table public.guest_post_contacts enable row level security;

create policy "Service role manages guest post contacts"
  on public.guest_post_contacts for all to service_role
  using (true) with check (true);

revoke all on public.guest_post_contacts from public, anon, authenticated;
grant all on public.guest_post_contacts to service_role;

create or replace function public.purge_old_guest_post_contacts()
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  n integer;
begin
  delete from public.guest_post_contacts where created_at < now() - interval '12 months';
  get diagnostics n = row_count;
  return n;
end;
$fn$;
revoke all on function public.purge_old_guest_post_contacts() from public, anon, authenticated;
grant execute on function public.purge_old_guest_post_contacts() to service_role;

-- ---------- 2. job photo bucket ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ---------- 3. sign-up attribution ----------
alter table public.user_profiles add column if not exists signup_utm jsonb;
comment on column public.user_profiles.signup_utm is
  'utm_source/medium/campaign the account arrived with (cleaned, no contact details).';
