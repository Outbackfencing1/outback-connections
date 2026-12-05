-- DRAFT — NOT APPLIED. Needs Josh's OK. Apply after
-- 20261205100000_directory_dedupe_dec2026.sql.
-- Revised 5 Dec 2026 after a read-only review against live data and the
-- production code (PR #31): the first draft would have blocked the daily
-- adopt-staff-posts cron.
--
-- A database guard against duplicate phone numbers on contractor listings.
--
-- Every duplicate found on 5 Dec 2026 came the same way: the same business
-- imported a second time under a different source key (another Google place
-- id, or a staff entry), with the same phone. So the guard sits where a NEW
-- directory row is written: an AFTER INSERT trigger on listing_sources.
--
--   * It refuses a new ACTIVE source row when its phone (private raw_payload)
--     matches a live service_offering listing IN THE SAME CATEGORY, checking
--     both the private source phone and listings.contact_phone. The ingest RPC
--     then fails for that one row: /dashboard/directory/add shows
--     "duplicate_contractor_phone: ... LST-XXXXXXXX", the bulk import counts
--     it as failed. Each RPC call is its own transaction, so nothing else in a
--     batch is affected, and nothing half-written is left.
--   * AFTER INSERT, not BEFORE: ingest upserts listing_sources with
--     ON CONFLICT (source_platform, source_external_id) DO UPDATE, and AFTER
--     INSERT triggers do not fire on the update path. The monthly re-import of
--     rows we already have is never blocked (every live service listing has
--     its source row today), so an existing pair that legitimately shares a
--     number can't be quietly expired by a failed refresh.
--   * Not guarded:
--     - inactive source rows (active = false). The adopt-staff-posts cron
--       writes one to archive a staff post's contact privately; it is not a
--       directory row;
--     - a clash with a staff member's own public-form post while the cron can
--       still pick it up: active, data_source 'manual', owned by a non-admin
--       staff or directory-contributor account (the cron's own selection). The
--       cron ingests the re-filed row first and closes the original after, so
--       the original must not count as a duplicate of its own copy. If a THIRD
--       live row in the category has the phone, the guard still refuses the
--       ingest, and the cron now holds the staff post for a person
--       (app/api/cron/adopt-staff-posts/route.ts, PR #31). Non-admin staff
--       have been sent to /dashboard/directory/add instead of the public
--       offering form since 2 Oct 2026 (d959f86); 0 such posts are live today;
--     - anything that isn't an 02/03/04/07/08 number (landline or mobile, 10
--       digits). 13 / 1300 / 1800 numbers are shared by franchises, so they
--       don't identify one business. That also means the guard would NOT have
--       caught one of the 5 Dec duplicates (Sunset Fencing, two rows on one
--       1300 number): name-and-town checks and the review worklist find those;
--     - other categories: one business can honestly offer two services (an
--       earthmover who also fences). Same phone + same category is the
--       duplicate pattern;
--     - first-party posts through the post forms (they don't write
--       listing_sources);
--     - changes on the UPDATE path (a re-import that moves a row to another
--       category, an admin status change). Inserts are where duplicates came
--       from.
--   * It does not lock. Two inserts with the same phone in transactions that
--     overlap can both pass, because neither sees the other's row until it
--     commits. Staff add rows one at a time and the bulk import calls the RPC
--     one row after another, so this needs two people adding the same business
--     in the same second; a later duplicate check would catch it.
--
-- public.phone_key() mirrors phoneKey() in lib/au-mobile.ts; keep the two in
-- step (tests/guest-posting-libs.test.ts covers the TypeScript side).
--
-- Dry run, 5 Dec 2026: no existing row changes (the trigger only acts on future
-- inserts). Objects: +2 functions, +1 expression index on listing_sources
-- (1,020 rows with a phone key), +1 trigger. After the dedupe migration, 4
-- live pairs still share a phone in the same category (all 4 on the review
-- worklist); the guard leaves them alone. The staff-post exemption covers 0
-- live rows today (1 non-admin staff account, 0 active manual offerings), and
-- the adopt cron has 0 candidates.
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
  with d0 as (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d),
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
  -- Only active directory rows with a full Australian number (02/03/04/07/08).
  if v_key is null
     or v_key !~ '^0[23478][0-9]{8}$'
     or not coalesce(new.active, true) then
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
     -- a staff member's public-form post that the adopt cron will re-file
     -- (the cron's selection: active, manual, non-admin staff or contributor)
     and not (
       o.data_source = 'manual'
       and o.status = 'active'
       and exists (
         select 1
           from public.user_profiles p
          where p.user_id = o.user_id
            and (coalesce(p.is_staff, false) or coalesce(p.directory_contributor, false))
            and not coalesce(p.is_admin, false)))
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
