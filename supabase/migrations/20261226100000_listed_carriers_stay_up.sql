-- ============================================================
-- Carriers we listed stay up until claimed, like every other business
-- ============================================================
-- unclaimed_profiles_stay_up (20261225021704) covered services only, because
-- "freight" was loads and backloads. A carrier we found online is a business,
-- not a load. 119 were loaded on 26 Dec 2026 and would all have dropped off on
-- 9 Feb 2027.
--
-- Same rules, one more kind of row: freight, scraped, no owner, side 'supply'
-- (a carrier). A load needing a truck (side 'demand') and anything a member
-- posted keep their own dates.
--
-- Rollback: run the two functions and the trigger again as they are in
-- 20261225021704_unclaimed_profiles_stay_up.sql, then
--   update public.listings set expires_at = now() + interval '45 days'
--    where kind = 'freight' and expires_at = '2099-12-31 00:00:00+00';
-- ============================================================

create or replace function public.unclaimed_service_stays_up()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if (new.kind = 'service_offering' or (new.kind = 'freight' and new.side = 'supply'))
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
  before insert or update of status, expires_at, kind, side, data_source, user_id, metadata, under_review, flag_count, canonical_listing_id
  on public.listings
  for each row execute function public.unclaimed_service_stays_up();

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
     where l.kind in ('service_offering', 'freight') and l.data_source = 'scraped' and l.user_id is null and l.status = 'active'
       and l.expires_at >= '2099-01-01 00:00:00+00'
       and public.leave_business_alone(l.business_id);
  end if;
  return null;
end;
$fn$;
revoke all on function public.left_alone_drops_off() from public, anon, authenticated;

-- Fires the trigger above, which leaves the date alone on any it doesn't keep up.
update public.listings
   set expires_at = expires_at
 where kind = 'freight' and side = 'supply' and data_source = 'scraped' and user_id is null and status = 'active';
