-- DRAFT — NOT APPLIED. Needs Josh's OK (rule: show the SQL and a dry-run count first).
-- Revised 5 Dec 2026 after a read-only review against live data (PR #31).
--
-- Directory cleanup, 5 Dec 2026: merge duplicate contractor rows and hide WNS
-- Contracting. Nothing is hard-deleted. The 45 "check this" flags are a
-- separate migration (20261205100200_listing_review_flags.sql), because they
-- must live where only staff can read them.
--
-- How a merge works here (same pattern as the metro purge, 18 Oct 2026, and
-- the adopt-staff-posts cron):
--   * the duplicate listing -> status 'deleted_by_admin' (not publicly
--     readable) and canonical_listing_id -> the kept listing, so its old URL
--     gets a permanent (308) redirect to the kept one (redirectToCanonical in
--     app/services/listing/[slug]/page.tsx, which follows ONE hop and only to
--     an active row);
--   * so any older row that already redirects TO a duplicate is re-pointed
--     at the kept listing too (4 closed listings: 3 adopted staff posts and
--     the West Shear redirect), and the one business whose
--     canonical_business_id names a duplicate business is re-pointed at the
--     kept business;
--   * metadata.dedupe / metadata.dedupe_repoint record the previous values,
--     so this can be undone row by row;
--   * the duplicate's business -> status 'merged', canonical_business_id -> the
--     kept business. ingest_scraped_business() resolves a source key to its
--     canonical business, and it never touches a listing whose status is not
--     active/expired, so the monthly re-import cannot bring a duplicate back.
--
-- Which row is kept: claimed first, then the one with a farmer enquiry, then a
-- claim, then an email on file, a website, an office location, Ali's outreach
-- history, and finally the oldest (its URL has been out longest). The hidden
-- row's private contact (listing_sources.raw_payload) is left as it is.
--
-- Dry run, live data 5 Dec 2026 (read-only SELECTs, same WHERE clauses):
--   listings  -> deleted_by_admin (merged):   24   (22 groups)
--   businesses -> merged:                      24
--   older listings re-pointed (all closed):    4
--   businesses re-pointed (status duplicate):  1
--   listings  -> deleted_by_admin (WNS):        2
--   businesses -> hidden (WNS):                 2
--   listings with no contact method:           0   (nothing to hide)
--   Live listings before 752, after 726.
--   None of the 26 hidden rows has an enquiry, claim, review, outreach or flag.
-- Every UPDATE checks the number of rows it changed and aborts the whole
-- migration (nothing is applied) if the data has moved since the dry run.
--
-- Rollback (exact, this batch only; run in this order):
--   update public.listings x set canonical_listing_id = (x.metadata->'dedupe_repoint'->>'prev_canonical')::uuid,
--          metadata = x.metadata - 'dedupe_repoint'
--     where x.metadata->'dedupe_repoint'->>'batch' = 'dedupe-2026-12';
--   update public.businesses set canonical_business_id =
--          (select id from public.businesses where anonymised_id = 'BIZ-FPDL4SNS')
--     where anonymised_id = 'BIZ-5HLTNYFL';
--   update public.businesses b set status = 'active', canonical_business_id = null
--     where b.status = 'merged' and b.id in (
--       select business_id from public.listings where metadata->'dedupe'->>'batch' = 'dedupe-2026-12');
--   update public.businesses b set status = 'active'
--     where b.status = 'hidden' and b.id in (
--       select business_id from public.listings where metadata->'hidden'->>'batch' = 'dedupe-2026-12');
--   update public.listings set status = metadata->'dedupe'->>'prev_status',
--          canonical_listing_id = null, metadata = metadata - 'dedupe'
--     where metadata->'dedupe'->>'batch' = 'dedupe-2026-12';
--   update public.listings set status = metadata->'hidden'->>'prev_status',
--          metadata = metadata - 'hidden'
--     where metadata->'hidden'->>'batch' = 'dedupe-2026-12';
-- (updated_at cannot be restored: the set_updated_at trigger sets it.)

-- ---------------------------------------------------------------------------
-- 1. Merge duplicates
-- ---------------------------------------------------------------------------
create temp table _merge (
  dup_aid  text primary key,
  keep_aid text not null,
  grp      text not null
) on commit drop;

insert into _merge (dup_aid, keep_aid, grp) values
  ('LST-BBKTHHEP', 'LST-5BZBZUU5', 'Sunset Fencing'),
  ('LST-NEH6P9XK', 'LST-5BZBZUU5', 'Sunset Fencing'),
  ('LST-9QG8VJ5W', 'LST-FGGCUEY8', 'Strathaven Rural Contracting'),
  ('LST-Y9N5RH8Y', 'LST-6VLC5PNP', 'Terry Richey Fencing Contractor'),
  ('LST-PZDVENNJ', 'LST-WMS2FRDR', 'Thompson''s Fencing'),
  ('LST-XEU2JVDL', 'LST-38NHQ4Q4', 'R & L Harvey'),
  ('LST-QTSCFTJH', 'LST-N5Y4ZMUR', 'Arngil Fencing'),
  ('LST-2ASNC5BM', 'LST-7ZA983V6', 'Speedline Fencing'),
  ('LST-3775AAF6', 'LST-JM5AEYS9', 'SMH Valley Fencing'),
  ('LST-DV9PSD77', 'LST-FMMKWMZL', 'Telfer Rural'),
  ('LST-5TLSBHRH', 'LST-FFUALBRV', 'Dunn & Farrugia'),
  ('LST-P5KFZKCM', 'LST-EA483HA4', 'J Lucas Fencing & Welding'),
  ('LST-E67Z6PTV', 'LST-E4KPGHVD', 'Sunline Fencing'),
  ('LST-2RQ233MR', 'LST-US2NVAAV', 'ACM Platinum'),
  ('LST-6VJZ9YNA', 'LST-FRT4AEMU', 'Timberwood'),
  ('LST-QJZWVVR5', 'LST-VE7KJDPD', 'Osborne Fencing'),
  ('LST-3AYUJXBR', 'LST-5MYZWGZ5', 'Frank''s Fencing'),
  ('LST-KUHQSLHW', 'LST-DLXAG2D5', 'West Shear Rural Contracting'),
  ('LST-K7HNCP3C', 'LST-ETWXAJNU', 'Straight Up Rural Fencing'),
  ('LST-YYFAXKU4', 'LST-JDPYWNRY', 'TL Rural'),
  ('LST-AHAF36RD', 'LST-JDPYWNRY', 'TL Rural'),
  ('LST-843SFHMV', 'LST-RU7KUMCN', 'HCB Rural & Land Management'),
  ('LST-UUASPXRF', 'LST-ERHGSFHL', 'Prat Fencing'),
  ('LST-WHKB7M6P', 'LST-PFQQENF4', 'PTP Rural Fencing Contractor');

do $$
declare n int;
begin
  -- Every duplicate and every kept row must still be a live, unowned scraped
  -- row whose business is active and unclaimed: a claim or an owner post
  -- since the dry run stops it.
  select count(*) into n
    from _merge m
    join public.listings d on d.anonymised_id = m.dup_aid
    join public.listings k on k.anonymised_id = m.keep_aid
    join public.businesses db on db.id = d.business_id
    join public.businesses kb on kb.id = k.business_id
   where d.status = 'active' and k.status = 'active'
     and d.data_source = 'scraped' and k.data_source = 'scraped'
     and d.user_id is null and k.user_id is null
     and d.canonical_listing_id is null and k.canonical_listing_id is null
     and db.status = 'active' and db.claim_status = 'unclaimed'
     and kb.status = 'active' and kb.claim_status = 'unclaimed'
     and d.business_id is distinct from k.business_id;
  if n <> 24 then
    raise exception 'dedupe: expected 24 mergeable rows, found % (data changed since the dry run)', n;
  end if;
end $$;

-- businesses first, while the duplicate listings still point at them
do $$
declare n int;
begin
  update public.businesses b
     set status = 'merged',
         canonical_business_id = k.business_id,
         updated_at = now()
    from _merge m
    join public.listings d on d.anonymised_id = m.dup_aid
    join public.listings k on k.anonymised_id = m.keep_aid
   where b.id = d.business_id
     and b.status = 'active'
     and b.claim_status = 'unclaimed'
     and not exists (
       select 1 from public.listings o
        where o.business_id = b.id
          and o.status = 'active'
          and o.anonymised_id not in (select dup_aid from _merge));
  get diagnostics n = row_count;
  if n <> 24 then
    raise exception 'dedupe: expected 24 businesses merged, changed %', n;
  end if;
end $$;

-- the one business that already points at a duplicate business follows it
do $$
declare n int;
begin
  update public.businesses x
     set canonical_business_id = kb.id,
         updated_at = now()
    from _merge m
    join public.listings d on d.anonymised_id = m.dup_aid
    join public.listings k on k.anonymised_id = m.keep_aid
    join public.businesses kb on kb.id = k.business_id
   where x.canonical_business_id = d.business_id
     and x.id <> d.business_id;
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'dedupe: expected 1 business re-pointed, changed %', n;
  end if;
end $$;

-- older rows that redirect to a duplicate follow it to the kept listing
-- (runs before the duplicates change, while they are still plain rows)
do $$
declare n int;
begin
  update public.listings x
     set canonical_listing_id = k.id,
         updated_at = now(),
         metadata = coalesce(x.metadata, '{}'::jsonb) || jsonb_build_object(
           'dedupe_repoint', jsonb_build_object(
             'prev_canonical', x.canonical_listing_id,
             'now', k.anonymised_id,
             'at', now(),
             'batch', 'dedupe-2026-12'))
    from _merge m
    join public.listings d on d.anonymised_id = m.dup_aid
    join public.listings k on k.anonymised_id = m.keep_aid
   where x.canonical_listing_id = d.id;
  get diagnostics n = row_count;
  if n <> 4 then
    raise exception 'dedupe: expected 4 older listings re-pointed, changed %', n;
  end if;
end $$;

do $$
declare n int;
begin
  update public.listings d
     set status = 'deleted_by_admin',
         canonical_listing_id = k.id,
         updated_at = now(),
         metadata = coalesce(d.metadata, '{}'::jsonb) || jsonb_build_object(
           'dedupe', jsonb_build_object(
             'prev_status', d.status,
             'merged_into', k.anonymised_id,
             'group', m.grp,
             'at', now(),
             'batch', 'dedupe-2026-12'))
    from _merge m
    join public.listings k on k.anonymised_id = m.keep_aid
   where d.anonymised_id = m.dup_aid
     and d.status = 'active';
  get diagnostics n = row_count;
  if n <> 24 then
    raise exception 'dedupe: expected 24 duplicate listings hidden, changed %', n;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Hide every WNS Contracting row (Josh, 5 Dec 2026)
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  update public.businesses b
     set status = 'hidden', updated_at = now()
    from public.listings l
   where l.business_id = b.id
     and l.anonymised_id in ('LST-QBGFK6SL', 'LST-UJH7DHJB')
     and l.status = 'active'
     and l.data_source = 'scraped'
     and l.user_id is null
     and b.status = 'active'
     and b.claim_status = 'unclaimed';
  get diagnostics n = row_count;
  if n <> 2 then
    raise exception 'dedupe: expected 2 WNS Contracting businesses hidden, changed %', n;
  end if;

  update public.listings
     set status = 'deleted_by_admin',
         updated_at = now(),
         metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
           'hidden', jsonb_build_object(
             'prev_status', status,
             'reason', 'Hidden on Josh''s instruction, 5 Dec 2026',
             'at', now(),
             'batch', 'dedupe-2026-12'))
   where anonymised_id in ('LST-QBGFK6SL', 'LST-UJH7DHJB')
     and status = 'active'
     and data_source = 'scraped'
     and user_id is null;
  get diagnostics n = row_count;
  if n <> 2 then
    raise exception 'dedupe: expected 2 WNS Contracting listings hidden, changed %', n;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Listings with no contact method: none on 5 Dec 2026, so no statement.
--    (Every live row has a phone or an email, in the listing or in the
--    private listing_sources.raw_payload.)
-- ---------------------------------------------------------------------------
