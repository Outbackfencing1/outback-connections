-- DRAFT — NOT APPLIED. Needs Josh's OK (rule: show the SQL and a dry-run count first).
--
-- Directory cleanup, 5 Dec 2026: merge duplicate contractor rows, hide WNS
-- Contracting, and flag rows for a person to check. Nothing is hard-deleted.
--
-- How a merge works here (same pattern as the metro purge, 18 Oct 2026, and
-- the adopt-staff-posts cron):
--   * the duplicate listing -> status 'deleted_by_admin' (not publicly
--     readable) and canonical_listing_id -> the kept listing, so its old URL
--     301s to the kept one (redirectToCanonical in
--     app/services/listing/[slug]/page.tsx);
--   * metadata.dedupe records the previous status, the kept row and the group,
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
--   listings  -> deleted_by_admin (WNS):        2
--   businesses -> merged:                      24
--   businesses -> hidden (WNS):                 2
--   listings with no contact method:           0   (nothing to hide)
--   listings flagged (metadata only, still live): 45
--   Live listings before 752, after 726.
-- Each step below checks its own count and aborts the whole migration if the
-- data has moved since the dry run.
--
-- Rollback (exact):
--   update public.businesses b set status = 'active', canonical_business_id = null
--     where b.status = 'merged' and b.id in (
--       select business_id from public.listings where metadata ? 'dedupe');
--   update public.businesses b set status = 'active'
--     where b.status = 'hidden' and b.id in (
--       select business_id from public.listings where metadata->'hidden'->>'batch' = 'dedupe-2026-12');
--   update public.listings set status = metadata->'dedupe'->>'prev_status',
--          canonical_listing_id = null, metadata = metadata - 'dedupe'
--     where metadata ? 'dedupe';
--   update public.listings set status = metadata->'hidden'->>'prev_status',
--          metadata = metadata - 'hidden'
--     where metadata->'hidden'->>'batch' = 'dedupe-2026-12';
--   update public.listings set metadata = metadata - 'review_flags'
--     where metadata->'review_flags' @> '[{"batch":"dedupe-2026-12"}]';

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
  -- Every duplicate and every kept row must still be a live, unowned,
  -- unclaimed scraped row: a claim or an owner post since the dry run stops it.
  select count(*) into n
    from _merge m
    join public.listings d on d.anonymised_id = m.dup_aid
    join public.listings k on k.anonymised_id = m.keep_aid
    join public.businesses db on db.id = d.business_id
   where d.status = 'active' and k.status = 'active'
     and d.data_source = 'scraped' and k.data_source = 'scraped'
     and d.user_id is null and k.user_id is null
     and d.canonical_listing_id is null and k.canonical_listing_id is null
     and db.claim_status = 'unclaimed'
     and d.business_id is distinct from k.business_id;
  if n <> 24 then
    raise exception 'dedupe: expected 24 mergeable rows, found % (data changed since the dry run)', n;
  end if;
end $$;

-- businesses first, while the duplicate listings still point at them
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

-- ---------------------------------------------------------------------------
-- 2. Hide every WNS Contracting row (Josh, 5 Dec 2026)
-- ---------------------------------------------------------------------------
do $$
declare n int;
begin
  select count(*) into n from public.listings
   where anonymised_id in ('LST-QBGFK6SL', 'LST-UJH7DHJB') and status = 'active';
  if n <> 2 then
    raise exception 'dedupe: expected 2 live WNS Contracting rows, found %', n;
  end if;
end $$;

update public.businesses b
   set status = 'hidden', updated_at = now()
  from public.listings l
 where l.business_id = b.id
   and l.anonymised_id in ('LST-QBGFK6SL', 'LST-UJH7DHJB')
   and b.status = 'active'
   and b.claim_status = 'unclaimed';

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
   and status = 'active';

-- ---------------------------------------------------------------------------
-- 3. Listings with no contact method: none on 5 Dec 2026, so no statement.
--    (Every live row has a phone or an email, in the listing or in the
--    private listing_sources.raw_payload.)
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 4. Flag only. The rows stay live; a person decides. Query the worklist with:
--    select anonymised_id, title, f->>'flag', f->>'note'
--      from public.listings, jsonb_array_elements(metadata->'review_flags') f
--     where status = 'active';
-- ---------------------------------------------------------------------------
create temp table _flags (
  aid  text not null,
  flag text not null,
  note text not null
) on commit drop;

insert into _flags (aid, flag, note) values
  -- in "Fencing contractor" but not a fencing business
  ('LST-KFZ9A3T9', 'not_fencing', 'Temporary barricade hire'),
  ('LST-648TLS7J', 'not_fencing', 'Food business'),
  ('LST-R3HFH6EP', 'not_fencing', 'Tyre business; also listed under truck tyres'),
  ('LST-ZS9ZH7PV', 'not_fencing', 'Pool builder'),
  ('LST-6CNCHE86', 'not_fencing', 'Decking'),
  ('LST-2Z7693X4', 'not_fencing', 'Bricklaying'),
  ('LST-QY5VFBQK', 'not_fencing', 'Garden care'),
  ('LST-RHY8WZUS', 'not_fencing', 'Landscaping'),
  ('LST-XVRXZKLH', 'not_fencing', 'Landscaping'),
  ('LST-HXTA2X8D', 'not_fencing', 'Landscaping'),
  ('LST-RNVD65BX', 'not_fencing', 'Handyman'),
  ('LST-WBQQNETR', 'not_fencing', 'Handyman'),
  ('LST-BP5WKLTP', 'not_fencing', 'Handyman'),
  ('LST-YGUC27ST', 'not_fencing', 'Handyman'),
  ('LST-C7ZZFXDK', 'not_fencing', 'Home maintenance'),
  ('LST-PXGKMUMM', 'not_fencing', 'Home improvements'),
  ('LST-RE33B2XQ', 'not_fencing', 'Fencing supplier, not a contractor'),
  ('LST-TK2W4NG7', 'not_fencing', 'Fencing supplier, not a contractor'),
  ('LST-A3H2VGHS', 'not_fencing', 'Temporary fence hire'),
  ('LST-T56PCSPY', 'not_fencing', 'Temporary fence hire'),
  ('LST-B28P9TA4', 'not_fencing', 'Barricade fencing'),
  -- fencing, but residential pool/glass/aluminium work, not farm fencing
  ('LST-K2M8LHT9', 'not_farm_fencing', 'Pool fencing'),
  ('LST-VNMZ8B7K', 'not_farm_fencing', 'Glass pool fencing'),
  ('LST-C84KQ2AJ', 'not_farm_fencing', 'Glass pool fencing'),
  ('LST-YYXNZDFW', 'not_farm_fencing', 'Glass fencing'),
  ('LST-9CW7RCXP', 'not_farm_fencing', 'Glass fencing'),
  ('LST-SA5WSKQD', 'not_farm_fencing', 'Glass'),
  ('LST-W53V7JFG', 'not_farm_fencing', 'Railings'),
  ('LST-86AB69Y7', 'not_farm_fencing', 'Handrails'),
  ('LST-VWTCZ3CM', 'not_farm_fencing', 'Aluminium fencing and screens'),
  ('LST-3CY5XLMD', 'not_farm_fencing', 'Aluminium'),
  ('LST-4Z5ZXCMN', 'not_farm_fencing', 'Screens'),
  -- the words and the postcode disagree
  ('LST-GNW4YX9D', 'location', 'Description says based in Dubbo; postcode 2800 is Orange'),
  ('LST-A3PDEPD2', 'location', 'Description says Nambucca Valley; postcode 2454 is Bellingen'),
  ('LST-PFQQENF4', 'location', 'Its merged duplicate gave Taree-Wingham (2430); both rows carried 2340 Tamworth'),
  ('LST-JGF9KWG7', 'location', 'Same phone as LST-9JAALSX8 (Dubbo 2830); this one says Lismore 2480. Check the town, then merge'),
  ('LST-9JAALSX8', 'location', 'Same phone as LST-JGF9KWG7 (Lismore 2480); this one says Dubbo 2830. Check the town, then merge'),
  -- same phone, different business names: related, or a data error?
  ('LST-Y3MR5ERW', 'shared_phone', 'Same phone as Speedline Fencing (LST-7ZA983V6)'),
  ('LST-S3TQJ5MM', 'shared_phone', 'Same phone as AgriBound (LST-DPYSCX2S)'),
  ('LST-DPYSCX2S', 'shared_phone', 'Same phone as Manwaring Ag Services (LST-S3TQJ5MM)'),
  ('LST-35ERJ5CV', 'shared_phone', 'Same phone as Horizon Rural Services (LST-6DDT5JHM)'),
  ('LST-6DDT5JHM', 'shared_phone', 'Same phone as Frontier Rural (LST-35ERJ5CV)'),
  ('LST-B5DHGLJD', 'shared_phone', 'Same phone as SDM Refrigerated (LST-RUZJFEVE)'),
  ('LST-RUZJFEVE', 'shared_phone', 'Same phone as Nagle Transport (LST-B5DHGLJD)'),
  -- a business filed as a job ad
  ('LST-HZ7L6TX6', 'kind_mismatch', 'Filed as a job (kind=job) in a services category; looks like a service offering');

do $$
declare n int;
begin
  select count(*) into n
    from _flags f join public.listings l on l.anonymised_id = f.aid
   where l.status = 'active';
  if n <> 45 then
    raise exception 'dedupe: expected 45 live rows to flag, found %', n;
  end if;
end $$;

update public.listings l
   set metadata = coalesce(l.metadata, '{}'::jsonb) || jsonb_build_object(
         'review_flags',
         coalesce(l.metadata->'review_flags', '[]'::jsonb) || jsonb_build_array(
           jsonb_build_object('flag', f.flag, 'note', f.note,
                              'at', '2026-12-05', 'batch', 'dedupe-2026-12')))
  from _flags f
 where l.anonymised_id = f.aid
   and l.status = 'active';
