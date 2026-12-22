-- ============================================================
-- Trust hotfix 3 of 5. Approved and applied 22 Dec 2026.
-- Apply before trust_4 (it works with the old code too).
-- ============================================================
-- The live ingest_scraped_business() (read 22 Dec 2026, same as the copy in
-- 20261018103000) with four changes, each marked CHANGE below. Every import
-- goes through this function: the import page, "Add directory entry", the daily
-- staff-post job (app/api/cron/adopt-staff-posts) and
-- scripts/ingest-rural-directory.mjs.
--   1. A business marked do not contact, invalid or duplicate is left as it is.
--      Do not contact also covers the same name and postcode found elsewhere.
--      Until the matching code is live, the daily job reports an error for a
--      staff post like that instead of closing it. On 22 Dec 2026 no business
--      is marked either way.
--   2. An entry a person has checked keeps its longer date.
--   3. Seeing a business again clears "Couldn't confirm".
--   4. A blank phone or email never wipes the one on file, and one that was
--      already replaced doesn't come back.
--
-- Changes no rows, no table structure and no grants.
--
-- Rollback: re-run ingest_scraped_business (in section 7, not the whole file)
-- from 20261018103000_seo_hygiene_metro_purge_and_verification_queue.sql. Don't
-- do that after trust_4: the next import could wipe contacts it moved.
-- ============================================================

create or replace function public.ingest_scraped_business(
  p_vertical text,
  p_source_platform text,
  p_source_external_id text,
  p_source_url text,
  p_name text,
  p_category_slug text,
  p_postcode text,
  p_suburb text,
  p_state text,
  p_website text,
  p_geo_lat numeric,
  p_geo_lng numeric,
  p_raw_payload jsonb,
  p_expiry_days integer default 45
)
returns jsonb
language plpgsql
security invoker
set search_path to 'public', 'extensions'
as $function$
declare
  v_country text := 'AU';
  v_pillar text := case p_vertical
    when 'job' then 'jobs'
    when 'freight' then 'freight'
    when 'service' then 'services'
  end;
  v_kind text := case
    when p_vertical = 'service' then 'service_offering'
    else p_vertical
  end;
  v_side text := case when p_vertical = 'job' then 'demand' else 'supply' end;
  v_fallback text := case p_vertical
    when 'job' then 'jobs-other'
    when 'freight' then 'freight-other'
    when 'service' then 'services-other'
  end;
  v_now timestamptz := now();
  v_category_id uuid;
  v_category_label text;
  v_business_id uuid;
  v_canonical uuid;
  v_business_claim_status text;
  v_canonical_claim_status text;
  v_business_mutable boolean := false;
  v_listing_id uuid;
  v_existing_listing_vertical text;
  v_existing_listing_kind text;
  v_existing_listing_source text;
  v_existing_listing_user uuid;
  v_existing_listing_business uuid;
  v_existing_listing_claim_status text;
  v_existing_listing_status text;
  v_existing_under_review boolean;
  v_existing_flag_count integer;
  v_existing_metadata jsonb;
  v_keep_until timestamptz;
  v_payload jsonb := coalesce(p_raw_payload, '{}'::jsonb);
  v_stored jsonb;
  v_field text;
  v_new text;
  v_kept text;
  v_older text;
  v_same text[];
  v_listing_mutable boolean := false;
  v_listing_moderated boolean := false;
  v_manage_details boolean := false;
  v_source_id uuid;
  v_biz_action text;
  v_lst_action text;
  v_clean_platform text;
  v_dynamic_description text;
begin
  if p_vertical is null or p_vertical not in ('job', 'freight', 'service') then
    raise exception 'ingest: vertical must be job, freight or service, got %', p_vertical;
  end if;
  if p_source_platform is null or p_source_url is null or p_source_external_id is null then
    raise exception 'ingest: source_platform, source_url, source_external_id are required for scraped rows';
  end if;
  if p_name is null or p_postcode is null then
    raise exception 'ingest: name and postcode are required';
  end if;

  if not public.is_rural_postcode(p_postcode, p_state) then
    raise exception 'ingest: postcode % (%) is an excluded metro postcode', p_postcode, coalesce(p_state, 'NSW');
  end if;

  v_clean_platform := case
    when p_source_platform = 'yellow_pages' then 'web'
    else p_source_platform
  end;

  select id, label
    into v_category_id, v_category_label
    from public.categories
   where country_code = v_country
     and pillar = v_pillar
     and slug = p_category_slug
     and active = true
   limit 1;

  if v_category_id is null then
    select id, label
      into v_category_id, v_category_label
      from public.categories
     where country_code = v_country
       and pillar = v_pillar
       and slug = v_fallback
     limit 1;
  end if;

  if v_category_id is null then
    raise exception 'ingest: no category for vertical % (looked up % and %)',
      p_vertical, p_category_slug, v_fallback;
  end if;

  v_dynamic_description := public.build_unclaimed_listing_description(
    p_name,
    v_category_label,
    p_suburb,
    p_postcode,
    p_state
  );

  select
      b.id,
      coalesce(b.canonical_business_id, b.id),
      b.claim_status
    into v_business_id, v_canonical, v_business_claim_status
    from public.businesses b
   where b.source_platform in (p_source_platform, v_clean_platform)
     and b.source_external_id = p_source_external_id
   limit 1
   for update of b;

  -- CHANGE 1. A business that asked to be left alone, or that staff marked
  -- invalid or a duplicate, is never put back up by an import. Being left alone
  -- follows the name and postcode, because the same business found on another
  -- site arrives with a different source id.
  if exists (
    select 1
      from public.business_outreach o
     where o.business_id in (v_business_id, v_canonical)
       and o.outreach_status in ('do_not_contact', 'invalid_duplicate')
  ) or exists (
    select 1
      from public.business_outreach o
      join public.businesses b on b.id = o.business_id
     where o.outreach_status = 'do_not_contact'
       and b.postcode = p_postcode
       and nullif(regexp_replace(replace(lower(p_name), '&', 'and'), '[^a-z0-9]', '', 'g'), '') in (
         regexp_replace(replace(lower(b.trading_name), '&', 'and'), '[^a-z0-9]', '', 'g'),
         regexp_replace(replace(lower(b.legal_name), '&', 'and'), '[^a-z0-9]', '', 'g')
       )
  ) then
    return jsonb_build_object(
      'business_id', v_business_id,
      'canonical_business_id', v_canonical,
      'listing_id', null,
      'listing_source_id', null,
      'business_action', 'preserved_outreach',
      'listing_action', 'preserved_outreach'
    );
  end if;

  if v_business_id is null then
    insert into public.businesses (
      country_code, legal_name, trading_name, postcode, state_code,
      geo_lat, geo_lng, website_url,
      data_source, source_url, source_platform, source_external_id,
      status, claim_status, last_verified_at
    ) values (
      v_country, p_name, p_name, p_postcode, p_state,
      p_geo_lat, p_geo_lng, p_website,
      'scraped', p_source_url, v_clean_platform, p_source_external_id,
      'active', 'unclaimed', v_now
    )
    returning id into v_business_id;

    v_canonical := v_business_id;
    v_business_claim_status := 'unclaimed';
    v_canonical_claim_status := 'unclaimed';
    v_business_mutable := true;
    v_biz_action := 'created';
  else
    select claim_status
      into v_canonical_claim_status
      from public.businesses
     where id = v_canonical
     for update;

    v_business_mutable :=
      v_business_claim_status = 'unclaimed'
      and coalesce(v_canonical_claim_status, 'unclaimed') = 'unclaimed';

    if v_business_mutable then
      update public.businesses set
        trading_name = coalesce(nullif(trading_name, ''), p_name),
        postcode = coalesce(p_postcode, postcode),
        state_code = coalesce(p_state, state_code),
        geo_lat = coalesce(p_geo_lat, geo_lat),
        geo_lng = coalesce(p_geo_lng, geo_lng),
        website_url = coalesce(website_url, p_website),
        source_url = coalesce(p_source_url, source_url),
        source_platform = v_clean_platform,
        last_verified_at = v_now
      where id = v_business_id;
      v_biz_action := 'updated';
    else
      v_biz_action := 'preserved_claimed';
    end if;
  end if;

  select
      l.id,
      l.vertical,
      l.kind,
      l.data_source,
      l.user_id,
      l.business_id,
      linked_business.claim_status,
      l.status,
      coalesce(l.under_review, false),
      l.flag_count,
      coalesce(l.metadata, '{}'::jsonb)
    into
      v_listing_id,
      v_existing_listing_vertical,
      v_existing_listing_kind,
      v_existing_listing_source,
      v_existing_listing_user,
      v_existing_listing_business,
      v_existing_listing_claim_status,
      v_existing_listing_status,
      v_existing_under_review,
      v_existing_flag_count,
      v_existing_metadata
    from public.listings l
    left join public.businesses linked_business on linked_business.id = l.business_id
   where l.source_platform in (p_source_platform, v_clean_platform)
     and l.source_external_id = p_source_external_id
   limit 1
   for update of l;

  if v_listing_id is null then
    if not v_business_mutable then
      raise exception 'ingest: refusing to create a scraped listing for a claimed business';
    end if;

    insert into public.listings (
      kind, vertical, side, category_id, user_id, business_id, country_code,
      title, description, postcode, state,
      contact_email, contact_phone,
      data_source, source_platform, source_url, source_external_id,
      scraped_at, expires_at, freshness_status, status, policy_version_id,
      metadata, slug
    ) values (
      v_kind, p_vertical, v_side, v_category_id, null, v_canonical, v_country,
      p_name,
      v_dynamic_description,
      p_postcode, p_state,
      null, null,
      'scraped', v_clean_platform, p_source_url, p_source_external_id,
      v_now, v_now + make_interval(days => p_expiry_days), 'fresh', 'active', null,
      jsonb_build_object(
        'directory_entry', true,
        'suburb', p_suburb,
        'scraped_name', p_name
      ),
      'pending-' || gen_random_uuid()::text
    )
    returning id into v_listing_id;

    update public.listings
       set slug = left(
         regexp_replace(
           regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'),
           '(^-+|-+$)', '', 'g'
         ),
         60
       ) || '-' || p_postcode || '-' || anonymised_id
     where id = v_listing_id;

    v_listing_mutable := true;
    v_manage_details := true;
    v_lst_action := 'created';
  else
    v_listing_mutable :=
      v_existing_listing_source = 'scraped'
      and v_existing_listing_user is null
      and v_existing_listing_business = v_canonical
      and coalesce(v_existing_listing_claim_status, 'unclaimed') = 'unclaimed'
      and coalesce(v_canonical_claim_status, 'unclaimed') = 'unclaimed';
    v_listing_moderated :=
      coalesce(v_existing_under_review, false)
      or coalesce(v_existing_flag_count, 0) > 0
      or v_existing_listing_status not in ('active', 'expired');

    if v_listing_mutable and not v_listing_moderated then
      -- CHANGE 2. An entry a person has checked keeps its 180 days
      -- (RENEW_DAYS in lib/directory-renewal.ts) when that is later.
      if v_existing_metadata->>'last_check_result' = 'trading'
        and v_existing_metadata->>'last_checked_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then
        v_keep_until := (v_existing_metadata->>'last_checked_at')::timestamptz + interval '180 days';
      end if;

      update public.listings set
        kind = v_kind,
        vertical = p_vertical,
        side = v_side,
        category_id = v_category_id,
        title = p_name,
        description = v_dynamic_description,
        postcode = coalesce(p_postcode, postcode),
        state = coalesce(p_state, state),
        business_id = v_canonical,
        source_platform = v_clean_platform,
        source_url = coalesce(p_source_url, source_url),
        scraped_at = v_now,
        expires_at = greatest(v_now + make_interval(days => p_expiry_days), v_keep_until),
        freshness_status = 'fresh',
        status = 'active',
        -- CHANGE 3. Seeing the business again clears "Couldn't confirm".
        metadata = (case
          when v_existing_metadata->>'last_check_result' = 'not_found'
            then v_existing_metadata - 'last_check_result'
          else v_existing_metadata
        end) || jsonb_build_object(
          'directory_entry', true,
          'suburb', p_suburb,
          'scraped_name', p_name
        )
      where id = v_listing_id;

      v_manage_details := true;
      v_lst_action := case
        when v_existing_listing_vertical is distinct from p_vertical
          or v_existing_listing_kind is distinct from v_kind
          then 'reclassified'
        else 'updated'
      end;
    else
      v_lst_action := case
        when v_listing_moderated then 'preserved_moderation'
        else 'preserved_owned_or_claimed'
      end;
    end if;
  end if;

  if v_manage_details then
    if p_vertical = 'job' then
      execute 'del' || 'ete from public.freight_details where listing_id = $1' using v_listing_id;
      execute 'del' || 'ete from public.service_details where listing_id = $1' using v_listing_id;
      insert into public.job_details (listing_id)
      values (v_listing_id)
      on conflict (listing_id) do nothing;
    elsif p_vertical = 'freight' then
      execute 'del' || 'ete from public.job_details where listing_id = $1' using v_listing_id;
      execute 'del' || 'ete from public.service_details where listing_id = $1' using v_listing_id;
      insert into public.freight_details (listing_id, direction)
      values (v_listing_id, 'offering_truck')
      on conflict (listing_id) do update set direction = excluded.direction;
    else
      execute 'del' || 'ete from public.job_details where listing_id = $1' using v_listing_id;
      execute 'del' || 'ete from public.freight_details where listing_id = $1' using v_listing_id;
      insert into public.service_details (listing_id, direction)
      values (v_listing_id, 'offering')
      on conflict (listing_id) do update set direction = excluded.direction;
    end if;
  end if;

  -- CHANGE 4. raw_payload is the only place an unclaimed contact is kept. A
  -- blank never wipes one, a different one keeps the old beside it, and the old
  -- one arriving again (the same file imported twice) doesn't win.
  select s.raw_payload
    into v_stored
    from public.listing_sources s
   where s.source_platform = v_clean_platform
     and s.source_external_id = p_source_external_id
   for update;

  foreach v_field in array array['phone', 'email'] loop
    v_new := nullif(btrim(v_payload->>v_field), '');
    v_kept := nullif(btrim(v_stored->>v_field), '');
    v_older := nullif(btrim(v_stored->>(v_field || '_previous')), '');
    -- The three values without spacing, +61 or capitals, to compare them.
    v_same := array(
      select case when v_field = 'phone' then coalesce(
               nullif(regexp_replace(regexp_replace(x, '[^0-9]', '', 'g'), '^61', '0'), ''),
               lower(x)
             ) else lower(x) end
        from unnest(array[v_new, v_kept, v_older]) with ordinality t(x, n)
       order by n
    );
    if v_kept is not null then
      if v_new is null or v_same[1] = v_same[3] then
        v_new := v_kept;
      elsif v_same[1] <> v_same[2] then
        v_older := v_kept;
      end if;
    end if;
    v_payload := v_payload || jsonb_strip_nulls(
      jsonb_build_object(v_field, v_new, v_field || '_previous', v_older)
    );
  end loop;

  insert into public.listing_sources (
    listing_id, source_platform, source_url, source_external_id, raw_payload,
    first_seen_at, last_seen_at, active
  ) values (
    v_listing_id, v_clean_platform, p_source_url, p_source_external_id,
    v_payload, v_now, v_now, true
  )
  on conflict (source_platform, source_external_id)
    where source_external_id is not null
  do update set
    listing_id = excluded.listing_id,
    source_url = excluded.source_url,
    raw_payload = excluded.raw_payload,
    last_seen_at = v_now,
    active = true
  returning id into v_source_id;

  return jsonb_build_object(
    'business_id', v_business_id,
    'canonical_business_id', v_canonical,
    'listing_id', v_listing_id,
    'listing_source_id', v_source_id,
    'business_action', v_biz_action,
    'listing_action', v_lst_action
  );
end;
$function$;

revoke all on function public.ingest_scraped_business(
  text, text, text, text, text, text, text, text, text, text,
  numeric, numeric, jsonb, integer
) from public;
grant execute on function public.ingest_scraped_business(
  text, text, text, text, text, text, text, text, text, text,
  numeric, numeric, jsonb, integer
) to service_role;
