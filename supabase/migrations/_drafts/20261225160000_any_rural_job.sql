-- ============================================================
-- Any rural job, a jobs board, workers of every trade, and ratings
-- ============================================================
-- DRAFT: not applied. Needs Josh's OK. Run it BEFORE the code that uses it, and
-- after 20261225150100_work_calendars.sql.
--
-- The fencing tables already on the live database (22 Dec, all empty) keep their
-- names and take any kind of rural work. Nothing on the live site reads the new
-- columns until the code goes up.
--
--   1. fencing_jobs         what kind of work, the farmer's own words, and the
--                           name and mobile they chose to put on the jobs board.
--   2. fencing_job_matches  room for people who came from the board, five a job.
--   3. confirmed_fencers    PUBLIC. Every kind of work someone does, a line about
--                           themselves, a mobile we checked, and their rating.
--   4. job_ratings          a farmer's rating of someone who answered their job.
--                           One a job. Visitors see it only once we've looked.
--   5. phone_checks         SERVICE ROLE ONLY. Codes to prove a mobile is theirs.
--                           Unused until texts are switched on.
--   6. categories           adds "Farm hand / labourer".
--   7. set_work_days()      people who added themselves, or confirmed their page by
--                           answering a job, get the calendar too.
--   8. vendor_reviews       closes a hole: anyone signed in could publish a
--                           review of a business they'd never dealt with. Now
--                           only our server can write one. The table is empty.
--   9. purge_old_fencing_jobs() also clears the new personal details.
--
-- Rollback, in this order (only while no job other than fencing is saved):
--   drop table public.phone_checks; drop table public.job_ratings;
--   alter table public.confirmed_fencers drop column work_types, drop column about,
--     drop column phone_checked_on, drop column rating_count, drop column rating_total;
--   alter table public.fencing_job_matches drop constraint fencing_job_matches_rank_check;
--   alter table public.fencing_job_matches drop column call_tapped_at,
--     add constraint fencing_job_matches_rank_check
--     check (rank between 1 and 3);
--   alter table public.fencing_jobs drop column work, drop column notes,
--     drop column board_name, drop column board_mobile, drop column board_at;
--   delete from public.categories where slug = 'farm-hand';
--   then run set_work_days() from work_calendars.sql, purge_old_fencing_jobs() from
--   20261222030959_fencing_jobs.sql, and the vendor_reviews insert policy from
--   20261017140000_vendor_profiles_trust_and_reviews.sql again.
-- ============================================================

-- 1. Jobs
alter table public.fencing_jobs
  add column if not exists work text not null default 'fencing',
  add column if not exists notes text,
  add column if not exists board_name text,
  add column if not exists board_mobile text,
  add column if not exists board_at timestamptz;

alter table public.fencing_jobs
  add constraint fencing_jobs_work_known check (work in
    ('fencing', 'earthworks', 'shearing', 'stock_work', 'cropping', 'spraying', 'stock_transport',
     'transport', 'water', 'building', 'welding', 'mechanic', 'trades', 'farm_hand', 'other')),
  add constraint fencing_jobs_notes_length check (notes is null or length(notes) <= 300),
  add constraint fencing_jobs_notes_wanted check (work = 'fencing' or notes is not null),
  add constraint fencing_jobs_board_whole check (
    (board_at is null and board_name is null and board_mobile is null)
    or (board_at is not null and board_name is not null and board_mobile is not null and length(board_name) between 2 and 80 and board_mobile ~ '^\+614[0-9]{8}$'));

create index if not exists idx_fencing_jobs_board on public.fencing_jobs (board_at desc) where board_at is not null;

comment on table public.fencing_jobs is
  'Service role only. A farmer''s job of any kind, its private link, and how it went. board_* only when they put it on the jobs board.';

-- 2. Who was shown it, and who took it up from the board (ranks 4 to 8)
alter table public.fencing_job_matches drop constraint if exists fencing_job_matches_rank_check;
alter table public.fencing_job_matches add constraint fencing_job_matches_rank_check check (rank between 1 and 8);

alter table public.fencing_job_matches add column if not exists call_tapped_at timestamptz;

-- 3. People
alter table public.confirmed_fencers
  add column if not exists work_types text[] not null default '{}',
  add column if not exists about text,
  add column if not exists phone_checked_on date,
  add column if not exists rating_count integer not null default 0,
  add column if not exists rating_total integer not null default 0;

alter table public.confirmed_fencers
  add constraint confirmed_fencers_work_known check (
    cardinality(work_types) <= 5
    and work_types <@ array['fencing', 'earthworks', 'shearing', 'stock_work', 'cropping', 'spraying', 'stock_transport',
     'transport', 'water', 'building', 'welding', 'mechanic', 'trades', 'farm_hand', 'other']::text[]),
  add constraint confirmed_fencers_about_length check (about is null or length(about) <= 300),
  add constraint confirmed_fencers_rating_adds_up check (rating_count >= 0 and rating_total between rating_count and rating_count * 5);

-- 4. Ratings
create table if not exists public.job_ratings (
  job_id     uuid primary key references public.fencing_jobs(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  stars      integer not null check (stars between 1 and 5),
  words      text check (words is null or length(words) <= 300),
  -- "Farmer near Molong". Never a name.
  signed     text not null check (length(signed) <= 80),
  status     text not null default 'waiting' check (status in ('waiting', 'shown', 'removed')),
  rated_on   date not null default (now() at time zone 'Australia/Sydney')::date,
  created_at timestamptz not null default now()
);
create index if not exists idx_job_ratings_listing on public.job_ratings (listing_id, rated_on desc) where status = 'shown';
create index if not exists idx_job_ratings_waiting on public.job_ratings (created_at) where status = 'waiting';
comment on table public.job_ratings is
  'A farmer''s rating of someone who answered their job. Visitors see it only after our team has looked, and never which job it was.';
alter table public.job_ratings enable row level security;
revoke all on public.job_ratings from anon, authenticated;
grant select (listing_id, stars, words, signed, rated_on, status) on public.job_ratings to anon, authenticated;
grant all on public.job_ratings to service_role;
drop policy if exists "Anyone reads shown ratings" on public.job_ratings;
create policy "Anyone reads shown ratings" on public.job_ratings
  for select to anon, authenticated using (status = 'shown');

-- 5. Phone checks
create table if not exists public.phone_checks (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  mobile     text not null check (mobile ~ '^\+614[0-9]{8}$'),
  code_hash  text not null,
  tries      integer not null default 0,
  created_ip inet,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  passed_at  timestamptz
);
create index if not exists idx_phone_checks_mobile on public.phone_checks (mobile, created_at desc);
create index if not exists idx_phone_checks_ip on public.phone_checks (created_ip, created_at desc);
create index if not exists idx_phone_checks_listing on public.phone_checks (listing_id, created_at desc);
create index if not exists idx_phone_checks_created on public.phone_checks (created_at desc);
comment on table public.phone_checks is 'Service role only. Codes texted to prove a mobile is theirs. Cleared after 12 months.';
alter table public.phone_checks enable row level security;
revoke all on public.phone_checks from anon, authenticated;
grant all on public.phone_checks to service_role;

-- 6. A place for people who do general farm work
insert into public.categories (slug, label, pillar, sort_order, active)
values ('farm-hand', 'Farm hand / labourer', 'services', 140, true)
on conflict (country_code, slug) do nothing;

-- 7. The same function as work_calendars.sql; only who may use it changed: an
--    owner with an account, or somebody who added themselves or confirmed.
create or replace function public.set_work_days(p_token text, p_days date[], p_booked boolean)
returns setof public.work_calendars
language plpgsql
set search_path = ''
as $fn$
declare
  v_listing uuid;
  v_today date := (now() at time zone 'Australia/Sydney')::date;
  v_days date[] := coalesce(p_days, '{}');
begin
  select k.listing_id into v_listing
    from public.work_calendar_links k
    join public.listings l on l.id = k.listing_id
   where k.token = p_token
     and ((l.status = 'active' and l.user_id is not null)
          or (l.status in ('active', 'pending_review') and l.data_source = 'manual')
          or (l.status = 'active' and exists (select 1 from public.confirmed_fencers f where f.listing_id = l.id)));
  if v_listing is null then
    return;
  end if;
  if cardinality(v_days) > 14
     or exists (select 1 from unnest(v_days) d where d is null or d < v_today - 7 or d > v_today + 200)
  then
    raise exception 'set_work_days: those days can''t be set';
  end if;

  insert into public.work_calendars (listing_id) values (v_listing) on conflict do nothing;
  return query
  update public.work_calendars c
     set booked_days = coalesce((
           select array_agg(distinct d order by d)
             from unnest(case when p_booked then c.booked_days || v_days else c.booked_days end) d
            where d >= v_today - 7
              and (p_booked or not (d = any (v_days)))
         ), '{}'),
         updated_at = now()
   where c.listing_id = v_listing
  returning c.*;
end;
$fn$;
revoke all on function public.set_work_days(text, date[], boolean) from public, anon, authenticated;
grant execute on function public.set_work_days(text, date[], boolean) to service_role;

-- 8. Reviews only through our server, which checks there was a dealing
drop policy if exists "Authenticated users insert own vendor reviews" on public.vendor_reviews;
revoke insert, update, delete, truncate on public.vendor_reviews from anon, authenticated;

-- 9. The same promise as before (12 months), for the new details too
create or replace function public.purge_old_fencing_jobs()
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  n integer;
begin
  update public.fencing_job_matches
     set token = 'gone-' || gen_random_uuid()::text
   where created_at < now() - interval '12 months' and token not like 'gone-%';

  update public.fencer_private
     set added_ip = null, user_agent = null
   where created_at < now() - interval '12 months'
     and (added_ip is not null or user_agent is not null);

  delete from public.phone_checks where created_at < now() - interval '12 months';

  update public.fencing_jobs
     set poster_ip = null, user_agent = null, materials_name = null, materials_mobile = null,
         board_name = null, board_mobile = null, board_at = null,
         notes = case when work = 'fencing' then null else 'Cleared after 12 months' end,
         farmer_token = 'gone-' || id::text
   where created_at < now() - interval '12 months' and farmer_token not like 'gone-%';
  get diagnostics n = row_count;
  return n;
end;
$fn$;
revoke all on function public.purge_old_fencing_jobs() from public, anon, authenticated;
grant execute on function public.purge_old_fencing_jobs() to service_role;
