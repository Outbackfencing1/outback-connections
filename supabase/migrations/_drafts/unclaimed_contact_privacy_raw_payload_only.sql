-- ============================================================
-- DRAFT, NOT APPLIED. Needs Josh's OK on this exact SQL.
-- Replaces 20261122120500_unclaimed_contact_privacy_containment.sql
-- (moved to _drafts/superseded/; do not apply that one).
-- ============================================================
-- Unclaimed contact privacy, raw_payload only (AGENTS.md rule 2).
--
-- Why: the 17 Oct migration copied scraped phone/email out of
-- listing_sources.raw_payload into businesses/listings contact columns and
-- granted anon SELECT on them. On 11 Dec 2026, 521 unclaimed businesses and
-- 521 ownerless scraped listings carried a contact any anonymous API caller
-- could read.
--
-- What this does, in order:
--   1. Copies any contact that is NOT already in raw_payload into it
--      (2 phones on 11 Dec; every email was already there).
--   2. Refuses to continue unless every contact about to be cleared can be
--      found in raw_payload.
--   3. Clears contact_phone/contact_email on unclaimed businesses and on
--      ownerless scraped listings. Claimed businesses (2) and owner-posted
--      listings (18) are not touched.
--   4. Replaces get_vendor_trust_summary. The live one has failed on every
--      call since mid-October (it reads public.enquiries, which does not
--      exist). The new one:
--        - reads no enquiry table at all. AGENTS.md rule 3 makes
--          business_response_stats() the only public read of enquiries, so
--          the three enquiry_* keys are returned as 0;
--        - returns a business's contact only when an owner controls the
--          record, or the caller is staff;
--        - stops calling a phone or ABN "verified" just because one is on
--          file;
--        - returns the keys newer app code reads (vouch_count, travel_area,
--          equipment_summary and so on) as null/empty, because the columns
--          behind them come from 20261019100000, which was never applied.
--
-- Does NOT create business_private_contacts and does NOT change any grant.
--
-- Side effect: trg_listings_updated_at / trg_businesses_updated_at bump
-- updated_at on the rows cleared.
--
-- Warning for later: 20261019100000 redefines get_vendor_trust_summary with
-- the public.enquiries read and ungated contacts. Applying it after this
-- would undo step 4. Strip its function before it is ever applied.
--
-- Rollback: the data change is reversed by copying raw_payload back:
--   update public.businesses b
--      set contact_phone = x.phone, contact_email = x.email
--     from (select l.business_id,
--                  max(nullif(btrim(s.raw_payload->>'phone'), '')) as phone,
--                  max(nullif(btrim(s.raw_payload->>'email'), '')) as email
--             from public.listing_sources s
--             join public.listings l on l.id = s.listing_id
--            group by l.business_id) x
--    where x.business_id = b.id and b.claim_status = 'unclaimed' and b.claimed_by is null;
--   (same shape for public.listings where data_source = 'scraped' and user_id is null)
-- Doing so re-opens the leak, so only with a reason. The function is
-- reversed by re-running section 9 of
-- 20261018090000_profile_claiming_verification_and_photo_gallery.sql, which
-- restores the version that errors.
-- ============================================================

-- 1. Make raw_payload complete before anything is cleared.
with contacts as (
  select b.id as business_id,
         coalesce(
           nullif(btrim(b.contact_phone), ''),
           (select nullif(btrim(l.contact_phone), '')
              from public.listings l
             where l.business_id = b.id
               and l.data_source = 'scraped' and l.user_id is null
               and nullif(btrim(l.contact_phone), '') is not null
             order by l.created_at, l.id
             limit 1)
         ) as phone,
         coalesce(
           nullif(btrim(b.contact_email), ''),
           (select nullif(btrim(l.contact_email), '')
              from public.listings l
             where l.business_id = b.id
               and l.data_source = 'scraped' and l.user_id is null
               and nullif(btrim(l.contact_email), '') is not null
             order by l.created_at, l.id
             limit 1)
         ) as email
    from public.businesses b
   where b.claim_status = 'unclaimed'
     and b.claimed_by is null
),
target as (
  select c.business_id,
         case when not exists (
                select 1
                  from public.listing_sources s
                  join public.listings l on l.id = s.listing_id
                 where l.business_id = c.business_id
                   and nullif(btrim(s.raw_payload->>'phone'), '') is not null
              ) then c.phone end as phone_to_store,
         case when not exists (
                select 1
                  from public.listing_sources s
                  join public.listings l on l.id = s.listing_id
                 where l.business_id = c.business_id
                   and nullif(btrim(s.raw_payload->>'email'), '') is not null
              ) then c.email end as email_to_store,
         (select s.id
            from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where l.business_id = c.business_id
           order by s.first_seen_at, s.id
           limit 1) as source_id
    from contacts c
   where c.phone is not null or c.email is not null
)
update public.listing_sources s
   set raw_payload = coalesce(s.raw_payload, '{}'::jsonb)
         || case when t.phone_to_store is not null
                 then jsonb_build_object('phone', t.phone_to_store) else '{}'::jsonb end
         || case when t.email_to_store is not null
                 then jsonb_build_object('email', t.email_to_store) else '{}'::jsonb end
  from target t
 where s.id = t.source_id
   and (t.phone_to_store is not null or t.email_to_store is not null);

-- 2. Stop if any contact about to be cleared is not recoverable from raw_payload.
do $check$
declare
  v_unsafe_businesses int;
  v_unsafe_listings int;
begin
  select count(*) into v_unsafe_businesses
    from public.businesses b
   where b.claim_status = 'unclaimed'
     and b.claimed_by is null
     and (
       (nullif(btrim(b.contact_phone), '') is not null and not exists (
          select 1 from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where l.business_id = b.id
             and nullif(btrim(s.raw_payload->>'phone'), '') is not null))
       or
       (nullif(btrim(b.contact_email), '') is not null and not exists (
          select 1 from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where l.business_id = b.id
             and nullif(btrim(s.raw_payload->>'email'), '') is not null))
     );

  select count(*) into v_unsafe_listings
    from public.listings x
   where x.data_source = 'scraped'
     and x.user_id is null
     and (
       (nullif(btrim(x.contact_phone), '') is not null and not exists (
          select 1 from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where (l.id = x.id or (x.business_id is not null and l.business_id = x.business_id))
             and nullif(btrim(s.raw_payload->>'phone'), '') is not null))
       or
       (nullif(btrim(x.contact_email), '') is not null and not exists (
          select 1 from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where (l.id = x.id or (x.business_id is not null and l.business_id = x.business_id))
             and nullif(btrim(s.raw_payload->>'email'), '') is not null))
     );

  if v_unsafe_businesses > 0 or v_unsafe_listings > 0 then
    raise exception
      'contact privacy: % business(es) and % listing(s) hold a contact that is not in listing_sources.raw_payload; nothing cleared',
      v_unsafe_businesses, v_unsafe_listings;
  end if;
end;
$check$;

-- 3. Clear the public columns on records no owner controls.
update public.businesses
   set contact_phone = null,
       contact_email = null
 where claim_status = 'unclaimed'
   and claimed_by is null
   and (contact_phone is not null or contact_email is not null);

update public.listings
   set contact_phone = null,
       contact_email = null
 where data_source = 'scraped'
   and user_id is null
   and (contact_phone is not null or contact_email is not null);

-- 4. Trust summary that runs on the live schema and gates business contacts.
create or replace function public.get_vendor_trust_summary(
  p_user_id     uuid default null,
  p_business_id uuid default null,
  p_listing_id  uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_user_id uuid := p_user_id;
  v_business_id uuid := p_business_id;
  v_profile record;
  v_business record;
  v_active_listings int := 0;
  v_completed_deals int := 0;
  v_review_count int := 0;
  v_vouch_count int := 0;
  v_avg_rating numeric(3,2) := null;
  v_recommend_pct int := null;
  v_top_tags jsonb := '[]'::jsonb;
  v_recent_reviews jsonb := '[]'::jsonb;
  v_business_owner_claimed boolean := false;
  v_show_business_contact boolean := false;
begin
  if p_listing_id is not null and (v_user_id is null and v_business_id is null) then
    select l.user_id, l.business_id
      into v_user_id, v_business_id
      from public.listings l
     where l.id = p_listing_id;
  end if;

  if v_business_id is not null and v_user_id is null then
    select b.claimed_by into v_user_id
      from public.businesses b
     where b.id = v_business_id;
  end if;

  if v_user_id is not null and v_business_id is null then
    select b.id into v_business_id
      from public.businesses b
     where b.claimed_by = v_user_id
       and b.status = 'active'
     order by b.claimed_at desc nulls last
     limit 1;
  end if;

  -- Both selects always run, so both records always have a shape; a null id
  -- matches no row and leaves every field null.
  select
    p.user_id,
    p.display_name,
    p.trading_name,
    p.bio,
    p.suburb,
    p.postcode,
    p.abn,
    p.abn_entity_name,
    p.abn_verified_at,
    p.email_verified_at,
    p.phone_verified_at,
    p.contact_phone,
    p.contact_email,
    p.website_url,
    p.services_offered,
    p.photo_urls,
    p.insurances_held,
    p.role_tags,
    p.years_in_district,
    p.availability_status,
    p.outback_verified,
    p.created_at
  into v_profile
  from public.user_profiles p
  where p.user_id = v_user_id;

  select
    b.id,
    b.legal_name,
    b.trading_name,
    b.abn,
    b.state_code,
    b.postcode,
    b.suburb,
    b.bio,
    b.contact_phone,
    b.contact_email,
    b.website_url,
    b.facebook_url,
    b.source_url,
    b.source_platform,
    b.role_tags,
    b.services_offered,
    b.photo_urls,
    b.insurances_held,
    b.years_in_district,
    b.availability_status,
    b.claim_status,
    b.claimed_by,
    b.claimed_at,
    b.last_verified_at,
    b.outback_verified,
    b.created_at
  into v_business
  from public.businesses b
  where b.id = v_business_id;

  -- An owner controls the business only through an approved claim.
  -- 'abn_verified' and 'trusted' can be set by staff on a row nobody claimed.
  v_business_owner_claimed := (
    v_business.claimed_by is not null
    or coalesce(v_business.claim_status = 'claimed', false)
  );
  v_show_business_contact := (
    v_business_owner_claimed
    or coalesce(public.current_user_is_staff(), false)
  );

  select
    count(*) filter (where l.status = 'active' and l.expires_at > now())::int,
    count(*) filter (where l.closed_reason = 'matched')::int
  into v_active_listings, v_completed_deals
  from public.listings l
  where l.canonical_listing_id is null
    and (
      (v_user_id is not null and l.user_id = v_user_id)
      or (v_business_id is not null and l.business_id = v_business_id)
    );

  with matched_reviews as (
    select
      r.id,
      r.created_at,
      r.reviewer_display_name,
      r.reviewer_postcode,
      r.rating,
      r.would_recommend,
      r.deal_type,
      r.tags,
      r.comment,
      r.vendor_reply,
      r.vendor_replied_at,
      (
        coalesce(r.deal_type, 'general') <> 'general'
        and r.comment is not null
        and length(btrim(r.comment)) >= 10
      ) as is_completed_work_review
    from public.vendor_reviews r
    where r.status = 'published'
      and (
        (v_user_id is not null and r.target_user_id = v_user_id)
        or (v_business_id is not null and r.target_business_id = v_business_id)
        or (p_listing_id is not null and r.listing_id = p_listing_id)
      )
    order by r.created_at desc
  ),
  tag_counts as (
    select t as tag, count(*)::int as cnt
    from matched_reviews mr,
         unnest(mr.tags) as t
    group by t
    order by cnt desc, t asc
    limit 8
  )
  select
    count(*) filter (where mr.is_completed_work_review)::int,
    count(*) filter (where not mr.is_completed_work_review)::int,
    round((avg(mr.rating) filter (where mr.is_completed_work_review))::numeric, 1),
    case
      when count(*) filter (where mr.is_completed_work_review) > 0
        then round(
          100.0 * count(*) filter (where mr.is_completed_work_review and mr.would_recommend)
          / (count(*) filter (where mr.is_completed_work_review))
        )::int
      else null
    end,
    coalesce((select jsonb_agg(jsonb_build_object('tag', tc.tag, 'count', tc.cnt)) from tag_counts tc), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', sub.id,
          'created_at', sub.created_at,
          'reviewer_display_name', sub.reviewer_display_name,
          'reviewer_postcode', sub.reviewer_postcode,
          'rating', sub.rating,
          'would_recommend', sub.would_recommend,
          'deal_type', sub.deal_type,
          'tags', sub.tags,
          'comment', sub.comment,
          'vendor_reply', sub.vendor_reply,
          'vendor_replied_at', sub.vendor_replied_at
        )
      )
      from (select * from matched_reviews limit 30) sub
    ), '[]'::jsonb)
  into v_review_count, v_vouch_count, v_avg_rating, v_recommend_pct, v_top_tags, v_recent_reviews
  from matched_reviews mr;

  return jsonb_build_object(
    'user_id', v_user_id,
    'business_id', v_business_id,
    'display_name', coalesce(nullif(btrim(v_profile.display_name), ''), v_business.trading_name, v_business.legal_name),
    'trading_name', coalesce(nullif(btrim(v_profile.trading_name), ''), v_business.trading_name, v_business.legal_name),
    'bio', coalesce(nullif(btrim(v_profile.bio), ''), v_business.bio),
    'postcode', coalesce(nullif(btrim(v_profile.postcode), ''), v_business.postcode),
    'suburb', coalesce(nullif(btrim(v_profile.suburb), ''), v_business.suburb),
    'state', coalesce(
      v_business.state_code,
      (select r.state from public.regions r where r.postcode = coalesce(v_profile.postcode, v_business.postcode) limit 1)
    ),
    -- A member's own profile contact is theirs to publish. A business contact
    -- is returned only when an owner controls the record, or to staff.
    'contact_phone', coalesce(
      nullif(btrim(v_profile.contact_phone), ''),
      case when v_show_business_contact then v_business.contact_phone end
    ),
    'contact_email', coalesce(
      nullif(btrim(v_profile.contact_email), ''),
      case when v_show_business_contact then v_business.contact_email end
    ),
    'website_url', coalesce(nullif(btrim(v_profile.website_url), ''), v_business.website_url),
    'facebook_url', v_business.facebook_url,
    'source_url', v_business.source_url,
    'source_platform', v_business.source_platform,
    'member_since', coalesce(v_profile.created_at, v_business.claimed_at, v_business.created_at),
    'claimed_at', coalesce(v_business.claimed_at, v_profile.created_at),
    'email_verified', (v_profile.email_verified_at is not null),
    'phone_verified', (v_profile.phone_verified_at is not null),
    'abn_verified', (
      v_profile.abn_verified_at is not null
      or coalesce(v_business.claim_status in ('abn_verified', 'trusted'), false)
    ),
    'abn_verified_at', coalesce(v_profile.abn_verified_at, v_business.last_verified_at),
    'abn', coalesce(nullif(btrim(v_profile.abn), ''), v_business.abn),
    'abn_entity_name', coalesce(nullif(btrim(v_profile.abn_entity_name), ''), v_business.legal_name),
    'claim_status', case
      when v_business.claim_status = 'trusted' and v_business.claimed_by is not null then 'trusted'
      when v_business_owner_claimed then 'claimed'
      -- A business nobody has claimed stays unclaimed, whatever user id the
      -- caller passed alongside it (rule 1).
      when v_business.id is not null then v_business.claim_status
      when v_user_id is not null then 'claimed'
      else 'unclaimed'
    end,
    'insurances_held', coalesce(
      case when cardinality(coalesce(v_profile.insurances_held, '{}'::text[])) > 0 then to_jsonb(v_profile.insurances_held) else null end,
      to_jsonb(coalesce(v_business.insurances_held, '{}'::text[]))
    ),
    'insurance_verified_at', null,
    'insurance_expiry_date', null,
    'role_tags', coalesce(
      case when cardinality(coalesce(v_profile.role_tags, '{}'::text[])) > 0 then to_jsonb(v_profile.role_tags) else null end,
      to_jsonb(coalesce(v_business.role_tags, '{}'::text[]))
    ),
    'services_offered', coalesce(
      case when cardinality(coalesce(v_profile.services_offered, '{}'::text[])) > 0 then to_jsonb(v_profile.services_offered) else null end,
      to_jsonb(coalesce(v_business.services_offered, '{}'::text[]))
    ),
    'photo_urls', coalesce(
      case when cardinality(coalesce(v_profile.photo_urls, '{}'::text[])) > 0 then to_jsonb(v_profile.photo_urls) else null end,
      to_jsonb(coalesce(v_business.photo_urls, '{}'::text[]))
    ),
    'years_in_district', coalesce(v_profile.years_in_district, v_business.years_in_district),
    'availability_status', coalesce(v_profile.availability_status, v_business.availability_status, 'available'),
    'availability_note', null,
    'availability_updated_at', null,
    'travel_area', null,
    'equipment_summary', '[]'::jsonb,
    'preferred_job_size', null,
    'outback_verified', (
      coalesce(v_profile.outback_verified, false)
      or coalesce(v_business.outback_verified, false)
      or (coalesce(v_business.claim_status = 'trusted', false) and v_business.claimed_by is not null)
    ),
    'active_listings_count', v_active_listings,
    'completed_deals_count', v_completed_deals,
    -- Rule 3: no public read of enquiries here. See business_response_stats().
    'enquiry_forwarded', 0,
    'enquiry_answered', 0,
    'enquiry_responded', 0,
    'review_count', v_review_count,
    'vouch_count', v_vouch_count,
    'avg_rating', v_avg_rating,
    'recommend_pct', v_recommend_pct,
    'top_tags', v_top_tags,
    'recent_reviews', v_recent_reviews
  );
end;
$fn$;

revoke all on function public.get_vendor_trust_summary(uuid, uuid, uuid) from public;
grant execute on function public.get_vendor_trust_summary(uuid, uuid, uuid) to anon, authenticated, service_role;

-- 5. Prove the outcome; fail the migration otherwise.
do $verify$
declare
  v_left int;
begin
  select
    (select count(*) from public.businesses
      where claim_status = 'unclaimed' and claimed_by is null
        and (contact_phone is not null or contact_email is not null))
    +
    (select count(*) from public.listings
      where data_source = 'scraped' and user_id is null
        and (contact_phone is not null or contact_email is not null))
  into v_left;
  if v_left > 0 then
    raise exception 'contact privacy: % unclaimed/scraped contact(s) still in public columns', v_left;
  end if;
end;
$verify$;
