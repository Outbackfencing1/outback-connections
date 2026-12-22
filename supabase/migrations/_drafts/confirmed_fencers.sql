-- ============================================================
-- DRAFT: NOT APPLIED. Confirmed fencers
-- ============================================================
-- Kept in _drafts/ so it is not part of the apply chain. To apply: Josh says
-- yes, the file moves up one folder with a timestamp, and it runs once.
-- Apply BEFORE fencing_jobs.sql.
--
-- A fencer is confirmed when they answer a farmer's job from their own private
-- link, or add themselves. Nobody here rings them, and there is no password.
--
-- 1. confirmed_fencers  PUBLIC READ. What the fencer told us: kinds of fencing,
--    where they work, photos we have looked at, and their number ONLY if they
--    ticked to show it.
-- 2. fencer_private     SERVICE ROLE ONLY. When they asked for no more jobs,
--    and what a self-added fencer told us while they wait for our OK.
-- 3. fencer_photos      SERVICE ROLE ONLY. Every photo sent in. A person looks
--    at each one before it goes on the site.
--
-- Nothing scraped is copied here, and an import must never write to it.
--
-- Rollback: drop table public.fencer_photos; drop table public.fencer_private;
--   drop table public.confirmed_fencers;
-- ============================================================

create table if not exists public.confirmed_fencers (
  listing_id     uuid primary key references public.listings(id) on delete cascade,
  confirmed_on   date not null,
  confirmed_how  text not null check (confirmed_how in ('job_reply', 'self_added')),
  -- Empty when they answered a "not sure" job and told us nothing more.
  skills         text[] not null default '{}',
  base_postcode  text not null check (base_postcode ~ '^[0-9]{4}$'),
  -- null = they haven't said
  travel_km      integer check (travel_km is null or travel_km between 10 and 1000),
  public_phone   text check (public_phone is null or length(public_phone) between 6 and 20),
  photo_urls     text[] not null default '{}',
  -- Jobs a farmer told us this fencer finished.
  jobs_done      integer not null default 0 check (jobs_done >= 0),
  last_active_on date not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- Same slugs as FENCE_TYPE_OPTIONS in lib/fencing-job.ts.
  constraint confirmed_fencers_skills_known check (
    cardinality(skills) <= 6
    and skills <@ array['hinge_joint', 'fixed_knot_exclusion', 'plain_barbed_wire',
                        'electric_subdivision', 'cattle_sheep_yards', 'boundary_repairs']::text[]
  ),
  constraint confirmed_fencers_photo_limit check (cardinality(photo_urls) <= 6)
);

comment on table public.confirmed_fencers is
  'Public. A fencer who answered a farmer''s job or added themselves, with what they told us. public_phone only when they ticked to show it.';

alter table public.confirmed_fencers enable row level security;

drop policy if exists "Anyone reads confirmed fencers" on public.confirmed_fencers;
create policy "Anyone reads confirmed fencers"
  on public.confirmed_fencers for select to anon, authenticated
  using (true);

revoke all on public.confirmed_fencers from anon, authenticated;
grant select on public.confirmed_fencers to anon, authenticated;
grant all on public.confirmed_fencers to service_role;

drop trigger if exists confirmed_fencers_updated_at on public.confirmed_fencers;
create trigger confirmed_fencers_updated_at
  before update on public.confirmed_fencers
  for each row execute function public.set_updated_at();

create table if not exists public.fencer_private (
  listing_id  uuid primary key references public.listings(id) on delete cascade,
  -- They asked not to be shown to farmers posting jobs.
  stopped_at  timestamptz,
  -- What someone who added themselves told us, until our team says OK. Then null.
  waiting     jsonb,
  added_ip    inet,
  user_agent  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_fencer_private_ip_recent on public.fencer_private (added_ip, created_at desc);
create index if not exists idx_fencer_private_waiting on public.fencer_private (created_at) where waiting is not null;

comment on table public.fencer_private is
  'Service role only. A fencer''s "no more jobs", and where a self-added entry came from. Never public.';

alter table public.fencer_private enable row level security;
revoke all on public.fencer_private from anon, authenticated;
grant all on public.fencer_private to service_role;

drop trigger if exists fencer_private_updated_at on public.fencer_private;
create trigger fencer_private_updated_at
  before update on public.fencer_private
  for each row execute function public.set_updated_at();

create table if not exists public.fencer_photos (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references public.listings(id) on delete cascade,
  path        text not null unique,
  url         text not null,
  status      text not null default 'waiting' check (status in ('waiting', 'shown', 'removed')),
  created_at  timestamptz not null default now()
);

create index if not exists idx_fencer_photos_waiting on public.fencer_photos (created_at) where status = 'waiting';
create index if not exists idx_fencer_photos_listing on public.fencer_photos (listing_id, created_at desc);

comment on table public.fencer_photos is
  'Service role only. Photos fencers sent us. Only the ones we have looked at are copied to confirmed_fencers.photo_urls.';

alter table public.fencer_photos enable row level security;
revoke all on public.fencer_photos from anon, authenticated;
grant all on public.fencer_photos to service_role;
