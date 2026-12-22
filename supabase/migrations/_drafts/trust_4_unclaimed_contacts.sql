-- ============================================================
-- DRAFT, NOT APPLIED. Needs Josh's OK on this exact SQL.
-- Trust hotfix 4 of 5. Apply after trust_3 and after the matching code is live.
-- ============================================================
-- Moves contacts of unclaimed businesses back to private storage
-- (AGENTS.md rule 2: scraped phone/email live only in
-- listing_sources.raw_payload).
--
-- In order:
--   1. Makes raw_payload hold the same phone and email as the public columns.
--      If it held a different one, that is kept as phone_previous or
--      email_previous.
--   2. Stops, changing nothing, unless every exact phone and email about to be
--      cleared is now in raw_payload.
--   3. Clears contact_phone/contact_email on every business with no owner and
--      on scraped listings nobody owns. Owned businesses and member posts are
--      not touched.
--   4. Replaces get_vendor_trust_summary, which currently errors on every call
--      (it reads public.enquiries, which does not exist). The new one:
--        - reads no enquiry table (rule 3), so the enquiry_* keys are 0;
--        - returns a business's contact and availability only when an owner
--          controls the record (contact also to staff);
--        - says an ABN is checked only when the register confirmed it;
--        - reports a business nobody has claimed as 'unclaimed'.
--
-- Changes no table structure and no grants. updated_at moves on cleared rows.
--
-- Replaces unclaimed_contact_privacy_raw_payload_only.sql on the
-- feat/daryl-queue branch: don't apply both. 20261019100000 (never applied)
-- also redefines this function; strip that part before it is ever applied.
--
-- Rollback: the function is put back by re-running section 6 only of
-- 20261018090000_profile_claiming_verification_and_photo_gallery.sql.
-- The contacts are not put back, on purpose. They stay in raw_payload, where
-- staff pages read them. Copying raw_payload into the public columns would also
-- publish hundreds of contacts that were never public.
-- ============================================================

-- Without trust_3 the next import could wipe the contacts moved here.
do $first$
begin
  if not exists (
    select 1
      from pg_catalog.pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname = 'ingest_scraped_business'
       and p.prosrc like '%v_payload%'
  ) then
    raise exception 'contact privacy: apply trust_3_refresh_rules first';
  end if;
end;
$first$;

-- Same number or address, however it was typed. Session-only helpers.
create or replace function pg_temp.norm_phone(p text) returns text language sql immutable as $$
  select nullif(coalesce(
    nullif(regexp_replace(regexp_replace(p, '[^0-9]', '', 'g'), '^61', '0'), ''),
    lower(btrim(p))
  ), '')
$$;
create or replace function pg_temp.norm_email(p text) returns text language sql immutable as $$
  select nullif(lower(btrim(p)), '')
$$;

-- 1. Make raw_payload complete before anything is cleared. Every source row of
--    the business gets it, because staff pages read whichever row they need.
with contacts as (
  select s.id as source_id,
         nullif(btrim(s.raw_payload->>'phone'), '') as old_phone,
         nullif(btrim(s.raw_payload->>'email'), '') as old_email,
         coalesce(nullif(btrim(l.contact_phone), ''), nullif(btrim(b.contact_phone), '')) as phone,
         coalesce(nullif(btrim(l.contact_email), ''), nullif(btrim(b.contact_email), '')) as email
    from public.listing_sources s
    join public.listings l on l.id = s.listing_id
    left join public.businesses b on b.id = l.business_id and b.claimed_by is null
   where l.data_source = 'scraped'
     and l.user_id is null
)
update public.listing_sources s
   set raw_payload = coalesce(s.raw_payload, '{}'::jsonb)
         || case when c.phone is not null
                  and pg_temp.norm_phone(c.phone) is distinct from pg_temp.norm_phone(c.old_phone)
                 then jsonb_strip_nulls(jsonb_build_object('phone', c.phone, 'phone_previous', c.old_phone))
                 else '{}'::jsonb end
         || case when c.email is not null
                  and pg_temp.norm_email(c.email) is distinct from pg_temp.norm_email(c.old_email)
                 then jsonb_strip_nulls(jsonb_build_object('email', c.email, 'email_previous', c.old_email))
                 else '{}'::jsonb end
  from contacts c
 where s.id = c.source_id
   and (
     (c.phone is not null and pg_temp.norm_phone(c.phone) is distinct from pg_temp.norm_phone(c.old_phone))
     or (c.email is not null and pg_temp.norm_email(c.email) is distinct from pg_temp.norm_email(c.old_email))
   );

-- 2. Stop if any exact value about to be cleared is not in raw_payload.
do $check$
declare
  v_unsafe_businesses int;
  v_unsafe_listings int;
begin
  select count(*) into v_unsafe_businesses
    from public.businesses b
   where b.claimed_by is null
     and (
       (pg_temp.norm_phone(b.contact_phone) is not null and not exists (
          select 1 from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where l.business_id = b.id
             and pg_temp.norm_phone(s.raw_payload->>'phone') = pg_temp.norm_phone(b.contact_phone)))
       or
       (pg_temp.norm_email(b.contact_email) is not null and not exists (
          select 1 from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where l.business_id = b.id
             and pg_temp.norm_email(s.raw_payload->>'email') = pg_temp.norm_email(b.contact_email)))
     );

  select count(*) into v_unsafe_listings
    from public.listings x
   where x.data_source = 'scraped'
     and x.user_id is null
     and (
       (pg_temp.norm_phone(x.contact_phone) is not null and not exists (
          select 1 from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where (l.id = x.id or (x.business_id is not null and l.business_id = x.business_id))
             and pg_temp.norm_phone(s.raw_payload->>'phone') = pg_temp.norm_phone(x.contact_phone)))
       or
       (pg_temp.norm_email(x.contact_email) is not null and not exists (
          select 1 from public.listing_sources s
            join public.listings l on l.id = s.listing_id
           where (l.id = x.id or (x.business_id is not null and l.business_id = x.business_id))
             and pg_temp.norm_email(s.raw_payload->>'email') = pg_temp.norm_email(x.contact_email)))
     );

  if v_unsafe_businesses > 0 or v_unsafe_listings > 0 then
    raise exception
      'contact privacy: % business(es) and % listing(s) hold a contact that is not in listing_sources.raw_payload; nothing cleared',
      v_unsafe_businesses, v_unsafe_listings;
  end if;
end;
$check$;

-- 3. Clear the public columns on records nobody owns, whatever their status.
update public.businesses
   set contact_phone = null,
       contact_email = null
 where claimed_by is null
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
  v_abn_checked boolean := false;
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
    b.abr_status,
    b.outback_verified,
    b.created_at
  into v_business
  from public.businesses b
  where b.id = v_business_id;

  -- An owner controls the business only while there is an owner. A status can
  -- be set by staff on a row nobody claimed, or be left behind when an owner
  -- deletes their account.
  v_business_owner_claimed := (
    v_business.claimed_by is not null
    and coalesce(v_business.claim_status <> 'unclaimed', false)
  );
  v_show_business_contact := (
    v_business_owner_claimed
    or coalesce(public.current_user_is_staff(), false)
  );
  -- Having an ABN on file is not a check. The register returns the entity name
  -- (saved on the profile) or an Active status (saved on the business). Claim
  -- approval used to fill the profile fields itself; trust_2 stops that. The
  -- profile's ABN is the one shown, so a check of a different one on the
  -- business doesn't count.
  v_abn_checked := (
    (v_profile.abn_verified_at is not null and nullif(btrim(v_profile.abn_entity_name), '') is not null)
    or (
      v_business_owner_claimed
      and v_business.abn is not null
      and coalesce(v_business.abr_status = 'Active', false)
      and (
        nullif(btrim(v_profile.abn), '') is null
        or regexp_replace(v_profile.abn, '[^0-9]', '', 'g') = regexp_replace(v_business.abn, '[^0-9]', '', 'g')
      )
    )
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
    'claimed_at', v_business.claimed_at,
    'email_verified', (v_profile.email_verified_at is not null),
    'phone_verified', (v_profile.phone_verified_at is not null),
    'abn_verified', v_abn_checked,
    'abn_verified_at', case when v_abn_checked then v_profile.abn_verified_at end,
    'abn', coalesce(nullif(btrim(v_profile.abn), ''), v_business.abn),
    'abn_entity_name', coalesce(nullif(btrim(v_profile.abn_entity_name), ''), v_business.legal_name),
    'claim_status', case
      when v_business.claim_status = 'trusted' and v_business.claimed_by is not null then 'trusted'
      when v_business_owner_claimed then 'claimed'
      -- A business nobody has claimed stays unclaimed, whatever user id the
      -- caller passed alongside it (rule 1).
      when v_business.id is not null then 'unclaimed'
      -- No business record: a member's own profile, which nobody has to claim.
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
    -- The column defaults to 'available', so it means nothing until an owner or
    -- member has the record.
    'availability_status', case
      when v_business_owner_claimed or v_business.id is null
        then coalesce(v_profile.availability_status, v_business.availability_status)
    end,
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
      where claimed_by is null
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
