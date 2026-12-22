-- ============================================================
-- DRAFT: NOT APPLIED. Fencing jobs and who was picked for them
-- ============================================================
-- Kept in _drafts/ so it is not part of the apply chain. Needs
-- confirmed_fencers.sql first.
--
-- A farmer says what they need, where, how many metres and when. No account and
-- no phone number. We show the best three fencers, and the farmer texts them
-- from their own phone. We never send a text.
--
-- Each job has one private link for the farmer (farmer_token) and one for each
-- fencer picked (fencing_job_matches.token). A link is the only key, so both
-- tables are SERVICE ROLE ONLY: no anon or signed-in access. Staff see them
-- through server pages that check getStaffAccess().
--
-- The name and mobile here are only filled in when the farmer asks for mesh
-- and pickets to be priced. After 12 months purge_old_fencing_jobs() blanks
-- them, the IP and the links, and keeps the numbers (postcode, metres, cost).
--
-- Rollback: drop function public.purge_old_fencing_jobs();
--   drop table public.fencing_job_matches; drop table public.fencing_jobs;
-- ============================================================

create table if not exists public.fencing_jobs (
  id                 uuid primary key default gen_random_uuid(),
  reference          text not null unique default public.gen_short_id('JOB'),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- null = "not sure"
  skill              text check (skill is null or skill in
                       ('hinge_joint', 'fixed_knot_exclusion', 'plain_barbed_wire',
                        'electric_subdivision', 'cattle_sheep_yards', 'boundary_repairs')),
  postcode           text not null check (postcode ~ '^[0-9]{4}$'),
  metres             integer check (metres is null or metres between 1 and 500000),
  -- Same slugs as FENCE_TIMING_OPTIONS in lib/fencing-job.ts.
  timing             text not null check (timing in
                       ('urgent_2_weeks', 'within_1_month', 'within_3_months', 'flexible_planning')),
  farmer_token       text not null unique check (length(farmer_token) between 8 and 48),
  poster_ip          inet,
  user_agent         text,
  -- What the farmer told us afterwards.
  outcome            text check (outcome in ('done', 'not_yet', 'not_going_ahead')),
  outcome_listing_id uuid references public.listings(id) on delete set null,
  outcome_metres     integer check (outcome_metres is null or outcome_metres between 1 and 500000),
  outcome_cost       numeric(12, 2) check (outcome_cost is null or outcome_cost between 1 and 20000000),
  outcome_at         timestamptz,
  -- "Get the mesh and pickets priced", sent to Daryl.
  materials_name     text check (materials_name is null or length(materials_name) <= 80),
  materials_mobile   text check (materials_mobile is null or materials_mobile ~ '^\+614[0-9]{8}$'),
  materials_metres   integer check (materials_metres is null or materials_metres between 1 and 500000),
  materials_asked_at timestamptz,
  materials_sent_at  timestamptz
);

create index if not exists idx_fencing_jobs_created on public.fencing_jobs (created_at desc);
create index if not exists idx_fencing_jobs_ip_recent on public.fencing_jobs (poster_ip, created_at desc);
create index if not exists idx_fencing_jobs_done_by
  on public.fencing_jobs (outcome_listing_id) where outcome = 'done';

comment on table public.fencing_jobs is
  'Service role only. A farmer''s fencing job, its private link, and how it went.';

alter table public.fencing_jobs enable row level security;
revoke all on public.fencing_jobs from anon, authenticated;
grant all on public.fencing_jobs to service_role;

drop trigger if exists fencing_jobs_updated_at on public.fencing_jobs;
create trigger fencing_jobs_updated_at
  before update on public.fencing_jobs
  for each row execute function public.set_updated_at();

create table if not exists public.fencing_job_matches (
  job_id          uuid not null references public.fencing_jobs(id) on delete cascade,
  listing_id      uuid not null references public.listings(id) on delete cascade,
  rank            integer not null check (rank between 1 and 3),
  distance_km     integer,
  token           text not null unique check (length(token) between 8 and 48),
  created_at      timestamptz not null default now(),
  text_tapped_at  timestamptz,
  replied_at      timestamptz,
  reply_kind      text check (reply_kind in ('price', 'call')),
  reply_price     numeric(12, 2) check (reply_price is null or reply_price between 1 and 20000000),
  reply_per       text check (reply_per in ('job', 'metre')),
  reply_call_on   date,
  reply_call_part text check (reply_call_part in ('morning', 'midday', 'afternoon', 'evening')),
  -- The reply came from the same internet connection as the job, so it doesn't
  -- confirm anyone until our team has looked.
  needs_check     boolean not null default false,
  done_at         timestamptz,
  primary key (job_id, listing_id),
  unique (job_id, rank),
  constraint fencing_job_matches_reply_whole check (
    (replied_at is null and reply_kind is null)
    or (replied_at is not null and reply_kind = 'price' and reply_price is not null and reply_per is not null)
    or (replied_at is not null and reply_kind = 'call' and reply_call_on is not null and reply_call_part is not null)
  )
);

create index if not exists idx_fencing_job_matches_listing
  on public.fencing_job_matches (listing_id, created_at desc);

comment on table public.fencing_job_matches is
  'Service role only. The fencers shown to a farmer (three at most), their private link and their answer.';

alter table public.fencing_job_matches enable row level security;
revoke all on public.fencing_job_matches from anon, authenticated;
grant all on public.fencing_job_matches to service_role;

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

  update public.fencing_jobs
     set poster_ip = null, user_agent = null, materials_name = null, materials_mobile = null,
         farmer_token = 'gone-' || id::text
   where created_at < now() - interval '12 months' and farmer_token not like 'gone-%';
  get diagnostics n = row_count;
  return n;
end;
$fn$;
revoke all on function public.purge_old_fencing_jobs() from public, anon, authenticated;
grant execute on function public.purge_old_fencing_jobs() to service_role;
