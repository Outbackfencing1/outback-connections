-- ============================================================
-- DRAFT, NOT APPLIED. Needs Josh's OK on this exact SQL.
-- Trust hotfix 5 of 5. Apply after the matching code is live.
-- ============================================================
-- The live list_trusted_profiles() (read 22 Dec 2026) with these changes only:
--   - phone, email and availability come back only when an owner controls the
--     business, or for a member's own profile;
--   - an ABN counts as checked only when the register confirmed it, not
--     because one is on file, and the ABN filter follows that. abn_checked is
--     new: the page says "ABN checked" only when it is sent;
--   - order is claimed first, then reviews, ABN checked, has a website, name.
--     The staff-only outback_verified mark no longer lifts a profile, and
--     having a private phone on file no longer affects the order.
--
-- Changes no rows, no table structure and no grants.
--
-- Rollback: re-run section 7 only of
-- 20261018090000_profile_claiming_verification_and_photo_gallery.sql.
-- ============================================================

CREATE OR REPLACE FUNCTION public.list_trusted_profiles(p_role text DEFAULT NULL::text, p_postcode text DEFAULT NULL::text, p_abn_only boolean DEFAULT false, p_limit integer DEFAULT 60)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with primary_listings as (
    select distinct on (l.business_id)
      l.business_id,
      l.slug as listing_slug,
      l.kind as listing_kind,
      c.label as category_label,
      count(*) filter (where l.status = 'active' and l.expires_at > now()) over (partition by l.business_id)::int as active_cnt,
      count(*) filter (where l.closed_reason = 'matched') over (partition by l.business_id)::int as matched_cnt
    from public.listings l
    left join public.categories c on c.id = l.category_id
    where l.business_id is not null
      and l.canonical_listing_id is null
      and l.status = 'active'
    order by l.business_id, (l.expires_at > now()) desc, l.updated_at desc
  ),
  all_candidates as (
    -- A. All active businesses (claimed + verified directory businesses)
    select
      coalesce(b.claimed_by::text, b.id::text) as profile_id,
      b.claimed_by as user_id,
      b.id as business_id,
      coalesce(nullif(btrim(p.trading_name), ''), nullif(btrim(b.trading_name), ''), nullif(btrim(b.legal_name), ''), 'Rural Business') as name,
      p.display_name,
      coalesce(nullif(btrim(p.trading_name), ''), b.trading_name) as trading_name,
      coalesce(nullif(btrim(p.bio), ''), nullif(btrim(b.bio), '')) as bio,
      coalesce(nullif(btrim(p.postcode), ''), nullif(btrim(b.postcode), '')) as postcode,
      coalesce(nullif(btrim(p.suburb), ''), b.suburb) as suburb,
      coalesce(b.state_code, 'NSW') as state,
      case when (b.claimed_by is not null and b.claim_status <> 'unclaimed')
        then coalesce(nullif(btrim(p.contact_phone), ''), b.contact_phone) end as contact_phone,
      case when (b.claimed_by is not null and b.claim_status <> 'unclaimed')
        then coalesce(nullif(btrim(p.contact_email), ''), b.contact_email) end as contact_email,
      coalesce(nullif(btrim(p.website_url), ''), b.website_url) as website_url,
      b.facebook_url,
      pl.listing_slug,
      pl.listing_kind,
      pl.category_label,
      coalesce(p.created_at, b.claimed_at, b.created_at) as member_since,
      (p.email_verified_at is not null) as email_verified,
      (
        (p.abn_verified_at is not null and nullif(btrim(p.abn_entity_name), '') is not null)
        or (
          b.claimed_by is not null
          and b.claim_status <> 'unclaimed'
          and b.abn is not null
          and coalesce(b.abr_status = 'Active', false)
          and (
            nullif(btrim(p.abn), '') is null
            or regexp_replace(p.abn, '[^0-9]', '', 'g') = regexp_replace(b.abn, '[^0-9]', '', 'g')
          )
        )
      ) as abn_verified,
      coalesce(nullif(btrim(p.abn), ''), b.abn) as abn,
      (b.claimed_by is not null and b.claim_status <> 'unclaimed') as is_claimed_business,
      case
        when cardinality(coalesce(p.insurances_held, '{}'::text[])) > 0 then p.insurances_held
        else coalesce(b.insurances_held, '{}'::text[])
      end as insurances_held,
      case
        when cardinality(coalesce(p.role_tags, '{}'::text[])) > 0 then p.role_tags
        else coalesce(b.role_tags, '{}'::text[])
      end as role_tags,
      case
        when cardinality(coalesce(p.services_offered, '{}'::text[])) > 0 then p.services_offered
        else coalesce(b.services_offered, '{}'::text[])
      end as services_offered,
      case
        when cardinality(coalesce(p.photo_urls, '{}'::text[])) > 0 then p.photo_urls
        else coalesce(b.photo_urls, '{}'::text[])
      end as photo_urls,
      coalesce(p.years_in_district, b.years_in_district) as years_in_district,
      case when (b.claimed_by is not null and b.claim_status <> 'unclaimed')
        then coalesce(p.availability_status, b.availability_status) end as availability_status,
      (
        coalesce(p.outback_verified, false)
        or coalesce(b.outback_verified, false)
        or b.claim_status = 'trusted'
      ) as outback_verified,
      coalesce(pl.active_cnt, 1) as active_listings_count,
      coalesce(pl.matched_cnt, 0) as completed_deals_count
    from public.businesses b
    left join public.user_profiles p on p.user_id = b.claimed_by
    left join primary_listings pl on pl.business_id = b.id
    where b.status = 'active'

    union all

    -- B. Standalone member profiles without a linked business row
    select
      p.user_id::text as profile_id,
      p.user_id,
      null::uuid as business_id,
      coalesce(nullif(btrim(p.trading_name), ''), nullif(btrim(p.display_name), ''), nullif(btrim(p.abn_entity_name), '')) as name,
      p.display_name,
      p.trading_name,
      p.bio,
      p.postcode,
      coalesce(nullif(btrim(p.suburb), ''), (select r.region_name from public.regions r where r.postcode = p.postcode limit 1)) as suburb,
      coalesce((select r.state from public.regions r where r.postcode = p.postcode limit 1), 'NSW') as state,
      p.contact_phone,
      p.contact_email,
      p.website_url,
      null::text as facebook_url,
      null::text as listing_slug,
      null::text as listing_kind,
      null::text as category_label,
      p.created_at as member_since,
      (p.email_verified_at is not null) as email_verified,
      (p.abn_verified_at is not null and nullif(btrim(p.abn_entity_name), '') is not null) as abn_verified,
      p.abn,
      false as is_claimed_business,
      coalesce(p.insurances_held, '{}'::text[]) as insurances_held,
      coalesce(p.role_tags, '{}'::text[]) as role_tags,
      coalesce(p.services_offered, '{}'::text[]) as services_offered,
      coalesce(p.photo_urls, '{}'::text[]) as photo_urls,
      p.years_in_district,
      coalesce(p.availability_status, 'available') as availability_status,
      coalesce(p.outback_verified, false) as outback_verified,
      (select count(*)::int from public.listings l where l.user_id = p.user_id and l.status = 'active' and l.expires_at > now()) as active_listings_count,
      (select count(*)::int from public.listings l where l.user_id = p.user_id and l.closed_reason = 'matched') as completed_deals_count
    from public.user_profiles p
    where not exists (
      select 1 from public.businesses b where b.claimed_by = p.user_id and b.status = 'active'
    )
    and (
      p.display_name is not null
      or p.trading_name is not null
      or p.abn is not null
      or cardinality(coalesce(p.role_tags, '{}'::text[])) > 0
    )
  ),
  enriched as (
    select
      ac.*,
      coalesce(rev.review_count, 0) as review_count,
      rev.avg_rating,
      rev.recommend_pct,
      coalesce(rev.top_tags, '[]'::jsonb) as top_tags
    from all_candidates ac
    left join lateral (
      with r as (
        select vr.rating, vr.would_recommend, vr.tags
        from public.vendor_reviews vr
        where vr.status = 'published'
          and (
            (ac.user_id is not null and vr.target_user_id = ac.user_id)
            or (ac.business_id is not null and vr.target_business_id = ac.business_id)
          )
      ),
      tc as (
        select t as tag, count(*)::int as cnt
        from r, unnest(r.tags) as t
        group by t
        order by cnt desc, t asc
        limit 4
      )
      select
        count(*)::int as review_count,
        round(avg(r.rating)::numeric, 1) as avg_rating,
        case
          when count(*) > 0
            then round(100.0 * count(*) filter (where r.would_recommend) / count(*))::int
          else null
        end as recommend_pct,
        (select jsonb_agg(jsonb_build_object('tag', tc.tag, 'count', tc.cnt)) from tc) as top_tags
      from r
    ) rev on true
    where ac.name is not null
      and (p_role is null or p_role = '' or p_role = any(ac.role_tags))
      and (
        p_postcode is null
        or p_postcode = ''
        or ac.postcode like (p_postcode || '%')
        or lower(coalesce(ac.suburb, '')) like ('%' || lower(p_postcode) || '%')
        or lower(ac.name) like ('%' || lower(p_postcode) || '%')
      )
      and (not coalesce(p_abn_only, false) or ac.abn_verified = true)
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'profile_id', e.profile_id,
        'user_id', e.user_id,
        'business_id', e.business_id,
        'name', e.name,
        'display_name', e.display_name,
        'trading_name', e.trading_name,
        'bio', e.bio,
        'postcode', e.postcode,
        'suburb', e.suburb,
        'state', e.state,
        'contact_phone', e.contact_phone,
        'contact_email', e.contact_email,
        'website_url', e.website_url,
        'facebook_url', e.facebook_url,
        'listing_slug', e.listing_slug,
        'listing_kind', e.listing_kind,
        'category_label', e.category_label,
        'member_since', e.member_since,
        'email_verified', e.email_verified,
        'abn_verified', e.abn_verified,
        'abn_checked', e.abn_verified,
        'abn', e.abn,
        'is_claimed_business', e.is_claimed_business,
        'insurances_held', to_jsonb(e.insurances_held),
        'role_tags', to_jsonb(e.role_tags),
        'services_offered', to_jsonb(e.services_offered),
        'photo_urls', to_jsonb(e.photo_urls),
        'years_in_district', e.years_in_district,
        'availability_status', e.availability_status,
        'outback_verified', e.outback_verified,
        'active_listings_count', e.active_listings_count,
        'completed_deals_count', e.completed_deals_count,
        'review_count', e.review_count,
        'avg_rating', e.avg_rating,
        'recommend_pct', e.recommend_pct,
        'top_tags', e.top_tags
      )
      order by
        e.is_claimed_business desc,
        e.review_count desc,
        e.abn_verified desc,
        (e.website_url is not null) desc,
        e.name asc,
        e.profile_id asc
    ),
    '[]'::jsonb
  )
  from (
    select * from enriched
    order by
      is_claimed_business desc,
      review_count desc,
      abn_verified desc,
      (website_url is not null) desc,
      name asc,
      profile_id asc
    limit greatest(1, least(coalesce(p_limit, 60), 250))
  ) e;
$function$;
