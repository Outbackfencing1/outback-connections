-- ============================================================
-- Phone numbers a business publishes itself, and "fix or remove this"
-- ============================================================
-- DRAFT: not applied. Needs Josh's OK. Applying it shows NO number: every row
-- starts with shown = false, and an admin switches them on afterwards.
--
-- published_contacts    one row per listed business whose own website we looked
--                       at: was the number we hold on it, and on which page.
--                       Visitors can read a row only once shown is true.
-- listing_fix_requests  "take it down" or "this is wrong" from the business,
--                       with no account. SERVICE ROLE ONLY; holds a name or
--                       number if they left one; cleared after 12 months.
--
-- Changes nothing that is already there. The numbers in
-- listing_sources.raw_payload stay private.
--
-- Rollback: drop function public.purge_old_fix_requests();
--   drop table public.listing_fix_requests; drop table public.published_contacts;
-- ============================================================

create table if not exists public.published_contacts (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  result      text not null check (result in ('on_their_site', 'not_found', 'no_answer', 'not_their_site')),
  phone       text,
  page_url    text check (page_url is null or page_url ~ '^https?://'),
  checked_at  timestamptz not null default now(),
  shown       boolean not null default false,
  -- They asked us to take the number off. It never comes back by itself.
  removed_at  timestamptz,
  constraint shown_only_when_published check (
    not shown or (result = 'on_their_site' and phone is not null and page_url is not null and removed_at is null)
  )
);
comment on table public.published_contacts is
  'A listed business''s number, only where it is on the business''s own website. Public once shown is true.';
alter table public.published_contacts enable row level security;
revoke all on public.published_contacts from anon, authenticated;
grant select on public.published_contacts to anon, authenticated;
grant all on public.published_contacts to service_role;
drop policy if exists "Anyone reads shown contacts" on public.published_contacts;
create policy "Anyone reads shown contacts" on public.published_contacts
  for select to anon, authenticated using (shown);

create table if not exists public.listing_fix_requests (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  listing_id  uuid not null references public.listings(id) on delete cascade,
  kind        text not null check (kind in ('take_down', 'hide_number', 'fix')),
  message     text check (message is null or length(message) <= 1000),
  reply_to    text check (reply_to is null or length(reply_to) <= 120),
  ip          inet,
  settled_at  timestamptz
);
create index if not exists idx_fix_requests_open on public.listing_fix_requests (created_at desc) where settled_at is null;
create index if not exists idx_fix_requests_ip on public.listing_fix_requests (ip, created_at desc);
comment on table public.listing_fix_requests is
  'Service role only. A business asking us to fix or take down its listing.';
alter table public.listing_fix_requests enable row level security;
revoke all on public.listing_fix_requests from anon, authenticated;
grant all on public.listing_fix_requests to service_role;

create or replace function public.purge_old_fix_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  n integer;
begin
  update public.listing_fix_requests
     set message = null, reply_to = null, ip = null
   where created_at < now() - interval '12 months'
     and (message is not null or reply_to is not null or ip is not null);
  get diagnostics n = row_count;
  return n;
end;
$fn$;
revoke all on function public.purge_old_fix_requests() from public, anon, authenticated;
grant execute on function public.purge_old_fix_requests() to service_role;
