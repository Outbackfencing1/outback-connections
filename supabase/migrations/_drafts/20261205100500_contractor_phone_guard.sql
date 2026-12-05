-- DRAFT — NOT APPLIED. Needs Josh's OK. Apply after
-- 20261205100000_directory_dedupe_dec2026.sql.
--
-- A database guard against duplicate phone numbers on contractor listings.
--
-- Every duplicate found on 5 Dec 2026 came the same way: the same business
-- imported a second time under a different source key (another Google place
-- id, or a staff entry), with the same phone. So the guard sits where a NEW
-- directory row is written: an AFTER INSERT trigger on listing_sources.
--
--   * It refuses a new source row when its phone (private raw_payload) matches
--     a live service_offering listing IN THE SAME CATEGORY, checking both the
--     private source phone and listings.contact_phone (first-party posts).
--     The ingest RPC then fails for that one row: /dashboard/directory/add
--     shows "duplicate_contractor_phone: ... LST-XXXXXXXX", and the bulk
--     import counts it as failed. Each RPC call is its own transaction, so
--     nothing else in a batch is affected.
--   * AFTER INSERT, not BEFORE: ingest upserts listing_sources with
--     ON CONFLICT ... DO UPDATE, and AFTER INSERT triggers do not fire on the
--     update path. The monthly re-import of rows we already have is never
--     blocked, so an existing pair that legitimately shares a number can't be
--     quietly expired by a failed refresh.
--   * Same category only: one business can honestly offer two services (an
--     earthmover who also fences). Same phone + same category is the
--     duplicate pattern.
--   * First-party posts (a contractor's own listing) are not blocked: they do
--     not write listing_sources. A business that posts a listing we already
--     have is a claim to handle, not an error to show them.
--
-- public.phone_key() mirrors phoneKey() in lib/au-mobile.ts; keep the two in
-- step (tests/guest-posting-libs.test.ts covers the TypeScript side).
--
-- Dry run, 5 Dec 2026: no existing row changes (the trigger only acts on future
-- inserts). Objects: +2 functions, +1 expression index on listing_sources
-- (about 1,020 rows), +1 trigger. After the dedupe migration, 4 live pairs
-- still share a phone in the same category (flagged 'shared_phone' or
-- 'location' there); the guard leaves them alone.
--
-- Rollback (exact):
--   drop trigger if exists listing_sources_duplicate_phone_guard on public.listing_sources;
--   drop function if exists public.guard_duplicate_contractor_phone();
--   drop index if exists public.listing_sources_phone_key_idx;
--   drop function if exists public.phone_key(text);

create or replace function public.phone_key(p text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  with d0 as (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d),
       d1 as (select case when d like '0061%' then substr(d, 3) else d end as d from d0),
       d2 as (select case when d like '61%' and length(d) >= 11 then '0' || substr(d, 3) else d end as d from d1),
       d3 as (select case when d like '00%' then substr(d, 2) else d end as d from d2)
  select case when length(d) between 6 and 12 then d end from d3;
$$;

comment on function public.phone_key(text) is
  'Digits-only comparison key for an Australian phone number. Mirrors phoneKey() in lib/au-mobile.ts.';

create index if not exists listing_sources_phone_key_idx
  on public.listing_sources (public.phone_key(raw_payload->>'phone'))
  where raw_payload ? 'phone';

create or replace function public.guard_duplicate_contractor_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key   text := public.phone_key(new.raw_payload->>'phone');
  v_kind  text;
  v_cat   uuid;
  v_stat  text;
  v_clash text;
begin
  if v_key is null then
    return null;
  end if;

  select l.kind, l.category_id, l.status
    into v_kind, v_cat, v_stat
    from public.listings l
   where l.id = new.listing_id;

  if v_kind is distinct from 'service_offering'
     or v_stat not in ('active', 'pending_review', 'pending_verification') then
    return null;
  end if;

  select o.anonymised_id
    into v_clash
    from public.listings o
   where o.id <> new.listing_id
     and o.kind = 'service_offering'
     and o.category_id = v_cat
     and o.status in ('active', 'pending_review', 'pending_verification')
     and o.canonical_listing_id is null
     and (
       o.id in (
         select s.listing_id
           from public.listing_sources s
          where s.raw_payload ? 'phone'
            and public.phone_key(s.raw_payload->>'phone') = v_key)
       or public.phone_key(o.contact_phone) = v_key)
   limit 1;

  if v_clash is not null then
    raise exception 'duplicate_contractor_phone: this phone is already on live listing % in the same category', v_clash
      using errcode = 'unique_violation',
            hint = 'Open that listing and add anything new to it instead of creating a second one.';
  end if;

  return null;
end;
$$;

create trigger listing_sources_duplicate_phone_guard
  after insert on public.listing_sources
  for each row
  execute function public.guard_duplicate_contractor_phone();

-- Helpers are not part of the public API.
revoke all on function public.phone_key(text) from public, anon, authenticated;
revoke all on function public.guard_duplicate_contractor_phone() from public, anon, authenticated;
grant execute on function public.phone_key(text) to service_role;
