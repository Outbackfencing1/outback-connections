-- ============================================================
-- Trust hotfix 2 of 5. Approved and applied 22 Dec 2026.
-- Apply before the matching code (it works with the old code too).
-- ============================================================
-- Approving a claim used to mark the owner's ABN as checked today, under the
-- business's own listed name, even when nobody had looked it up.
--
-- 1. The live _sync_claimed_business_to_user_profile() (read 22 Dec 2026) with
--    one change: the ABN, its registered name and the checked date are written
--    as a set only when the caller passes a registered name, which comes from
--    the Australian Business Register. Otherwise an ABN is copied without a
--    checked date.
-- 2. Removes the checked date from profiles that got it that way: the date is
--    the moment of the claim, the name is the listed name, the register never
--    returned Active, and the claim doesn't hold a name from the register. On
--    22 Dec 2026 that is one profile. Saving Settings looks the ABN up again.
--
-- Changes no table structure and no grants.
--
-- Rollback: re-run section 3 only of
-- 20261018090000_profile_claiming_verification_and_photo_gallery.sql.
-- ============================================================

create or replace function public._sync_claimed_business_to_user_profile(
  p_business_id uuid,
  p_user_id     uuid,
  p_abn         text default null,
  p_abn_entity  text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_biz record;
  v_abn_confirmed boolean := (
    nullif(btrim(p_abn), '') is not null and nullif(btrim(p_abn_entity), '') is not null
  );
begin
  select
    b.trading_name,
    b.legal_name,
    b.suburb,
    b.postcode,
    b.bio,
    b.abn,
    b.contact_phone,
    b.contact_email,
    b.website_url,
    b.role_tags,
    b.services_offered,
    b.insurances_held,
    b.years_in_district,
    b.availability_status,
    b.photo_urls
  into v_biz
  from public.businesses b
  where b.id = p_business_id;

  if not found then
    return;
  end if;

  insert into public.user_profiles (
    user_id,
    trading_name,
    suburb,
    postcode,
    bio,
    abn,
    abn_entity_name,
    abn_verified_at,
    contact_phone,
    contact_email,
    website_url,
    role_tags,
    services_offered,
    insurances_held,
    years_in_district,
    availability_status,
    photo_urls
  ) values (
    p_user_id,
    coalesce(v_biz.trading_name, v_biz.legal_name),
    v_biz.suburb,
    v_biz.postcode,
    v_biz.bio,
    coalesce(p_abn, v_biz.abn),
    case when v_abn_confirmed then p_abn_entity end,
    case when v_abn_confirmed then now() end,
    v_biz.contact_phone,
    v_biz.contact_email,
    v_biz.website_url,
    coalesce(v_biz.role_tags, '{}'::text[]),
    coalesce(v_biz.services_offered, '{}'::text[]),
    coalesce(v_biz.insurances_held, '{}'::text[]),
    v_biz.years_in_district,
    coalesce(v_biz.availability_status, 'available'),
    coalesce(v_biz.photo_urls, '{}'::text[])
  )
  on conflict (user_id) do update set
    trading_name = coalesce(nullif(btrim(public.user_profiles.trading_name), ''), excluded.trading_name),
    suburb = coalesce(nullif(btrim(public.user_profiles.suburb), ''), excluded.suburb),
    postcode = coalesce(nullif(btrim(public.user_profiles.postcode), ''), excluded.postcode),
    bio = coalesce(nullif(btrim(public.user_profiles.bio), ''), excluded.bio),
    abn = case when v_abn_confirmed then excluded.abn
      else coalesce(nullif(btrim(public.user_profiles.abn), ''), excluded.abn) end,
    abn_entity_name = case when v_abn_confirmed then excluded.abn_entity_name
      else public.user_profiles.abn_entity_name end,
    abn_verified_at = case when v_abn_confirmed then excluded.abn_verified_at
      else public.user_profiles.abn_verified_at end,
    contact_phone = coalesce(nullif(btrim(public.user_profiles.contact_phone), ''), excluded.contact_phone),
    contact_email = coalesce(nullif(btrim(public.user_profiles.contact_email), ''), excluded.contact_email),
    website_url = coalesce(nullif(btrim(public.user_profiles.website_url), ''), excluded.website_url),
    role_tags = case
      when cardinality(coalesce(public.user_profiles.role_tags, '{}'::text[])) > 0 then public.user_profiles.role_tags
      else excluded.role_tags
    end,
    services_offered = case
      when cardinality(coalesce(public.user_profiles.services_offered, '{}'::text[])) > 0 then public.user_profiles.services_offered
      else excluded.services_offered
    end,
    insurances_held = case
      when cardinality(coalesce(public.user_profiles.insurances_held, '{}'::text[])) > 0 then public.user_profiles.insurances_held
      else excluded.insurances_held
    end,
    years_in_district = coalesce(public.user_profiles.years_in_district, excluded.years_in_district),
    availability_status = coalesce(public.user_profiles.availability_status, excluded.availability_status),
    photo_urls = case
      when cardinality(coalesce(public.user_profiles.photo_urls, '{}'::text[])) > 0 then public.user_profiles.photo_urls
      else excluded.photo_urls
    end;
end;
$fn$;

revoke all on function public._sync_claimed_business_to_user_profile(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public._sync_claimed_business_to_user_profile(uuid, uuid, text, text) to service_role;

update public.user_profiles p
   set abn_verified_at = null,
       abn_entity_name = null
  from public.businesses b
 where b.claimed_by = p.user_id
   and p.abn_verified_at = b.claimed_at
   and p.abn_entity_name = b.legal_name
   and b.abr_status is distinct from 'Active'
   -- An automatic approval saves the name the register returned. Keep those.
   and not exists (
     select 1
       from public.claims c
      where c.business_id = b.id
        and c.claimant_user_id = p.user_id
        and c.status = 'approved'
        and c.reviewed_by is null
        and nullif(btrim(c.evidence->>'abr_entity_name'), '') is not null
   );
