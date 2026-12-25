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
--      It does not keep up: a business that asked to be left alone (found by
--      name and postcode too, as the import does) or is marked invalid, one
--      staff couldn't confirm is trading, one that's flagged, or a duplicate.
--      Those drop off by themselves, 30 days after they're marked.
--   2. The ones that are up now get it.
--   3. The ones that dropped off come back, except: any of those above, a
--      hidden business, or the same phone number, or the same name and postcode,
--      as one that is up (they were in there twice).
--
-- When an owner claims a profile it keeps the far date: approve_claim() only
-- changes a date that has passed. It comes down when they take it down.
--
-- Rollback:
--   drop trigger trg_left_alone_drops_off on public.business_outreach;
--   drop function public.left_alone_drops_off();
--   drop trigger trg_unclaimed_stays_up on public.listings;
--   drop function public.unclaimed_service_stays_up();
--   drop function public.leave_business_alone(uuid);
--   update public.listings set expires_at = now() + interval '180 days'
--    where expires_at = '2099-12-31 00:00:00+00';
-- The entries step 3 put back are marked metadata->>'put_back_on' = the day
-- this ran; to take those down again:
--   update public.listings set status = 'expired', expires_at = now()
--    where metadata ? 'put_back_on' and user_id is null;
-- ============================================================

create or replace function public.leave_business_alone(p_business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (
    select 1
      from public.businesses b
      join public.business_outreach o on o.outreach_status in ('do_not_contact', 'invalid_duplicate')
      join public.businesses m on m.id = o.business_id
     where b.id = p_business
       and (
         m.id in (b.id, b.canonical_business_id)
         or (
           o.outreach_status = 'do_not_contact'
           and (
             m.canonical_business_id = b.id
             or (
               m.postcode = b.postcode
               and exists (
                 select 1
                   from unnest(array[b.trading_name, b.legal_name]) as x(name),
                        unnest(array[m.trading_name, m.legal_name]) as y(name)
                  where nullif(regexp_replace(replace(lower(x.name), '&', 'and'), '[^a-z0-9]', '', 'g'), '')
                      = regexp_replace(replace(lower(y.name), '&', 'and'), '[^a-z0-9]', '', 'g')
               )
             )
           )
         )
       )
  );
$fn$;
revoke all on function public.leave_business_alone(uuid) from public, anon, authenticated;
grant execute on function public.leave_business_alone(uuid) to service_role;

create or replace function public.unclaimed_service_stays_up()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.kind = 'service_offering'
     and new.data_source = 'scraped'
     and new.user_id is null
     and new.status = 'active'
  then
    if new.canonical_listing_id is null
       and not coalesce(new.under_review, false)
       and coalesce(new.flag_count, 0) = 0
       and coalesce(new.metadata->>'last_check_result', '') <> 'not_found'
       and not public.leave_business_alone(new.business_id)
    then
      new.expires_at := '2099-12-31 00:00:00+00';
    elsif new.expires_at >= '2099-01-01 00:00:00+00' then
      new.expires_at := now() + interval '30 days';
    end if;
  end if;
  return new;
end;
$fn$;
revoke all on function public.unclaimed_service_stays_up() from public, anon, authenticated;

drop trigger if exists trg_unclaimed_stays_up on public.listings;
create trigger trg_unclaimed_stays_up
  before insert or update of status, expires_at, kind, data_source, user_id, metadata, under_review, flag_count, canonical_listing_id
  on public.listings
  for each row execute function public.unclaimed_service_stays_up();

-- Marking a business "do not contact" or "invalid" doesn't touch its listing,
-- so give that listing an end date again.
create or replace function public.left_alone_drops_off()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.outreach_status in ('do_not_contact', 'invalid_duplicate') then
    update public.listings l
       set expires_at = now() + interval '30 days'
     where l.kind = 'service_offering' and l.data_source = 'scraped' and l.user_id is null and l.status = 'active'
       and l.expires_at >= '2099-01-01 00:00:00+00'
       and public.leave_business_alone(l.business_id);
  end if;
  return null;
end;
$fn$;
revoke all on function public.left_alone_drops_off() from public, anon, authenticated;

drop trigger if exists trg_left_alone_drops_off on public.business_outreach;
create trigger trg_left_alone_drops_off
  after insert or update of outreach_status on public.business_outreach
  for each row execute function public.left_alone_drops_off();

-- Fires the trigger above, which leaves the date alone on any it doesn't keep up.
update public.listings
   set expires_at = expires_at
 where kind = 'service_offering' and data_source = 'scraped' and user_id is null and status = 'active';

with found as (
  select l.id, l.status, l.postcode,
         lower(btrim(l.title)) as name,
         coalesce(l.under_review, false) or l.flag_count > 0 or l.canonical_listing_id is not null
           or l.metadata->>'last_check_result' is not distinct from 'not_found'
           or b.id is null or b.status <> 'active' or b.claim_status <> 'unclaimed' or b.claimed_by is not null
           or public.leave_business_alone(b.id) as leave,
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
