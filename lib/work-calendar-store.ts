// lib/work-calendar-store.ts
// Reads and writes for the booked or free calendar. The tables come from
// work_calendars.sql; on a database without them a read means "they haven't
// said", never an error page.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTable } from "@/lib/db-errors";
import { isShortToken, newShortToken } from "@/lib/short-token";
import type { WorkCalendar } from "@/lib/work-calendar";

const COLUMNS = "listing_id, booked_days, updated_at";
type Row = WorkCalendar & { listing_id: string };

/** Calendars for these listings, or everyone's when no ids are given. */
export async function calendarsFor(client: SupabaseClient, ids?: readonly string[]): Promise<Map<string, WorkCalendar>> {
  if (ids && ids.length === 0) return new Map();
  let query = client.from("work_calendars").select(COLUMNS).limit(1000);
  if (ids) query = query.in("listing_id", [...ids]);
  const { data, error } = await query;
  if (error && !isMissingTable(error)) console.error("[calendar] read failed:", error.message);
  return new Map(((data ?? []) as Row[]).map((r) => [r.listing_id, { booked_days: r.booked_days ?? [], updated_at: r.updated_at }]));
}

export async function calendarFor(client: SupabaseClient, listingId: string): Promise<WorkCalendar | null> {
  return (await calendarsFor(client, [listingId])).get(listingId) ?? null;
}

/**
 * The private link for a listing, made the first time it's asked for. The caller
 * must already have checked that the listing is this person's.
 */
export async function calendarToken(admin: SupabaseClient, listingId: string): Promise<string | null> {
  const read = async () =>
    (await admin.from("work_calendar_links").select("token").eq("listing_id", listingId).maybeSingle()).data?.token as string | undefined;
  const had = await read();
  if (had) return had;
  const token = newShortToken();
  const { error } = await admin.from("work_calendar_links").insert({ listing_id: listingId, token });
  if (!error) return token;
  // Two taps at once: the other one made it.
  const theirs = await read();
  if (!theirs) console.error("[calendar] link not made:", error.message);
  return theirs ?? null;
}

export type CalendarOwner = { listing_id: string; title: string; slug: string };

/** Whose calendar a link opens. Null when the link is wrong or the profile is down. */
export async function calendarByToken(admin: SupabaseClient, token: string): Promise<CalendarOwner | null> {
  if (!isShortToken(token)) return null;
  const { data } = await admin
    .from("work_calendar_links")
    .select("listing_id, listing:listings(title, slug, status, user_id, data_source)")
    .eq("token", token)
    .maybeSingle();
  const l = (Array.isArray(data?.listing) ? data?.listing[0] : data?.listing) as
    | { title: string; slug: string; status: string; user_id: string | null; data_source: string | null }
    | undefined;
  if (!data || !l) return null;
  const added = l.data_source === "manual" && ["active", "pending_review"].includes(l.status);
  const run = l.status === "active" && (!!l.user_id || (await isConfirmed(admin, data.listing_id)));
  return added || run ? { listing_id: data.listing_id, title: l.title, slug: l.slug } : null;
}

/** They answered a job from the link texted to them, or we said OK. */
async function isConfirmed(admin: SupabaseClient, listingId: string): Promise<boolean> {
  const { data } = await admin.from("confirmed_fencers").select("listing_id").eq("listing_id", listingId).maybeSingle();
  return !!data;
}

/** Marks days booked or free. No days: "still right". */
export async function setWorkDays(admin: SupabaseClient, token: string, days: string[], booked: boolean): Promise<WorkCalendar | null> {
  if (!isShortToken(token)) return null;
  const { data, error } = await admin.rpc("set_work_days", { p_token: token, p_days: days, p_booked: booked });
  if (error) console.error("[calendar] not saved:", error.message);
  const row = (Array.isArray(data) ? data[0] : data) as Row | undefined;
  return !error && row ? { booked_days: row.booked_days ?? [], updated_at: row.updated_at } : null;
}
