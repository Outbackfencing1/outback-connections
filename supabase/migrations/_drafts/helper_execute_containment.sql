-- ============================================================
-- Migration: 20261122120000_helper_execute_containment.sql
-- ============================================================
-- Pure SECURITY DEFINER helper EXECUTE containment and caller-guard fix.
-- Split cleanly from seeding and contact migrations per 21 Oct repair notes.
-- Safe to review and apply independently: makes zero data row changes.
-- ============================================================

-- 1. Harden caller guard using session_user (not current_user, which inside a
--    postgres-owned SECURITY DEFINER function always resolves to postgres)
--    plus auth.role() = 'service_role'.
create or replace function public._seed_verified_regional_vendor(
  p_vertical text,
  p_category_slug text,
  p_name text,
  p_suburb text,
  p_postcode text,
  p_state text,
  p_phone text,
  p_email text,
  p_website text,
  p_role_tags text[],
  p_services text[],
  p_bio text
)
returns void
language plpgsql
security definer
set search_path = public
as $seed$
declare
  v_ext_id text := 'verified-seed:' || lower(regexp_replace(p_name, '[^a-zA-Z0-9]+', '-', 'g')) || ':' || p_postcode;
  v_res jsonb;
  v_biz_id uuid;
  v_lst_id uuid;
  v_cat_label text;
begin
  if coalesce(nullif(auth.role(), ''), current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  if not public.is_rural_postcode(p_postcode, p_state) then
    raise exception 'Metro postcode % (%) rejected by _seed_verified_regional_vendor', p_postcode, p_state;
  end if;

  select label into v_cat_label
    from public.categories
   where slug = p_category_slug
     and active = true
   limit 1;

  v_res := public.ingest_scraped_business(
    p_vertical,
    'official_website',
    v_ext_id,
    coalesce(p_website, 'https://www.google.com/search?q=' || replace(p_name || ' ' || p_suburb || ' ' || p_state, ' ', '+')),
    p_name,
    p_category_slug,
    p_postcode,
    p_suburb,
    p_state,
    p_website,
    null,
    null,
    jsonb_build_object(
      'phone', p_phone,
      'email', p_email,
      'website', p_website,
      'city', p_suburb,
      'notes', p_bio,
      'type', p_category_slug
    ),
    365
  );

  v_biz_id := (v_res ->> 'business_id')::uuid;
  v_lst_id := (v_res ->> 'listing_id')::uuid;

  -- Only update businesses if still unclaimed (never overwrite a claimed business);
  -- private contacts live in listing_sources.raw_payload / business_private_contacts.
  update public.businesses
  set
    website_url = coalesce(p_website, website_url),
    suburb = coalesce(p_suburb, suburb),
    state_code = coalesce(p_state, state_code),
    role_tags = p_role_tags,
    services_offered = p_services,
    bio = p_bio,
    last_verified_at = now()
  where id = v_biz_id
    and claim_status = 'unclaimed';

  update public.listings
  set
    contact_phone = null,
    contact_email = null,
    state = p_state,
    description = p_bio || E'\n\n' || public.build_unclaimed_listing_description(
      p_name,
      coalesce(v_cat_label, 'Rural Contractor'),
      p_suburb,
      p_postcode,
      p_state
    ),
    expires_at = now() + interval '365 days'
  where id = v_lst_id
    and data_source = 'scraped'
    and user_id is null;
end;
$seed$;

create or replace function public.run_populate_empty_categories()
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if coalesce(nullif(auth.role(), ''), current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'status', 'noop_already_applied',
    'note', 'Initial category population completed; use _seed_verified_regional_vendor via service_role only.'
  );
end;
$fn$;

create or replace function public.run_seo_hygiene_backfill()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_archived_listings integer := 0;
  v_archived_businesses integer := 0;
begin
  if coalesce(nullif(auth.role(), ''), current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  update public.listings l
     set status = 'deleted_by_admin',
         closed_at = null
    from public.businesses b
   where l.business_id = b.id
     and b.claim_status = 'unclaimed'
     and l.data_source = 'scraped'
     and l.user_id is null
     and l.status in ('active', 'expired', 'closed')
     and l.postcode ~ '^[0-9]{4}$'
     and not public.is_rural_postcode(l.postcode, l.state);
  get diagnostics v_archived_listings = row_count;

  update public.businesses b
     set status = 'hidden'
   where b.claim_status = 'unclaimed'
     and b.status = 'active'
     and b.postcode ~ '^[0-9]{4}$'
     and not public.is_rural_postcode(b.postcode, b.state_code);
  get diagnostics v_archived_businesses = row_count;

  return jsonb_build_object(
    'archived_metro_listings', v_archived_listings,
    'archived_metro_businesses', v_archived_businesses
  );
end;
$function$;

-- 2. Explicitly revoke EXECUTE from PUBLIC, anon, and authenticated; grant service_role only.
revoke execute on function public._seed_verified_regional_vendor(
  text, text, text, text, text, text, text, text, text, text[], text[], text
) from public, anon, authenticated;

revoke execute on function public.run_populate_empty_categories()
  from public, anon, authenticated;

revoke execute on function public.run_seo_hygiene_backfill()
  from public, anon, authenticated;

grant execute on function public._seed_verified_regional_vendor(
  text, text, text, text, text, text, text, text, text, text[], text[], text
) to service_role;

grant execute on function public.run_populate_empty_categories()
  to service_role;

grant execute on function public.run_seo_hygiene_backfill()
  to service_role;

-- 3. Post-revoke verification assertion: fail migration if anon or authenticated
--    retains EXECUTE on any of the three helper functions.
do $$
declare
  v_leaked integer;
begin
  select count(*) into v_leaked
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      '_seed_verified_regional_vendor',
      'run_populate_empty_categories',
      'run_seo_hygiene_backfill'
    )
    and (
      has_function_privilege('anon', p.oid, 'EXECUTE')
      or has_function_privilege('authenticated', p.oid, 'EXECUTE')
    );

  if v_leaked > 0 then
    raise exception 'SECURITY CHECK FAILED: % helper function(s) still callable by anon or authenticated', v_leaked;
  end if;
end $$;
