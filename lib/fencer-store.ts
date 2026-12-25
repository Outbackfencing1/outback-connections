// lib/fencer-store.ts
// Reads for fencers: the confirmed cards on the public pages, and (server only)
// who to show a farmer who has posted a job. The tables come from
// supabase/migrations/20261222025750_confirmed_fencers.sql and
// 20261222030959_fencing_jobs.sql. On a database without them a read means
// "nobody confirmed yet", never an error page.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAuLandline, parseAuMobile, type AuLandline, type AuMobile } from "@/lib/au-mobile";
import { isMissingTable } from "@/lib/db-errors";
import { outreachMarks } from "@/lib/directory-checks";
import { NEVER_RENEW_STATUSES } from "@/lib/directory-renewal";
import {
  MATCHES_WANTED,
  rankFencers,
  sydneyDate,
  TRAVEL_OPTIONS,
  type ConfirmedFencer,
  type FencerCard,
  type Match,
  type MatchCandidate,
} from "@/lib/fencers";
import { postcodesWithin, roadKm } from "@/lib/postcode-coords";
import { isPracticeMode } from "@/lib/practice-mode";
import { listingHref } from "@/lib/format";
import { landlineFromRawPayloads, mobileFromRawPayloads } from "@/lib/private-contact";
import { SAMPLE_FENCERS } from "@/lib/sample-fencers";
import { publicBusinessContact } from "@/lib/trust";
import { FENCING_WORK, isFencingWork, matchCategories } from "@/lib/work-types";
import { weeksUntilFree } from "@/lib/work-calendar";
import { calendarsFor } from "@/lib/work-calendar-store";

export { isMissingTable };

const CONFIRMED_COLUMNS =
  "listing_id, confirmed_on, confirmed_how, skills, base_postcode, travel_km, public_phone, photo_urls, jobs_done, last_active_on, work_types, about, phone_checked_on, rating_count, rating_total";
const CARD_COLUMNS = `${CONFIRMED_COLUMNS},
  listing:listings!inner(title, slug, postcode, state, status, expires_at, business:businesses(suburb))`;

type Joined = ConfirmedFencer & { listing: unknown };

const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

function toCard(row: Joined): (FencerCard & { live: boolean }) | null {
  const l = first(row.listing) as {
    title: string;
    slug: string;
    postcode: string;
    state: string | null;
    status: string;
    expires_at: string;
    business: { suburb: string | null } | { suburb: string | null }[] | null;
  } | null;
  if (!l) return null;
  const { listing: _listing, ...rest } = row;
  void _listing;
  return {
    ...rest,
    skills: rest.skills ?? [],
    work_types: rest.work_types ?? [],
    photo_urls: rest.photo_urls ?? [],
    title: l.title,
    slug: l.slug,
    postcode: l.postcode,
    state: l.state,
    suburb: first(l.business)?.suburb ?? null,
    live: l.status === "active" && new Date(l.expires_at) > new Date(),
  };
}

/** Does this person do this work? What they told us, or fencing when they only answered a fencing job. */
export const doesWork = (f: Pick<ConfirmedFencer, "work_types" | "skills">, work: string): boolean =>
  f.work_types.length > 0 ? f.work_types.includes(work) : isFencingWork(work) && f.skills.length > 0;

/** Everyone confirmed for a kind of work whose listing is up. Practice mode returns samples. */
export async function confirmedCards(client: SupabaseClient, work: string = FENCING_WORK): Promise<FencerCard[]> {
  if (isPracticeMode()) return SAMPLE_FENCERS.filter((f) => doesWork(f, work));
  const [{ data, error }, calendars] = await Promise.all([
    client.from("confirmed_fencers").select(CARD_COLUMNS).limit(500),
    calendarsFor(client),
  ]);
  if (error) {
    if (!isMissingTable(error)) console.error("[fencers] confirmed list failed:", error.message);
    return [];
  }
  return ((data ?? []) as unknown as Joined[])
    .map(toCard)
    .filter((c): c is FencerCard & { live: boolean } => !!c && c.live && (doesWork(c, work) || (isFencingWork(work) && c.work_types.length === 0)))
    .map((c) => ({ ...c, calendar: calendars.get(c.listing_id) ?? null }));
}

/** One listing's confirmation, or null. */
export async function confirmedFor(client: SupabaseClient, listingId: string): Promise<FencerCard | null> {
  if (isPracticeMode()) return null;
  const { data, error } = await client
    .from("confirmed_fencers")
    .select(CARD_COLUMNS)
    .eq("listing_id", listingId)
    .maybeSingle();
  if (error && !isMissingTable(error)) console.error("[fencers] confirmation lookup failed:", error.message);
  return data ? toCard(data as unknown as Joined) : null;
}

// ------------------------------------------------------------ for a farmer's job

export type JobFencer = MatchCandidate & {
  title: string;
  slug: string;
  /** Their page on the site. */
  href: string;
  suburb: string | null;
  details: ConfirmedFencer | null;
  /** Numbers the business itself put on the site, best first. */
  own_phones: (string | null)[];
};

type Business = { suburb: string | null; claim_status: string | null; claimed_by: string | null; contact_phone: string | null };
type ListingRow = {
  id: string;
  title: string;
  slug: string;
  kind: string;
  postcode: string;
  contact_phone: string | null;
  business_id: string | null;
  data_source: string;
  under_review: boolean | null;
  business: Business | Business[] | null;
};

const daysAgo = (n: number): string => new Date(Date.now() - n * 86_400_000).toISOString();
/** A text isn't "unanswered" until the fencer has had this long. */
const DAYS_TO_ANSWER = 2;

/**
 * Fencers a farmer could be shown: listed now, and not asked us to leave them
 * alone. Needs the service-role client. Null means the lookup failed: treat as
 * "try again", never as "nobody's there".
 */
async function loadFencers(admin: SupabaseClient, where: { near: string; work: string } | { ids: string[] }): Promise<JobFencer[] | null> {
  let listings = admin
    .from("listings")
    .select(
      "id, title, slug, kind, postcode, contact_phone, business_id, data_source, under_review, business:businesses(suburb, claim_status, claimed_by, contact_phone)"
    )
    .in("kind", ["service_offering", "freight"])
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .limit(1000);
  if ("ids" in where) {
    if (where.ids.length === 0) return [];
    listings = listings.in("id", where.ids);
  } else {
    const postcodes = postcodesWithin(where.near, Math.max(...TRAVEL_OPTIONS));
    if (postcodes.length === 0) return [];
    // People who told us they do this, whatever their listing is filed under.
    const [{ data: categories, error }, { data: told, error: toldError }] = await Promise.all([
      admin.from("categories").select("id").in("slug", matchCategories(where.work)),
      admin.from("confirmed_fencers").select("listing_id").contains("work_types", [where.work]).limit(500),
    ]);
    if (error || toldError) {
      console.error("[fencers] category lookup failed:", (error ?? toldError)?.message);
      return null;
    }
    const either = [
      categories?.length ? `category_id.in.(${categories.map((c) => c.id).join(",")})` : null,
      told?.length ? `id.in.(${told.map((c) => c.listing_id).join(",")})` : null,
    ].filter(Boolean);
    if (either.length === 0) return [];
    listings = listings.or(either.join(",")).is("canonical_listing_id", null).in("postcode", postcodes);
  }

  const [rows, confirmed, stopped, marks, quiet, calendars] = await Promise.all([
    listings,
    admin.from("confirmed_fencers").select(CONFIRMED_COLUMNS).limit(1000),
    admin.from("fencer_private").select("listing_id").not("stopped_at", "is", null).limit(1000),
    // Asked us to leave them alone (on any site we found them), or marked invalid.
    outreachMarks(admin),
    admin
      .from("fencing_job_matches")
      .select("listing_id")
      .is("replied_at", null)
      .gte("text_tapped_at", daysAgo(60))
      .lt("text_tapped_at", daysAgo(DAYS_TO_ANSWER))
      .limit(5000),
    calendarsFor(admin),
  ]);
  const failed = rows.error ?? confirmed.error ?? stopped.error ?? quiet.error;
  if (failed || !marks) {
    console.error("[fencers] job lookup failed:", failed?.message ?? "do-not-contact list");
    return null;
  }

  const details = new Map((confirmed.data ?? []).map((c) => [c.listing_id as string, c as unknown as ConfirmedFencer]));
  const leaveListing = new Set((stopped.data ?? []).map((s) => s.listing_id as string));
  const leaveBusiness = (id: string | null) => !!id && NEVER_RENEW_STATUSES.includes(marks.get(id) ?? "");
  const today = sydneyDate();
  const unanswered = new Map<string, number>();
  for (const q of quiet.data ?? []) unanswered.set(q.listing_id, (unanswered.get(q.listing_id) ?? 0) + 1);

  return ((rows.data ?? []) as unknown as ListingRow[])
    .filter((l) => !l.under_review && !leaveListing.has(l.id) && !leaveBusiness(l.business_id))
    .map((l) => {
      const d = details.get(l.id) ?? null;
      const business = first(l.business);
      const owner = publicBusinessContact(business);
      const byOwner = l.data_source === "manual" || l.data_source === "claimed" || owner.ownerControlled;
      return {
        listing_id: l.id,
        title: l.title,
        slug: l.slug,
        href: listingHref(l.kind, l.slug),
        suburb: business?.suburb ?? null,
        details: d,
        confirmed: !!d,
        skills: d?.skills ?? [],
        work_types: d?.work_types ?? [],
        base_postcode: d?.base_postcode ?? l.postcode,
        travel_km: d?.travel_km ?? null,
        jobs_done: d?.jobs_done ?? 0,
        last_active_on: d?.last_active_on ?? null,
        unanswered: unanswered.get(l.id) ?? 0,
        free_in_weeks: weeksUntilFree(calendars.get(l.id), today),
        own_phones: [d?.public_phone ?? null, byOwner ? l.contact_phone : null, owner.phone],
      };
    });
}

/** `landline` only when there's no mobile. Same rule: private, except to the farmer who posted. */
export type Reachable = JobFencer & { mobile: AuMobile | null; landline: AuLandline | null };

/**
 * Adds the number a farmer texts, or rings when it's a landline. For most people
 * that's the one found with their public listing, which stays private everywhere else: it may only
 * reach the farmer who posted the job, for the fencers picked for that job
 * (AGENTS.md rule 2).
 */
async function withMobiles(admin: SupabaseClient, fencers: readonly JobFencer[]): Promise<Reachable[] | null> {
  if (fencers.length === 0) return [];
  const { data, error } = await admin
    .from("listing_sources")
    .select("listing_id, raw_payload")
    .in("listing_id", fencers.map((f) => f.listing_id))
    .limit(1000);
  if (error) {
    console.error("[fencers] contact lookup failed:", error.message);
    return null;
  }
  const payloads = new Map<string, unknown[]>();
  for (const s of data ?? []) payloads.set(s.listing_id, [...(payloads.get(s.listing_id) ?? []), s.raw_payload]);
  return fencers.map((f) => {
    const own = f.own_phones.map(parseAuMobile).find((m) => m !== null) ?? null;
    const found = payloads.get(f.listing_id) ?? [];
    const mobile = own ?? mobileFromRawPayloads(found);
    const landline = mobile ? null : f.own_phones.map(parseAuLandline).find((p) => p !== null) ?? landlineFromRawPayloads(found);
    return { ...f, mobile, landline };
  });
}

/** How a farmer who posts a job can reach this one. Never says the number. */
export async function howToReach(admin: SupabaseClient, listingId: string): Promise<"text" | "call" | null> {
  const found = (await pickedFencers(admin, [listingId]))?.[0];
  return found?.mobile ? "text" : found?.landline ? "call" : null;
}

/**
 * The best three for a job who can be reached: mobiles first, because the text is
 * written for them, then anyone with only a landline. `wanted` is the one whose
 * page the farmer came from: they asked for that one, so that one is first. Null:
 * the lookup failed.
 */
export async function bestThree(
  admin: SupabaseClient,
  job: { work?: string; skill: string | null; postcode: string },
  today: string,
  wanted: string | null = null
): Promise<Match<Reachable>[] | null> {
  const [near, asked] = await Promise.all([
    loadFencers(admin, { near: job.postcode, work: job.work ?? FENCING_WORK }),
    wanted ? pickedFencers(admin, [wanted]) : Promise.resolve([]),
  ]);
  if (!near) return null;
  const chosen: Match<Reachable>[] = [];
  const toRing: Match<Reachable>[] = [];
  const used = new Set<string>();
  const first = asked?.[0];
  const firstNumber = first && (first.mobile ?? first.landline);
  if (first && firstNumber) {
    chosen.push({ fencer: first, distance_km: roadKm(first.base_postcode, job.postcode) });
    used.add(firstNumber.national);
  }
  const ranked = rankFencers(job, near.filter((f) => f.listing_id !== wanted), today);
  // A few at a time, so we only open the private numbers we need.
  for (let i = 0; i < ranked.length && chosen.length < MATCHES_WANTED; i += 12) {
    const some = ranked.slice(i, i + 12);
    const reachable = await withMobiles(admin, some.map((m) => m.fencer));
    if (!reachable) return null;
    reachable.forEach((fencer, n) => {
      const number = fencer.mobile ?? fencer.landline;
      if (!number || used.has(number.national)) return;
      const match = { fencer, distance_km: some[n].distance_km };
      if (!fencer.mobile) toRing.push(match);
      else if (chosen.length < MATCHES_WANTED) {
        used.add(number.national);
        chosen.push(match);
      }
    });
  }
  for (const m of toRing) {
    if (chosen.length >= MATCHES_WANTED) break;
    if (used.has(m.fencer.landline!.national)) continue;
    used.add(m.fencer.landline!.national);
    chosen.push(m);
  }
  return chosen;
}

/** The fencers already picked for a job. Anyone who has since left is missing. */
export async function pickedFencers(admin: SupabaseClient, ids: string[]): Promise<Reachable[] | null> {
  const found = await loadFencers(admin, { ids });
  return found && withMobiles(admin, found);
}

/** The listing nearby that already uses this mobile, so nobody is on the site twice. */
export async function listingWithMobile(admin: SupabaseClient, postcode: string, mobile: AuMobile, work: readonly string[] = [FENCING_WORK]): Promise<string | null> {
  const lists = await Promise.all(work.map((w) => loadFencers(admin, { near: postcode, work: w })));
  const all = [...new Map(lists.flatMap((l) => l ?? []).map((f) => [f.listing_id, f])).values()];
  for (let i = 0; i < all.length; i += 100) {
    const some = await withMobiles(admin, all.slice(i, i + 100));
    const same = some?.find((f) => f.mobile?.national === mobile.national);
    if (same) return same.listing_id;
  }
  return null;
}
