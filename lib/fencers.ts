// lib/fencers.ts
// Fencers: the shared words, who suits a job, and the order of the list. Pure,
// so the same rules run on the listings page, the job page and in tests.
import { FENCE_TYPE_OPTIONS, type FenceTypeSlug } from "@/lib/fencing-job";
import { roadKm } from "@/lib/postcode-coords";
import { isFencingWork } from "@/lib/work-types";
import { weeksUntilFree, type WorkCalendar } from "@/lib/work-calendar";

export const FENCING_CATEGORY = "fencing-contractor";

/** Short plain names for the kinds of fencing in FENCE_TYPE_OPTIONS. */
const SKILL_LABELS: Record<FenceTypeSlug, string> = {
  hinge_joint: "Stock fences (hinge joint)",
  fixed_knot_exclusion: "Exclusion fences (fixed knot)",
  plain_barbed_wire: "Plain and barbed wire",
  electric_subdivision: "Electric fences",
  cattle_sheep_yards: "Yards and gates",
  boundary_repairs: "Repairs and clearing",
};

export const SKILL_OPTIONS = FENCE_TYPE_OPTIONS.map((o) => ({
  slug: o.slug,
  label: SKILL_LABELS[o.slug],
}));

export function isSkill(v: unknown): v is FenceTypeSlug {
  return typeof v === "string" && Object.hasOwn(SKILL_LABELS, v);
}

export function skillLabel(slug: string | null | undefined): string {
  return isSkill(slug) ? SKILL_LABELS[slug] : "Fencing";
}

/** How far a fencer can say they travel. */
export const TRAVEL_OPTIONS = [50, 100, 150, 200, 300] as const;

export type ConfirmedFencer = {
  listing_id: string;
  /** YYYY-MM-DD, the day they first answered a job here or were added. */
  confirmed_on: string;
  confirmed_how: "job_reply" | "self_added";
  /** Empty when they haven't told us. */
  skills: string[];
  base_postcode: string;
  /** Null when they haven't told us. */
  travel_km: number | null;
  /** Only set when they ticked to show it. */
  public_phone: string | null;
  photo_urls: string[];
  /** Jobs a farmer told us they finished. */
  jobs_done: number;
  /** Every kind of work they told us they do (lib/work-types.ts). Empty: just the listing's own. */
  work_types: string[];
  /** Their own words: tickets, gear, experience. */
  about: string | null;
  /** YYYY-MM-DD, when they typed in a code we texted to their mobile. */
  phone_checked_on: string | null;
  /** Ratings from farmers whose job they answered. */
  rating_count: number;
  rating_total: number;
  /** YYYY-MM-DD, the last time they did something here. */
  last_active_on: string;
};

/** A confirmed fencer with the listing fields a card needs. */
export type FencerCard = ConfirmedFencer & {
  title: string;
  slug: string;
  suburb: string | null;
  postcode: string;
  state: string | null;
  /** Booked and free days, when they keep a calendar. */
  calendar?: WorkCalendar | null;
  /** Made-up example shown on draft previews only. */
  sample?: boolean;
};

/** Today's date in Orange, whatever timezone the server is in. */
export function sydneyDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** "3 December 2026" from YYYY-MM-DD, without timezone drift. */
export function plainDate(ymd: string): string {
  const d = new Date(`${ymd.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

export const confirmedLine = (f: Pick<ConfirmedFencer, "confirmed_on">): string =>
  `✓ Confirmed by the owner, ${plainDate(f.confirmed_on)}`;

/** "3 finished jobs, confirmed by the farmers", or null when there are none. */
export function jobsDoneLine(n: number): string | null {
  if (n < 1) return null;
  return n === 1 ? "1 finished job, confirmed by the farmer" : `${n} finished jobs, confirmed by the farmers`;
}

/** "4.7 out of 5 from 3 farmers", or null with no ratings. */
export function ratingLine(f: { rating_count: number; rating_total: number }): string | null {
  if (!f.rating_count) return null;
  const average = Math.round((f.rating_total / f.rating_count) * 10) / 10;
  return `${average} out of 5 from ${f.rating_count} farmer${f.rating_count === 1 ? "" : "s"}`;
}

// ------------------------------------------------------------------ who's first

/** If a fencer hasn't said how far they go, assume about two hours' drive. */
export const USUAL_TRAVEL_KM = 150;
const JOB_KM = 10;
const MOST_JOBS_COUNTED = 5;
const ACTIVE_DAYS = 60;
const ACTIVE_KM = 10;
const QUIET_KM = 15;
const MOST_QUIET_COUNTED = 3;
const FREE_SOON_WEEKS = 2;
const FREE_SOON_KM = 20;
const BOOKED_WEEKS = 8;
const BOOKED_KM = 40;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

/**
 * Being active moves a fencer up, as if they were closer: 10 km for each
 * finished job (five at most) and 10 km for doing anything here in the last 60
 * days. Each farmer's text left unanswered lately counts 15 km against them
 * (three at most). A calendar kept up to date counts too: free in the next
 * fortnight is worth 20 km, booked for two months or more costs 40. With no
 * calendar, or an old one, it changes nothing.
 */
export function headStartKm(
  f: { jobs_done: number; last_active_on: string | null; unanswered?: number; free_in_weeks?: number },
  today: string
): number {
  const jobs = Math.min(Math.max(f.jobs_done, 0), MOST_JOBS_COUNTED) * JOB_KM;
  const active = f.last_active_on && daysBetween(f.last_active_on, today) <= ACTIVE_DAYS ? ACTIVE_KM : 0;
  const weeks = f.free_in_weeks;
  const free = weeks === undefined ? 0 : weeks <= FREE_SOON_WEEKS ? FREE_SOON_KM : weeks >= BOOKED_WEEKS ? -BOOKED_KM : 0;
  return jobs + active + free - Math.min(f.unanswered ?? 0, MOST_QUIET_COUNTED) * QUIET_KM;
}

export type MatchCandidate = {
  listing_id: string;
  confirmed: boolean;
  /** Kinds of fence. Empty when we don't know. Never guessed. */
  skills: string[];
  /** Every kind of work they told us. Empty when they haven't. */
  work_types?: string[];
  base_postcode: string;
  travel_km: number | null;
  jobs_done: number;
  last_active_on: string | null;
  /** Farmers' texts in the last 60 days with no answer. */
  unanswered: number;
  /** Weeks until their calendar has room. Undefined when we don't know. */
  free_in_weeks?: number;
};

/** Distance is null only for someone the farmer asked for by name, off our map. */
export type Match<T extends MatchCandidate> = { fencer: T; distance_km: number | null };

export const MATCHES_WANTED = 3;

/**
 * Everyone who could do a job, best first: fencers who told us they do this
 * kind of work, then the ones we don't know about yet; inside each group by
 * distance and activity (headStartKm). Left out: anyone who told us their
 * skills and this isn't one, and anyone the job is too far for.
 */
export function rankFencers<T extends MatchCandidate>(
  job: { work?: string; skill: string | null; postcode: string },
  candidates: readonly T[],
  today: string
): Match<T>[] {
  const fence = isFencingWork(job.work);
  const fits: { fencer: T; distance_km: number; group: number; score: number }[] = [];
  for (const f of candidates) {
    if (job.skill && f.skills.length > 0 && !f.skills.includes(job.skill)) continue;
    // They told us everything they do, and this isn't in it.
    if (f.work_types?.length && !f.work_types.includes(job.work ?? "fencing")) continue;
    const km = roadKm(f.base_postcode, job.postcode);
    if (km === null || km > (f.travel_km ?? USUAL_TRAVEL_KM)) continue;
    const known = f.confirmed && (!fence || !job.skill || f.skills.includes(job.skill));
    fits.push({ fencer: f, distance_km: km, group: known ? 0 : 1, score: km - headStartKm(f, today) });
  }
  fits.sort(
    (a, b) =>
      a.group - b.group ||
      a.score - b.score ||
      a.distance_km - b.distance_km ||
      a.fencer.listing_id.localeCompare(b.fencer.listing_id)
  );
  return fits.map(({ fencer, distance_km }) => ({ fencer, distance_km }));
}

/**
 * Order the confirmed cards for a postcode: closest first, with finished jobs
 * and recent activity moving people up (headStartKm). With `mustReach`, only
 * fencers who travel that far are shown; `tooFar` is how many were left out.
 */
export function orderCards<T extends FencerCard>(
  cards: readonly T[],
  postcode: string,
  today: string,
  mustReach: boolean
): { cards: (T & { distance_km: number | null })[]; tooFar: number } {
  const withKm = cards.map((c) => ({ ...c, distance_km: roadKm(c.base_postcode, postcode) }));
  const shown = mustReach
    ? withKm.filter((c) => c.distance_km !== null && c.distance_km <= (c.travel_km ?? USUAL_TRAVEL_KM))
    : withKm;
  const score = (c: FencerCard & { distance_km: number | null }) => 
    (c.distance_km ?? 9999) - headStartKm({ ...c, free_in_weeks: weeksUntilFree(c.calendar, today) }, today);
  shown.sort((a, b) => score(a) - score(b) || a.title.localeCompare(b.title, "en-AU"));
  return { cards: shown, tooFar: withKm.length - shown.length };
}
