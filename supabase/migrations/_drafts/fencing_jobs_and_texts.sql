-- ============================================================
-- DRAFT: NOT APPLIED. Fencing jobs, matches and the text log
-- ============================================================
-- Kept in _drafts/ so it is not part of the apply chain. Needs
-- confirmed_fencers.sql first.
--
-- A farmer posts a fencing job with a postcode and a mobile, proves the mobile
-- with a texted code (no account, no password), and up to three confirmed
-- fencers are told. Everything here is a farmer's personal detail given with
-- consent, so every table is SERVICE ROLE ONLY: no anon or signed-in access.
-- Staff see it through server pages that check getStaffAccess().
--
-- Kept 12 months, then purge_old_fencing_jobs() blanks the mobile, the free
-- text, the IP and the text log, and keeps only the numbers (postcode, metres,
-- cost). A job whose code was never entered goes after 7 days.
--
-- Rollback: drop function public.purge_old_fencing_jobs();
--   drop function public.check_fencing_job_code(uuid, text);
--   drop table public.sms_log; drop table public.fencing_job_matches;
--   drop table public.fencing_jobs;
-- ============================================================

create table if not exists public.fencing_jobs (
  id                uuid primary key default gen_random_uuid(),
  reference         text not null unique default public.gen_short_id('JOB'),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- null = "not sure"
  skill             text check (skill is null or skill in
                      ('hinge_joint', 'fixed_knot_exclusion', 'plain_barbed_wire',
                       'electric_subdivision', 'cattle_sheep_yards', 'boundary_repairs')),
  details           text check (details is null or length(details) <= 500),
  postcode          text not null check (postcode ~ '^[0-9]{4}$'),
  -- null only after the 12-month purge
  mobile            text check (mobile is null or mobile ~ '^\+614[0-9]{8}$'),
  consent_at        timestamptz not null default now(),
  consent_ip        inet,
  user_agent        text,
  status            text not null default 'awaiting_code'
                      check (status in ('awaiting_code', 'verified', 'matched', 'needs_help', 'closed')),
  code_hash         text,
  code_expires_at   timestamptz,
  code_attempts     integer not null default 0,
  code_sends        integer not null default 0,
  verified_at       timestamptz,
  matched_at        timestamptz,
  alert_sent_at     timestamptz,
  followup_token    text not null unique check (length(followup_token) between 8 and 40),
  followup_sent_at  timestamptz,
  outcome           text check (outcome in ('done', 'not_yet', 'not_going_ahead')),
  outcome_metres    integer check (outcome_metres is null or outcome_metres between 1 and 500000),
  outcome_cost      numeric(12, 2) check (outcome_cost is null or outcome_cost between 1 and 20000000),
  outcome_at        timestamptz
);

create index if not exists idx_fencing_jobs_created on public.fencing_jobs (created_at desc);
create index if not exists idx_fencing_jobs_mobile_recent on public.fencing_jobs (mobile, created_at desc);
create index if not exists idx_fencing_jobs_ip_recent on public.fencing_jobs (consent_ip, created_at desc);
create index if not exists idx_fencing_jobs_followup_due
  on public.fencing_jobs (matched_at)
  where status = 'matched' and followup_sent_at is null and outcome is null;

comment on table public.fencing_jobs is
  'Service role only. A farmer''s fencing job: personal details given with consent for up to three confirmed fencers.';

alter table public.fencing_jobs enable row level security;
revoke all on public.fencing_jobs from anon, authenticated;
grant all on public.fencing_jobs to service_role;

drop trigger if exists fencing_jobs_updated_at on public.fencing_jobs;
create trigger fencing_jobs_updated_at
  before update on public.fencing_jobs
  for each row execute function public.set_updated_at();

create table if not exists public.fencing_job_matches (
  job_id        uuid not null references public.fencing_jobs(id) on delete cascade,
  listing_id    uuid not null references public.listings(id) on delete cascade,
  rank          integer not null check (rank between 1 and 3),
  distance_km   integer,
  text_status   text,
  created_at    timestamptz not null default now(),
  primary key (job_id, listing_id),
  unique (job_id, rank)
);

create index if not exists idx_fencing_job_matches_listing
  on public.fencing_job_matches (listing_id, created_at desc);

comment on table public.fencing_job_matches is
  'Service role only. Which confirmed fencers were told about a job (three at most).';

alter table public.fencing_job_matches enable row level security;
revoke all on public.fencing_job_matches from anon, authenticated;
grant all on public.fencing_job_matches to service_role;

create table if not exists public.sms_log (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  kind          text not null check (kind in ('code', 'job_to_fencer', 'followup')),
  to_mobile     text,
  -- The code is never stored: code texts are logged with it masked.
  body          text,
  status        text not null check (status in ('off', 'blocked_not_test', 'blocked_cap', 'sent', 'failed')),
  provider_id   text,
  error         text,
  job_id        uuid references public.fencing_jobs(id) on delete cascade,
  listing_id    uuid references public.listings(id) on delete set null
);

create index if not exists idx_sms_log_created on public.sms_log (created_at desc);

comment on table public.sms_log is
  'Service role only. Every text we sent or held back, and why. Codes are masked.';

alter table public.sms_log enable row level security;
revoke all on public.sms_log from anon, authenticated;
grant all on public.sms_log to service_role;

-- One guess at a time, five wrong guesses per code. The row lock stops a burst
-- of parallel guesses from getting more than five.
create or replace function public.check_fencing_job_code(p_job_id uuid, p_code_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  j public.fencing_jobs%rowtype;
begin
  select * into j from public.fencing_jobs where id = p_job_id for update;
  if not found then return 'gone'; end if;
  if j.status <> 'awaiting_code' then return 'used'; end if;
  if j.code_hash is null or j.code_expires_at is null or j.code_expires_at < now() then
    return 'expired';
  end if;
  if j.code_attempts >= 5 then return 'locked'; end if;

  if j.code_hash = p_code_hash then
    update public.fencing_jobs
       set status = 'verified', verified_at = now(), code_hash = null, code_expires_at = null
     where id = p_job_id;
    return 'ok';
  end if;

  update public.fencing_jobs set code_attempts = code_attempts + 1 where id = p_job_id;
  return 'wrong';
end;
$fn$;
revoke all on function public.check_fencing_job_code(uuid, text) from public, anon, authenticated;
grant execute on function public.check_fencing_job_code(uuid, text) to service_role;

create or replace function public.purge_old_fencing_jobs()
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  n integer;
  m integer;
begin
  delete from public.fencing_jobs
   where status = 'awaiting_code' and created_at < now() - interval '7 days';
  get diagnostics n = row_count;

  delete from public.sms_log where created_at < now() - interval '12 months';

  update public.fencing_jobs
     set mobile = null, details = null, consent_ip = null, user_agent = null, status = 'closed'
   where created_at < now() - interval '12 months'
     and (mobile is not null or details is not null or consent_ip is not null or user_agent is not null);
  get diagnostics m = row_count;
  return n + m;
end;
$fn$;
revoke all on function public.purge_old_fencing_jobs() from public, anon, authenticated;
grant execute on function public.purge_old_fencing_jobs() to service_role;
