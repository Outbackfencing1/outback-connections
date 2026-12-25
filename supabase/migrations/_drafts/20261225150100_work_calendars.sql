-- ============================================================
-- A booked or free calendar for people who run their own profile
-- ============================================================
-- DRAFT: not applied. Needs Josh's OK.
--
-- work_calendars       which days someone is booked, and when they last said so.
--                      Public to read: it's what farmers see. No row means they
--                      haven't said, and the site says nothing about it.
-- work_calendar_links  the private link that opens their calendar with no
--                      sign-in (/c/<token>). SERVICE ROLE ONLY. A link can
--                      change the calendar and nothing else.
-- set_work_days()      marks days booked or free in one step, so two quick taps
--                      can't undo each other. Service role only.
--
-- Changes nothing that is already there.
--
-- Rollback: drop function public.set_work_days(text, date[], boolean);
--   drop table public.work_calendar_links; drop table public.work_calendars;
-- ============================================================

create table if not exists public.work_calendars (
  listing_id  uuid primary key references public.listings(id) on delete cascade,
  booked_days date[] not null default '{}' check (cardinality(booked_days) <= 500),
  updated_at  timestamptz not null default now()
);
comment on table public.work_calendars is
  'Public. Days a contractor says they are booked, and when they last said so.';
alter table public.work_calendars enable row level security;
revoke all on public.work_calendars from anon, authenticated;
grant select on public.work_calendars to anon, authenticated;
grant all on public.work_calendars to service_role;
drop policy if exists "Anyone reads work calendars" on public.work_calendars;
create policy "Anyone reads work calendars" on public.work_calendars
  for select to anon, authenticated using (true);

create table if not exists public.work_calendar_links (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  token      text not null unique check (length(token) between 8 and 48),
  created_at timestamptz not null default now()
);
comment on table public.work_calendar_links is
  'Service role only. The private link that opens a contractor''s calendar without signing in.';
alter table public.work_calendar_links enable row level security;
revoke all on public.work_calendar_links from anon, authenticated;
grant all on public.work_calendar_links to service_role;

-- No days = "still right": only the date moves. Days outside the next 200, or
-- more than 14 at once, are refused. Days that have passed are cleared out.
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
   where k.token = p_token and l.status = 'active' and l.user_id is not null;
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
