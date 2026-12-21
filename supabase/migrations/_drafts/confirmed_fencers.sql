-- ============================================================
-- DRAFT: NOT APPLIED. Confirmed fencers (staff rang them)
-- ============================================================
-- Kept in _drafts/ so it is not part of the apply chain. To apply: Josh says
-- yes, the file moves up one folder with a timestamp, and it runs once.
-- Apply BEFORE fencing_jobs_and_texts.sql.
--
-- Ali rings a fencer and ticks what they said. The fencer needs no account.
-- Two tables, split by who may read them:
--
-- 1. confirmed_fencers  PUBLIC READ. What the fencer agreed to show on the
--    site: kinds of fencing, how far they travel, photos they gave us, and
--    their number ONLY if they said yes to showing it.
-- 2. fencer_private     SERVICE ROLE ONLY. The mobile for job texts, when and
--    to whom they said yes, when they said stop, and staff notes.
--
-- Scraped phone numbers are not copied here by this file. A number gets in
-- only when staff save it after the fencer says yes on the phone.
--
-- Rollback: drop table public.fencer_private; drop table public.confirmed_fencers;
-- ============================================================

create table if not exists public.confirmed_fencers (
  listing_id     uuid primary key references public.listings(id) on delete cascade,
  confirmed_on   date not null,
  skills         text[] not null,
  base_postcode  text not null check (base_postcode ~ '^[0-9]{4}$'),
  travel_km      integer not null check (travel_km between 10 and 1000),
  taking_work    boolean not null default true,
  booked_until   date,
  public_phone   text check (public_phone is null or length(public_phone) between 6 and 20),
  photo_urls     text[] not null default '{}',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- Same slugs as FENCE_TYPE_OPTIONS in lib/fencing-job.ts.
  constraint confirmed_fencers_skills_known check (
    cardinality(skills) between 1 and 6
    and skills <@ array['hinge_joint', 'fixed_knot_exclusion', 'plain_barbed_wire',
                        'electric_subdivision', 'cattle_sheep_yards', 'boundary_repairs']::text[]
  ),
  constraint confirmed_fencers_photo_limit check (cardinality(photo_urls) <= 6)
);

comment on table public.confirmed_fencers is
  'Public. A fencer our staff rang, with what they agreed to show. public_phone only when they said yes to showing it.';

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
  listing_id        uuid primary key references public.listings(id) on delete cascade,
  text_mobile       text check (text_mobile is null or text_mobile ~ '^\+614[0-9]{8}$'),
  text_consent_at   timestamptz,
  text_consent_by   uuid references auth.users(id) on delete set null,
  text_stopped_at   timestamptz,
  stop_token        text not null unique check (length(stop_token) between 8 and 40),
  confirmed_by      uuid references auth.users(id) on delete set null,
  notes             text check (notes is null or length(notes) <= 2000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- A yes to texts means nothing without the number it was given for.
  constraint fencer_private_consent_has_mobile check (text_consent_at is null or text_mobile is not null)
);

comment on table public.fencer_private is
  'Service role only. The mobile a fencer gave us for job texts, their yes, and their stop. Never public.';

alter table public.fencer_private enable row level security;
revoke all on public.fencer_private from anon, authenticated;
grant all on public.fencer_private to service_role;

drop trigger if exists fencer_private_updated_at on public.fencer_private;
create trigger fencer_private_updated_at
  before update on public.fencer_private
  for each row execute function public.set_updated_at();
