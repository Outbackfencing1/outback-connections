-- ============================================================
-- A listed business's town shows on its page
-- ============================================================
-- The import keeps the town in listings.metadata, but every page, and the search
-- by town, reads businesses.suburb. So 1,145 pages said "in the 2798 area"
-- instead of "in Millthorpe", and searching a small town missed them.
--
--   1. A trigger copies the town over when we list a business.
--   2. The ones already listed get theirs.
--
-- Only an empty town, and only a business nobody runs: never over what an owner
-- typed.
--
-- Rollback:
--   drop trigger trg_listed_business_town on public.listings;
--   drop function public.listed_business_town();
-- The towns filled in can stay: they came from the same listing.
-- ============================================================

create or replace function public.listed_business_town()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.data_source = 'scraped' and new.user_id is null and new.business_id is not null
     and nullif(btrim(new.metadata->>'suburb'), '') is not null
  then
    update public.businesses b
       set suburb = btrim(new.metadata->>'suburb')
     where b.id = new.business_id
       and nullif(btrim(b.suburb), '') is null
       and b.postcode = new.postcode
       and b.claim_status = 'unclaimed'
       and b.claimed_by is null;
  end if;
  return null;
end;
$fn$;
revoke all on function public.listed_business_town() from public, anon, authenticated;

drop trigger if exists trg_listed_business_town on public.listings;
create trigger trg_listed_business_town
  after insert or update of metadata, business_id on public.listings
  for each row execute function public.listed_business_town();

-- One town each: the live listing's first, then the newest.
with town as (
  select distinct on (l.business_id) l.business_id, l.postcode, btrim(l.metadata->>'suburb') as suburb
    from public.listings l
   where l.data_source = 'scraped' and l.user_id is null and l.business_id is not null
     and nullif(btrim(l.metadata->>'suburb'), '') is not null
   order by l.business_id, (l.status = 'active') desc, l.created_at desc
)
update public.businesses b
   set suburb = town.suburb
  from town
 where b.id = town.business_id
   and nullif(btrim(b.suburb), '') is null
   and b.postcode = town.postcode
   and b.claim_status = 'unclaimed'
   and b.claimed_by is null;
