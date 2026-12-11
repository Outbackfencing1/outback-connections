-- ============================================================
-- Migration: 20261122121000_regional_guide_sponsorships.sql
-- ============================================================
-- First production slice of regional guide sponsorships:
-- 1. Private sponsor_campaigns + sponsor_campaign_events tables (strict RLS;
--    fees, drafts, vendor contacts, actor IDs and ledger stay staff/service_role only).
-- 2. Public SECURITY DEFINER RPC get_active_guide_sponsor(p_placement_slug)
--    returning ONLY one approved, status='live', Australia/Sydney in-window
--    public advertisement projection with a validated https/http destination URL.
-- ============================================================

create table if not exists public.sponsor_campaigns (
  id                   uuid primary key default gen_random_uuid(),
  placement_slug       text not null,
  district_label       text not null,
  vendor_name          text not null check (char_length(vendor_name) between 2 and 70),
  vendor_category      text not null,
  vendor_contact_name  text,
  vendor_contact_email text,
  vendor_contact_phone text,
  distribution_outlet  text,
  headline             text not null check (char_length(headline) between 4 and 85),
  offer_copy           text not null check (char_length(offer_copy) between 10 and 240),
  offer_code           text check (offer_code is null or char_length(offer_code) <= 32),
  destination_url      text not null check (destination_url ~* '^https?://[^[:space:]]+'),
  terms_note           text check (terms_note is null or char_length(terms_note) <= 180),
  start_date           date not null,
  end_date             date not null,
  fee_ex_gst_cents     integer not null check (fee_ex_gst_cents >= 0),
  status               text not null default 'draft'
                         check (status in ('draft', 'in_review', 'approved', 'live', 'paused', 'ended')),
  booking_stage        text not null default 'quote_sent'
                         check (booking_stage in (
                           'quote_sent', 'booking_signed', 'cash_received',
                           'placement_delivered', 'credit_due', 'renewal_paid'
                         )),
  is_house_ad          boolean not null default false,
  creative_version     integer not null default 1 check (creative_version >= 1),
  approved_by          uuid references auth.users(id) on delete set null,
  approved_at          timestamptz,
  paused_at            timestamptz,
  ended_at             timestamptz,
  reported_views       integer check (reported_views is null or reported_views >= 0),
  reported_visits      integer check (reported_visits is null or reported_visits >= 0),
  reported_enquiries   integer check (reported_enquiries is null or reported_enquiries >= 0),
  renewal_decision     text not null default 'undecided'
                         check (renewal_decision in ('undecided', 'renew', 'decline')),
  internal_notes       text,
  created_by           uuid references auth.users(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint sponsor_campaigns_dates_valid check (end_date >= start_date)
);

create index if not exists idx_sponsor_campaigns_slot_dates
  on public.sponsor_campaigns (placement_slug, status, start_date, end_date);

comment on table public.sponsor_campaigns is
  'Private sponsor campaign bookings and delivery ledger. Never directly readable by anon or members.';

create table if not exists public.sponsor_campaign_events (
  id               uuid primary key default gen_random_uuid(),
  campaign_id      uuid not null references public.sponsor_campaigns(id) on delete cascade,
  actor_user_id    uuid references auth.users(id) on delete set null,
  action           text not null,
  creative_version integer not null,
  detail           text,
  created_at       timestamptz not null default now()
);

create index if not exists idx_sponsor_campaign_events_campaign
  on public.sponsor_campaign_events (campaign_id, created_at desc);

alter table public.sponsor_campaigns enable row level security;
alter table public.sponsor_campaign_events enable row level security;

revoke all on table public.sponsor_campaigns from public, anon, authenticated;
revoke all on table public.sponsor_campaign_events from public, anon, authenticated;

grant all on table public.sponsor_campaigns to service_role;
grant all on table public.sponsor_campaign_events to service_role;
grant select on table public.sponsor_campaigns to authenticated;
grant select on table public.sponsor_campaign_events to authenticated;

drop policy if exists "Service role manages sponsor_campaigns" on public.sponsor_campaigns;
create policy "Service role manages sponsor_campaigns"
  on public.sponsor_campaigns for all to service_role
  using (true) with check (true);

drop policy if exists "Staff read sponsor_campaigns" on public.sponsor_campaigns;
create policy "Staff read sponsor_campaigns"
  on public.sponsor_campaigns for select to authenticated
  using (public.current_user_is_staff());

drop policy if exists "Service role manages sponsor_campaign_events" on public.sponsor_campaign_events;
create policy "Service role manages sponsor_campaign_events"
  on public.sponsor_campaign_events for all to service_role
  using (true) with check (true);

drop policy if exists "Staff read sponsor_campaign_events" on public.sponsor_campaign_events;
create policy "Staff read sponsor_campaign_events"
  on public.sponsor_campaign_events for select to authenticated
  using (public.current_user_is_staff());

-- Strictly scoped public reader returning ONLY explicit public creative fields
-- when live, approved, and inside Australia/Sydney delivery dates.
create or replace function public.get_active_guide_sponsor(
  p_placement_slug text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  select jsonb_build_object(
    'id', sc.id,
    'vendor_name', sc.vendor_name,
    'vendor_category', sc.vendor_category,
    'headline', sc.headline,
    'offer_copy', sc.offer_copy,
    'offer_code', sc.offer_code,
    'destination_url', sc.destination_url,
    'terms_note', sc.terms_note,
    'end_date', to_char(sc.end_date, 'YYYY-MM-DD'),
    'is_house_ad', sc.is_house_ad
  )
  from public.sponsor_campaigns sc
  where sc.placement_slug = p_placement_slug
    and sc.status = 'live'
    and sc.approved_at is not null
    and sc.approved_by is not null
    and sc.destination_url ~* '^https?://[^[:space:]]+'
    and (timezone('Australia/Sydney', now()))::date between sc.start_date and sc.end_date
  order by sc.approved_at desc, sc.updated_at desc
  limit 1;
$fn$;

revoke all on function public.get_active_guide_sponsor(text) from public;
grant execute on function public.get_active_guide_sponsor(text) to anon, authenticated, service_role;
