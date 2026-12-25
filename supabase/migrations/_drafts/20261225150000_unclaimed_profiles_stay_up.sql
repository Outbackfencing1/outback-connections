-- ============================================================
-- Listed businesses stay up until someone claims them
-- ============================================================
-- DRAFT: not applied. Needs Josh's OK, then move out of _drafts under the
-- version it runs as.
--
-- A service profile we found online (service_offering, scraped, no owner) no
-- longer expires. expires_at is NOT NULL and every page and policy compares it
-- with now(), so "no end date" is a date far away: 31 Dec 2099. The site shows
-- no date for it (lib/listing-expiry.ts).
--
--   1. A trigger sets that date whenever such a row is saved as active, so an
--      import, a staff check or the daily job can't shorten it. Jobs, freight,
--      things for sale and anything a member posted keep their own dates.
--   2. The ones that are up now get it.
--   3. The ones that dropped off come back, except: flagged or under review,
--      merged into another entry, a hidden business, asked to be left alone or
--      marked invalid, or the same phone number, or the same name and postcode,
--      as one that is up (they were in there twice).
--
-- When an owner claims a profile it keeps the far date: approve_claim() only
-- changes a date that has passed. It comes down when they take it down.
--
-- Rollback:
--   drop trigger trg_unclaimed_stays_up on public.listings;
--   drop function public.unclaimed_service_stays_up();
--   update public.listings set expires_at = now() + interval '180 days'
--    where expires_at = '2099-12-31 00:00:00+00';
-- The entries step 3 put back are marked metadata->>'put_back_on' = the day
-- this ran; to take those down again:
--   update public.listings set status = 'expired', expires_at = now()
--    where metadata ? 'put_back_on' and user_id is null;
-- ============================================================

create or replace function public.unclaimed_service_stays_up()
returns trigger
language plpgsql
set search_path = ''
as $fn$
begin
  if new.kind = 'service_offering'
     and new.data_source = 'scraped'
     and new.user_id is null
     and new.status = 'active'
  then
    new.expires_at := '2099-12-31 00:00:00+00';
  end if;
  return new;
end;
$fn$;
revoke all on function public.unclaimed_service_stays_up() from public, anon, authenticated;

drop trigger if exists trg_unclaimed_stays_up on public.listings;
create trigger trg_unclaimed_stays_up
  before insert or update of status, expires_at, kind, data_source, user_id on public.listings
  for each row execute function public.unclaimed_service_stays_up();

update public.listings
   set expires_at = '2099-12-31 00:00:00+00'
 where kind = 'service_offering' and data_source = 'scraped' and user_id is null and status = 'active';

with found as (
  select l.id, l.status, l.postcode,
         lower(btrim(l.title)) as name,
         coalesce(l.under_review, false) or l.flag_count > 0 or l.canonical_listing_id is not null
           or b.id is null or b.status <> 'active' or b.claim_status <> 'unclaimed' or b.claimed_by is not null
           or exists (select 1 from public.business_outreach o
                       where o.business_id = b.id
                         and o.outreach_status in ('do_not_contact', 'invalid_duplicate')) as leave,
         (select nullif(regexp_replace(regexp_replace(max(s.raw_payload->>'phone'), '[^0-9]', '', 'g'), '^61', '0'), '')
            from public.listing_sources s where s.listing_id = l.id) as phone
    from public.listings l
    left join public.businesses b on b.id = l.business_id
   where l.kind = 'service_offering' and l.data_source = 'scraped' and l.user_id is null
     and l.status in ('active', 'expired')
),
back as (
  select f.id,
         -- Two dropped entries can also be the same business: keep one.
         row_number() over (partition by coalesce(f.phone, f.id::text) order by f.id) as copy
    from found f
   where f.status = 'expired' and not f.leave
     and not exists (select 1 from found up
                      where up.status = 'active'
                        and (up.phone = f.phone or (up.name = f.name and up.postcode = f.postcode)))
)
update public.listings l
   set status = 'active',
       metadata = coalesce(l.metadata, '{}'::jsonb)
         || jsonb_build_object('put_back_on', to_char(now() at time zone 'Australia/Sydney', 'YYYY-MM-DD'))
  from back
 where back.id = l.id and back.copy = 1;
