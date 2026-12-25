-- ============================================================
-- Results from our own Google ads
-- ============================================================
-- NOT applied yet: waiting on Josh. Safe either way round with the code, which
-- logs a failed save and carries on.
--
-- ad_results   one row when someone who tapped a Google ad, and said we could
--              tell Google, posts a job, asks for a quote or adds themselves.
--              The click ID, the kind and the time. Never who they are or
--              which job it was. SERVICE ROLE ONLY. Google takes a result up to
--              90 days after the click; the nightly purge clears rows at 180.
-- sent_at      set once the row has been passed to Google Ads.
--
-- Also files the privacy notice of 26 Dec 2026 in policy_versions.
--
-- Rollback: drop table public.ad_results;
--   Leave the policy_versions row once a listing points at it.
-- ============================================================

create table if not exists public.ad_results (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  kind        text not null check (kind in ('job', 'quote', 'worker')),
  click_param text not null check (click_param in ('gclid', 'gbraid', 'wbraid')),
  click_id    text not null check (length(click_id) between 10 and 500 and click_id ~ '^[A-Za-z0-9_-]+$'),
  clicked_at  timestamptz not null,
  sent_at     timestamptz,
  constraint ad_results_one_per_click unique (kind, click_id)
);
comment on table public.ad_results is
  'A Google ad click that led to a job, quote request or worker profile, with the visitor''s OK. No personal details.';
alter table public.ad_results enable row level security;
revoke all on public.ad_results from anon, authenticated;
grant all on public.ad_results to service_role;

-- New listings are pinned to the notice that was live when they were posted.
insert into public.policy_versions (version, kind, source_path)
select 'v4-2026-12-26-ad-results-draft', 'privacy', 'app/privacy/page.tsx'
 where not exists (select 1 from public.policy_versions where version = 'v4-2026-12-26-ad-results-draft');
