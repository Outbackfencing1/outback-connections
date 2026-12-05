-- DRAFT — NOT APPLIED. Needs Josh's OK. Apply after
-- 20261205100000_directory_dedupe_dec2026.sql (either order works; the 45
-- rows below are not among the rows that migration hides).
--
-- A staff-only worklist of directory rows for a person to check. The first
-- draft put these notes in listings.metadata, but anon can read that column
-- through the public API key, and some notes are worked out from private
-- scraped phones ("same phone as ..."). So they get their own table: RLS on,
-- readable by staff (current_user_is_staff(): staff or admin) and the service
-- role only. Flagging changes nothing anyone else sees. Rows that expire
-- before this is applied are still flagged (status active or expired), so the
-- count holds whenever it runs.
--
-- Read the worklist (SQL editor, or a future admin page):
--   select l.anonymised_id, l.title, f.flag, f.note
--     from public.listing_review_flags f
--     join public.listings l on l.id = f.listing_id
--    where f.resolved_at is null and l.status in ('active', 'expired')
--    order by f.flag, l.title;
-- Mark one done:
--   update public.listing_review_flags
--      set resolved_at = now(), resolved_by = auth.uid(), -- null in the SQL editor
--          resolution = '<what was done>'
--    where id = '<flag id>';
--
-- Dry run, live data 5 Dec 2026: +1 table, 45 rows inserted (21 not a fencing
-- business, 11 pool/glass/aluminium, 5 location contradictions, 7 shared
-- phone, 1 wrong kind). 0 existing rows change.
--
-- Rollback (exact):
--   drop table if exists public.listing_review_flags;

create table if not exists public.listing_review_flags (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references public.listings(id) on delete cascade,
  flag        text not null check (flag ~ '^[a-z_]{2,40}$'),
  note        text not null check (char_length(note) between 1 and 500),
  batch       text not null check (char_length(batch) between 1 and 60),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  resolution  text check (resolution is null or char_length(resolution) <= 500),
  unique (listing_id, flag, batch)
);

create index if not exists idx_listing_review_flags_open
  on public.listing_review_flags (flag, created_at)
  where resolved_at is null;

comment on table public.listing_review_flags is
  'Staff-only worklist: directory rows a person should check (wrong category, location contradictions, shared phones). Not public.';

alter table public.listing_review_flags enable row level security;

create policy "Staff read review flags"
  on public.listing_review_flags for select to authenticated
  using (public.current_user_is_staff());

create policy "Staff resolve review flags"
  on public.listing_review_flags for update to authenticated
  using (public.current_user_is_staff())
  with check (public.current_user_is_staff());

create policy "Service role manages review flags"
  on public.listing_review_flags for all to service_role
  using (true) with check (true);

revoke all on public.listing_review_flags from public, anon, authenticated;
grant select, update (resolved_at, resolved_by, resolution) on public.listing_review_flags to authenticated;
grant all on public.listing_review_flags to service_role;

-- ---------------------------------------------------------------------------
-- The 5 Dec 2026 batch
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
  insert into public.listing_review_flags (listing_id, flag, note, batch)
  select l.id, f.flag, f.note, 'dedupe-2026-12'
    from _flags f
    join public.listings l on l.anonymised_id = f.aid
   where l.status in ('active', 'expired');  -- an expired row still needs checking before it is renewed
  get diagnostics n = row_count;
  if n <> 45 then
    raise exception 'review flags: expected 45 rows to flag, found %', n;
  end if;
end $$;
