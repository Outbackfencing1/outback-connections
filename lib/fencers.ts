// lib/fencers.ts
// Confirmed fencers: the shared words, the "can they do this job" rules, and
// the pick-three matching. Pure, so the same rules run on the listings page,
// the staff screen, the job form and in tests.
import { FENCE_TYPE_OPTIONS, type FenceTypeSlug } from "@/lib/fencing-job";
import { roadKm } from "@/lib/postcode-coords";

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

/** What Ali can pick on the call. */
export const TRAVEL_OPTIONS = [50, 100, 150, 200, 300] as const;

export type ConfirmedFencer = {
  listing_id: string;
  /** YYYY-MM-DD, the day our staff rang them. */
  confirmed_on: string;
  skills: string[];
  base_postcode: string;
  travel_km: number;
  taking_work: boolean;
  /** YYYY-MM-DD or null. */
  booked_until: string | null;
  /** Only set when they said yes to showing it. */
  public_phone: string | null;
  photo_urls: string[];
};

/** A confirmed fencer with the listing fields a card needs. */
export type FencerCard = ConfirmedFencer & {
  title: string;
  slug: string;
  suburb: string | null;
  postcode: string;
  state: string | null;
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

export function isAvailable(f: Pick<ConfirmedFencer, "taking_work" | "booked_until">, today: string): boolean {
  if (!f.taking_work) return false;
  return !f.booked_until || f.booked_until <= today;
}

/** One honest line about when they can start. */
export function availabilityLine(
  f: Pick<ConfirmedFencer, "taking_work" | "booked_until">,
  today: string
): { ok: boolean; text: string } {
  if (!f.taking_work) return { ok: false, text: "Not taking new jobs right now" };
  if (f.booked_until && f.booked_until > today) {
    return { ok: false, text: `Booked up until ${plainDate(f.booked_until)}` };
  }
  return { ok: true, text: "Taking new jobs" };
}

export type MatchCandidate = ConfirmedFencer & {
  title: string;
  /** Listing is up and not past its date. */
  live: boolean;
  /** Said yes to job texts, has a mobile for them, and hasn't said stop. */
  agreed_to_texts: boolean;
  /** Jobs we have texted them in the last 30 days. */
  recent_jobs: number;
};

export type Match<T extends MatchCandidate> = { fencer: T; distance_km: number };

export const MATCHES_WANTED = 3;
const DISTANCE_BAND_KM = 25;

/**
 * The best fencers for a job: right skill, job inside how far they travel,
 * taking work now, and agreed to texts. Nearest first, in 25 km bands; inside
 * a band the one we've sent the least work to goes first, so the same three
 * don't get everything.
 *
 * `enough` is false when fewer than three fit. The caller must then text
 * nobody and alert our team.
 */
export function pickFencers<T extends MatchCandidate>(
  job: { skill: string | null; postcode: string },
  candidates: readonly T[],
  today: string
): { enough: boolean; chosen: Match<T>[]; fits: number } {
  const fits: Match<T>[] = [];
  for (const f of candidates) {
    if (!f.live || !f.agreed_to_texts || !isAvailable(f, today)) continue;
    if (job.skill && !f.skills.includes(job.skill)) continue;
    const km = roadKm(f.base_postcode, job.postcode);
    if (km === null || km > f.travel_km) continue;
    fits.push({ fencer: f, distance_km: km });
  }
  fits.sort(
    (a, b) =>
      Math.floor(a.distance_km / DISTANCE_BAND_KM) - Math.floor(b.distance_km / DISTANCE_BAND_KM) ||
      a.fencer.recent_jobs - b.fencer.recent_jobs ||
      a.distance_km - b.distance_km ||
      b.fencer.confirmed_on.localeCompare(a.fencer.confirmed_on) ||
      a.fencer.listing_id.localeCompare(b.fencer.listing_id)
  );
  const enough = fits.length >= MATCHES_WANTED;
  return { enough, chosen: enough ? fits.slice(0, MATCHES_WANTED) : [], fits: fits.length };
}

/**
 * Order the confirmed cards for a postcode. With `mustReach`, only fencers who
 * say they travel that far are shown; `tooFar` is how many were left out.
 */
export function orderCards<T extends FencerCard>(
  cards: readonly T[],
  postcode: string,
  today: string,
  mustReach: boolean
): { cards: (T & { distance_km: number | null })[]; tooFar: number } {
  const withKm = cards.map((c) => ({ ...c, distance_km: roadKm(c.base_postcode, postcode) }));
  const shown = mustReach
    ? withKm.filter((c) => c.distance_km !== null && c.distance_km <= c.travel_km)
    : withKm;
  shown.sort(
    (a, b) =>
      Number(isAvailable(b, today)) - Number(isAvailable(a, today)) ||
      (a.distance_km ?? 9999) - (b.distance_km ?? 9999) ||
      a.title.localeCompare(b.title, "en-AU")
  );
  return { cards: shown, tooFar: withKm.length - shown.length };
}
