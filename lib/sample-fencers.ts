// lib/sample-fencers.ts
// Made-up fencers for draft previews (lib/practice-mode.ts), so the screens can
// be looked at before anyone real has answered a job. Never shown in production.
// The phone numbers are ACMA's reserved-for-fiction numbers: they ring nobody.
// The pictures are our own drawings, marked as samples.
import { MATCHES_WANTED, rankFencers, type FencerCard, type MatchCandidate } from "@/lib/fencers";
import type { JobPost } from "@/lib/fencing-job-intake";
import type { JobListRow, WaitingFencer, WaitingRating } from "@/lib/fencing-job-list";
import type { FarmerView, FencerView } from "@/lib/fencing-job-server";
import type { BoardJob } from "@/lib/job-board";
import { parseAuLandline, parseAuMobile } from "@/lib/au-mobile";
import { farmerText } from "@/lib/job-messages";
import { roadKm } from "@/lib/postcode-coords";
import { isFencingWork } from "@/lib/work-types";
import { addDays, mondayOf, type WorkCalendar } from "@/lib/work-calendar";

const PICTURES = ["/samples/fence-paddock.svg", "/samples/fence-yards.svg", "/samples/fence-strainer.svg"];

function sample(
  n: number,
  town: string,
  postcode: string,
  rest: Pick<FencerCard, "skills" | "travel_km" | "public_phone" | "confirmed_on"> & Partial<FencerCard>
): FencerCard {
  return {
    listing_id: `sample-${n}`,
    slug: `sample-fencer-${n}`,
    title: `Sample Fencing ${town}`,
    suburb: town,
    postcode,
    base_postcode: postcode,
    state: "NSW",
    confirmed_how: "job_reply",
    photo_urls: PICTURES,
    jobs_done: 0,
    work_types: ["fencing"],
    about: null,
    phone_checked_on: null,
    rating_count: 0,
    rating_total: 0,
    last_active_on: rest.confirmed_on,
    sample: true,
    ...rest,
  };
}

export const SAMPLE_FENCERS: readonly FencerCard[] = [
  sample(1, "Orange", "2800", {
    skills: ["hinge_joint", "plain_barbed_wire", "boundary_repairs"],
    travel_km: 100,
    public_phone: "0491 570 006",
    confirmed_on: "2026-12-18",
  }),
  sample(2, "Molong", "2866", {
    skills: ["hinge_joint", "fixed_knot_exclusion", "electric_subdivision"],
    travel_km: 150,
    public_phone: "0491 570 156",
    confirmed_on: "2026-11-16",
    last_active_on: "2026-12-16",
    jobs_done: 4,
    rating_count: 3,
    rating_total: 14,
    photo_urls: [PICTURES[1], PICTURES[2]],
  }),
  sample(3, "Bathurst", "2795", {
    skills: ["cattle_sheep_yards", "boundary_repairs"],
    travel_km: 100,
    public_phone: "0491 570 157",
    confirmed_on: "2026-12-15",
    confirmed_how: "self_added",
    photo_urls: [PICTURES[2]],
  }),
  sample(4, "Cowra", "2794", {
    skills: ["fixed_knot_exclusion", "plain_barbed_wire"],
    travel_km: 200,
    public_phone: null,
    confirmed_on: "2026-12-11",
    photo_urls: [],
  }),
];

/** People of other trades, one who told us everything they do. */
export const SAMPLE_WORKERS: readonly FencerCard[] = [
  sample(7, "Forbes", "2871", {
    title: "Sample Rural Forbes",
    skills: ["boundary_repairs"],
    work_types: ["fencing", "cropping", "stock_work", "farm_hand"],
    about: "Own ute, dogs and quad. Header and chaser bin experience.",
    travel_km: 200,
    public_phone: "0491 571 266",
    confirmed_on: "2026-12-20",
    confirmed_how: "self_added",
    photo_urls: [],
    rating_count: 1,
    rating_total: 5,
  }),
  sample(8, "Dubbo", "2830", {
    title: "Sample Stock Transport Dubbo",
    skills: [],
    work_types: ["stock_transport", "transport"],
    travel_km: 300,
    public_phone: "0491 571 491",
    confirmed_on: "2026-12-19",
    photo_urls: [],
  }),
];

/** Made-up jobs on the board. */
export const SAMPLE_BOARD: readonly BoardJob[] = [
  { reference: "JOB-SAMPLE-A", work: "cropping", notes: "Cut, rake and bale 40 ha of lucerne.", skill: null, metres: null, postcode: "2871", timing: "urgent_2_weeks", board_at: "2026-12-24T01:00:00Z", places_left: 4 },
  { reference: "JOB-SAMPLE-B", work: "stock_transport", notes: "40 weaners to the Dubbo sale on Thursday.", skill: null, metres: null, postcode: "2820", timing: "urgent_2_weeks", board_at: "2026-12-23T01:00:00Z", places_left: 5 },
  { reference: "JOB-SAMPLE-C", work: "fencing", notes: null, skill: "hinge_joint", metres: 1200, postcode: "2866", timing: "within_3_months", board_at: "2026-12-22T01:00:00Z", places_left: 3 },
];

/** Someone we only know from public information, as most fencers are at first. */
const NOT_CONFIRMED = { listing_id: "sample-5", slug: "sample-fencer-5", title: "Sample Fencing Blayney", suburb: "Blayney", postcode: "2799" };
/** The same, with a number the business has on its own website. */
const WITH_NUMBER = { listing_id: "sample-6", slug: "sample-fencer-6", title: "Sample Fencing Parkes", suburb: "Parkes", postcode: "2870", phone: "0491 570 110" };

export type SampleListed = { listing_id: string; slug: string; title: string; suburb: string; postcode: string; phone?: string };
export const listedSample = (slug: string): SampleListed | null => [NOT_CONFIRMED, WITH_NUMBER].find((s) => s.slug === slug) ?? null;

/** Any sample, confirmed or not. */
export const sampleNamed = (slug: string): { listing_id: string; slug: string; title: string } | null =>
  sampleBySlug(slug) ?? listedSample(slug);

/** Runs its own page and keeps a calendar: booked this week and next, and part of the one after. */
export const SAMPLE_OWNER = "sample-fencer-2";
export function sampleCalendar(today: string): WorkCalendar {
  const monday = mondayOf(today);
  const booked = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11, 14, 15, 28, 29, 30].map((n) => addDays(monday, n));
  return { booked_days: booked, updated_at: new Date().toISOString() };
}
const NOT_SHOWN: Record<string, string> = { "sample-4": "0491 570 158", "sample-5": "0491 570 159", "sample-6": WITH_NUMBER.phone };

export function sampleBySlug(slug: string): FencerCard | null {
  return [...SAMPLE_FENCERS, ...SAMPLE_WORKERS].find((f) => f.slug === slug) ?? null;
}

type SampleCandidate = MatchCandidate & { title: string; slug: string; town: string; card: FencerCard | null; phone: string; listing_only_does?: string };
/** A number to ring, for a business with no mobile. ACMA fiction range. */
const SAMPLE_LANDLINE = "(02) 5550 0142";

function candidates(): SampleCandidate[] {
  return [
    ...[...SAMPLE_FENCERS, ...SAMPLE_WORKERS].map((f) => ({ ...f, town: f.suburb!, card: f, phone: f.public_phone ?? NOT_SHOWN[f.listing_id], confirmed: true, unanswered: 0 })),
    ...[NOT_CONFIRMED, WITH_NUMBER].map((s) => ({
      listing_id: s.listing_id,
      slug: s.slug,
      title: s.title,
      town: s.suburb,
      card: null,
      phone: NOT_SHOWN[s.listing_id],
      base_postcode: s.postcode,
      confirmed: false,
      skills: [],
      travel_km: null,
      jobs_done: 0,
      last_active_on: null,
      unanswered: 0,
      listing_only_does: "fencing",
    })),
    // A business found online with only a landline, whatever the work is.
    {
      listing_id: "sample-9",
      slug: "sample-fencer-5",
      title: "Sample Rural Services Wellington",
      town: "Wellington",
      card: null,
      phone: SAMPLE_LANDLINE,
      base_postcode: "2820",
      confirmed: false,
      skills: [],
      travel_km: null,
      jobs_done: 0,
      last_active_on: null,
      unanswered: 0,
      listing_only_does: "any other work",
    },
  ];
}

const phoneOf = (p: { display: string; e164: string } | null) => p && { display: p.display, e164: p.e164 };

/** The farmer's page on a draft: the real matching rules, run on made-up fencers. */
export function practiceFarmerView(job: JobPost, token: string, fencerLink: string, today: string, wanted?: string): FarmerView {
  const does = (c: SampleCandidate) => !c.listing_only_does || (c.listing_only_does === "fencing") === isFencingWork(job.work);
  const ranked = rankFencers(job, candidates().filter(does), today);
  const asked = candidates().find((c) => c.slug === wanted);
  const chosen = [
    ...(asked ? [{ fencer: asked, distance_km: roadKm(asked.base_postcode, job.postcode) ?? 0 }] : []),
    ...ranked.filter((m) => m.fencer.slug !== wanted),
  ].slice(0, MATCHES_WANTED);
  return {
    role: "farmer",
    token,
    reference: "JOB-SAMPLE",
    words: job,
    matches: chosen.map(({ fencer: f, distance_km }, i) => ({
      rank: i + 1,
      title: f.title,
      href: `/services/listing/${f.slug}`,
      town: f.town,
      distance_km,
      confirmed: f.card,
      mobile: phoneOf(parseAuMobile(f.phone)),
      landline: parseAuMobile(f.phone) ? null : phoneOf(parseAuLandline(f.phone)),
      text: farmerText(job, fencerLink),
      texted: false,
      reply: null,
      finished: false,
      from_board: false,
      can_rate: i === 0,
    })),
    answer: { outcome: null, rank: null, metres: null, cost: null },
    rating: null,
    on_board: false,
    materials_asked: false,
  };
}

/** What a fencer sees on a draft when they open the link in the text. */
export function practiceFencerView(job: JobPost, token: string): FencerView {
  return {
    role: "fencer",
    token,
    words: job,
    title: NOT_CONFIRMED.title,
    slug: NOT_CONFIRMED.slug,
    distance_km: roadKm(NOT_CONFIRMED.postcode, job.postcode),
    mobile: NOT_SHOWN[NOT_CONFIRMED.listing_id],
    open: true,
    reply: null,
    needs_check: false,
    finished: false,
    stopped: false,
    farmer: null,
    details: null,
  };
}

/** What someone sees after taking a job off the board on a draft. */
export function practiceTakenView(job: JobPost, token: string): FencerView {
  const me = SAMPLE_WORKERS[0];
  return {
    ...practiceFencerView(job, token),
    title: me.title,
    slug: me.slug,
    distance_km: roadKm(me.postcode, job.postcode),
    farmer: { name: "Sample farmer", mobile: { display: "0491 571 804", e164: "+61491571804" } },
    details: me,
  };
}

const row = (n: number, r: Partial<JobListRow>): JobListRow => ({
  id: `sample-job-${n}`,
  reference: `JOB-SAMPLE${n}`,
  created_at: "2026-12-01T01:00:00Z",
  skill: "hinge_joint",
  postcode: "2800",
  metres: 800,
  timing: "within_1_month",
  texted: true,
  replied: true,
  outcome: null,
  outcome_metres: null,
  outcome_cost: null,
  finished_by: null,
  materials_asked: false,
  fencers: [],
  ...r,
});
const picked = (n: number, title: string, r: Partial<JobListRow["fencers"][number]> = {}): JobListRow["fencers"][number] => ({
  listing_id: `sample-${n}`,
  title,
  texted: true,
  reply: null,
  needs_check: false,
  finished: false,
  ...r,
});

export const SAMPLE_JOBS: readonly JobListRow[] = [
  row(1, {
    postcode: "2850",
    skill: "electric_subdivision",
    created_at: "2026-12-21T01:00:00Z",
    fencers: [picked(2, "Sample Fencing Molong", { needs_check: true, reply: { kind: "price", price: 7200, per: "job" } }), picked(5, "Sample Fencing Blayney")],
  }),
  row(2, {
    metres: 1200,
    created_at: "2026-12-04T01:00:00Z",
    outcome: "done",
    outcome_metres: 1200,
    outcome_cost: 15600,
    finished_by: "Sample Fencing Molong",
    materials_asked: true,
    fencers: [picked(2, "Sample Fencing Molong", { finished: true, reply: { kind: "price", price: 13, per: "metre" } }), picked(1, "Sample Fencing Orange")],
  }),
  row(3, {
    postcode: "2866",
    skill: "boundary_repairs",
    metres: 400,
    created_at: "2026-12-03T01:00:00Z",
    outcome: "done",
    outcome_metres: 400,
    outcome_cost: 6400,
    finished_by: "Sample Fencing Orange",
    fencers: [picked(1, "Sample Fencing Orange", { finished: true, reply: { kind: "call", on: "2026-12-04", part: "evening" } })],
  }),
  row(4, { postcode: "2795", replied: false, metres: null, created_at: "2026-12-02T01:00:00Z", fencers: [picked(3, "Sample Fencing Bathurst")] }),
  row(5, { postcode: "4350", texted: false, replied: false, created_at: "2026-12-02T00:00:00Z" }),
];

export const SAMPLE_WAITING: readonly WaitingFencer[] = [
  {
    listing_id: "sample-6",
    name: "Sample Fencing Parkes",
    work: ["fencing", "welding"],
    about: "Ten years on yards and stock fences.",
    skills: ["hinge_joint", "cattle_sheep_yards"],
    postcode: "2870",
    travel_km: 150,
    mobile: "0491 570 110",
    already_listed: false,
    photos: [{ id: "sample-photo-1", url: PICTURES[0] }],
  },
];

export const SAMPLE_RATINGS: readonly WaitingRating[] = [
  { job_id: "sample-job-2", name: "Sample Fencing Molong", stars: 5, words: "Turned up when they said and left it tidy.", signed: "Farmer near Orange 2800" },
];
