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
-- Run 20261225150000 first: it holds leave_business_alone(). The numbers in
-- listing_sources.raw_payload stay private.
--
-- apply_fix_request()    takes the page or the number off in one step, and keeps
--                       what it changed, so undo_fix_request() can put exactly
--                       that back. The business is hidden with its page, so it
--                       leaves the People list as well. Service role only.
--
-- Rollback (put back any page someone took down first, with undo_fix_request):
--   drop trigger trg_left_alone_no_number on public.business_outreach;
--   drop trigger trg_stopped_no_number on public.fencer_private;
--   drop function public.left_alone_no_number(); drop function public.stopped_no_number();
--   drop function public.undo_fix_request(uuid); drop function public.apply_fix_request(uuid);
--   drop function public.purge_old_fix_requests();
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
  -- What applying it changed: {"listings": [..], "business": bool, "number": {..}, "own_number": ".."}
  undo        jsonb,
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

create or replace function public.apply_fix_request(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  r record;
  v_undo jsonb := '{}'::jsonb;
  v_pages jsonb;
  v_number jsonb;
  v_own text;
  v_hidden integer := 0;
begin
  select q.id, q.kind, q.listing_id, l.business_id
    into r
    from public.listing_fix_requests q
    join public.listings l on l.id = q.listing_id
   where q.id = p_id and q.undo is null and q.settled_at is null
     and l.data_source = 'scraped' and l.user_id is null
     for update of q, l;
  if not found or r.kind not in ('take_down', 'hide_number') then
    return false;
  end if;

  -- The number first: ours from their website, and one they ticked to show.
  select jsonb_build_object('shown', c.shown, 'removed_at', c.removed_at) into v_number
    from public.published_contacts c where c.business_id = r.business_id;
  if v_number is not null then
    update public.published_contacts set shown = false, removed_at = now() where business_id = r.business_id;
    v_undo := v_undo || jsonb_build_object('number', v_number);
  end if;
  select f.public_phone into v_own from public.confirmed_fencers f where f.listing_id = r.listing_id;
  if v_own is not null then
    update public.confirmed_fencers set public_phone = null where listing_id = r.listing_id;
    v_undo := v_undo || jsonb_build_object('own_number', v_own);
  end if;

  if r.kind = 'take_down' then
    -- Their page, and any other we made for the same business.
    select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'status', l.status)), '[]'::jsonb) into v_pages
      from public.listings l
     where (l.id = r.listing_id or l.business_id = r.business_id)
       and l.data_source = 'scraped' and l.user_id is null and l.status in ('active', 'expired');
    update public.listings l set status = 'pending_review'
      from jsonb_array_elements(v_pages) as p
     where l.id = (p->>'id')::uuid;
    update public.businesses b set status = 'hidden'
     where b.id = r.business_id and b.status = 'active' and b.claimed_by is null
       and not exists (select 1 from public.listings o where o.business_id = b.id and o.user_id is not null and o.status = 'active');
    get diagnostics v_hidden = row_count;
    v_undo := v_undo || jsonb_build_object('listings', v_pages, 'business', v_hidden > 0);
  end if;

  update public.listing_fix_requests set undo = v_undo where id = p_id;
  return true;
end;
$fn$;
revoke all on function public.apply_fix_request(uuid) from public, anon, authenticated;
grant execute on function public.apply_fix_request(uuid) to service_role;

create or replace function public.undo_fix_request(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  r record;
begin
  select q.id, q.listing_id, q.undo, l.business_id
    into r
    from public.listing_fix_requests q
    join public.listings l on l.id = q.listing_id
   where q.id = p_id and q.undo is not null and q.settled_at is null
     for update of q, l;
  if not found then
    return false;
  end if;
  if r.undo ? 'number' then
    update public.published_contacts
       set removed_at = (r.undo->'number'->>'removed_at')::timestamptz,
           shown = (r.undo->'number'->>'shown')::boolean
     where business_id = r.business_id
       and (result = 'on_their_site' or not (r.undo->'number'->>'shown')::boolean);
  end if;
  if r.undo ? 'own_number' then
    update public.confirmed_fencers set public_phone = r.undo->>'own_number'
     where listing_id = r.listing_id and public_phone is null;
  end if;
  if (r.undo->>'business')::boolean then
    update public.businesses set status = 'active' where id = r.business_id and status = 'hidden';
  end if;
  update public.listings l set status = p->>'status'
    from jsonb_array_elements(coalesce(r.undo->'listings', '[]'::jsonb)) as p
   where l.id = (p->>'id')::uuid and l.status = 'pending_review';
  update public.listing_fix_requests set settled_at = now() where id = p_id;
  return true;
end;
$fn$;
revoke all on function public.undo_fix_request(uuid) from public, anon, authenticated;
grant execute on function public.undo_fix_request(uuid) to service_role;

-- Asked to be left alone, or "don't show me to farmers": their number goes too.
create or replace function public.left_alone_no_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.outreach_status in ('do_not_contact', 'invalid_duplicate') then
    update public.published_contacts c set shown = false
     where c.shown and public.leave_business_alone(c.business_id);
  end if;
  return null;
end;
$fn$;
revoke all on function public.left_alone_no_number() from public, anon, authenticated;
drop trigger if exists trg_left_alone_no_number on public.business_outreach;
create trigger trg_left_alone_no_number
  after insert or update of outreach_status on public.business_outreach
  for each row execute function public.left_alone_no_number();

create or replace function public.stopped_no_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.stopped_at is not null then
    update public.published_contacts c set shown = false
      from public.listings l
     where l.id = new.listing_id and c.business_id = l.business_id and c.shown;
  end if;
  return null;
end;
$fn$;
revoke all on function public.stopped_no_number() from public, anon, authenticated;
drop trigger if exists trg_stopped_no_number on public.fencer_private;
create trigger trg_stopped_no_number
  after insert or update of stopped_at on public.fencer_private
  for each row execute function public.stopped_no_number();
