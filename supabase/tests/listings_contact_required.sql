-- Run with psql after all migrations against a disposable/local database
-- (never production). Everything is rolled back at the end.
--
-- Checks listings_contact_required as rewritten by
-- 20261205110000_quick_post_contact_private.sql: a first-party row ('manual'
-- or 'claimed') may have no phone, email or source URL only when its metadata
-- says posted_via = quick_form (the poster's mobile is in the private
-- guest_post_contacts table instead). Any other row still needs one. A missing
-- or null posted_via must be refused: a CHECK that evaluates to NULL passes,
-- which is the hole the @> form closes.
\set ON_ERROR_STOP on

begin;

do $$
declare
  c        record;
  v_cat    uuid := (select id from public.categories order by id limit 1);
  v_pol    uuid := (select id from public.policy_versions order by id limit 1);
  v_ok     boolean;
  v_con    text;
  failures text[] := '{}';
  n        int := 0;
begin
  if v_cat is null or v_pol is null then
    raise exception 'needs at least one category and one policy version';
  end if;

  for c in
    select * from (values
      ('quick post, manual',            'manual',   '{"posted_via":"quick_form"}'::jsonb, null::text,   true),
      ('quick post, claimed',           'claimed',  '{"posted_via":"quick_form"}'::jsonb, null,         true),
      ('manual with a phone',           'manual',   '{}'::jsonb,                          '0200000000', true),
      ('manual, no posted_via',         'manual',   '{}'::jsonb,                          null,         false),
      ('manual, posted_via null',       'manual',   '{"posted_via":null}'::jsonb,         null,         false),
      ('manual, other posted_via',      'manual',   '{"posted_via":"form"}'::jsonb,       null,         false),
      ('manual, posted_via wrong case', 'manual',   '{"posted_via":"Quick_Form"}'::jsonb, null,         false),
      ('imported, quick_form',          'imported', '{"posted_via":"quick_form"}'::jsonb, null,         false),
      ('verified, quick_form',          'verified', '{"posted_via":"quick_form"}'::jsonb, null,         false)
    ) as t(label, data_source, metadata, phone, expect_ok)
  loop
    n := n + 1;
    v_con := null;
    begin
      insert into public.listings (
        kind, vertical, side, category_id, slug, title, description, postcode,
        data_source, status, metadata, policy_version_id, contact_phone)
      values (
        'service_request', 'service', 'demand', v_cat, 'contact-check-' || gen_random_uuid(),
        'Contact check', 'Contact check row, rolled back at the end of this file.', '2800',
        c.data_source, 'draft', c.metadata, v_pol, c.phone);
      v_ok := true;
    exception when check_violation then
      get stacked diagnostics v_con = constraint_name;
      v_ok := false;
    end;

    if v_ok is distinct from c.expect_ok then
      failures := failures || format('%s: expected %s, got %s', c.label,
        case when c.expect_ok then 'accepted' else 'refused' end,
        case when v_ok then 'accepted' else 'refused by ' || coalesce(v_con, '?') end);
    elsif not v_ok and v_con is distinct from 'listings_contact_required' then
      failures := failures || format('%s: refused by %s, not listings_contact_required', c.label, v_con);
    end if;
  end loop;

  if array_length(failures, 1) > 0 then
    raise exception 'listings_contact_required: % of % cases failed: %', array_length(failures, 1), n, array_to_string(failures, '; ');
  end if;
  raise notice 'listings_contact_required: % cases ok', n;
end $$;

rollback;
