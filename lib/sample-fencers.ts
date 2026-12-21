// lib/sample-fencers.ts
// Made-up fencers for draft previews (lib/practice-mode.ts), so the screens can
// be looked at before Ali has confirmed anyone. Never shown in production.
// The phone numbers are ACMA's reserved-for-fiction numbers: they ring nobody.
// The pictures are our own drawings, marked as samples.
import type { FencerCard, MatchCandidate } from "@/lib/fencers";
import type { JobRow } from "@/lib/fencing-job-intake";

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
    taking_work: true,
    booked_until: null,
    photo_urls: PICTURES,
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
    confirmed_on: "2026-12-16",
    photo_urls: [PICTURES[1], PICTURES[2]],
  }),
  sample(3, "Bathurst", "2795", {
    skills: ["cattle_sheep_yards", "hinge_joint", "boundary_repairs"],
    travel_km: 100,
    public_phone: "0491 570 157",
    confirmed_on: "2026-12-15",
    photo_urls: [PICTURES[2]],
  }),
  sample(4, "Cowra", "2794", {
    skills: ["fixed_knot_exclusion", "plain_barbed_wire"],
    travel_km: 200,
    public_phone: null,
    confirmed_on: "2026-12-11",
    booked_until: "2027-03-01",
    photo_urls: [],
  }),
];

export function sampleBySlug(slug: string): FencerCard | null {
  return SAMPLE_FENCERS.find((f) => f.slug === slug) ?? null;
}

export function sampleCandidates(): (FencerCard & MatchCandidate)[] {
  return SAMPLE_FENCERS.map((f) => ({ ...f, live: true, agreed_to_texts: true, recent_jobs: 0 }));
}

export type JobListRow = JobRow & {
  id: string;
  reference: string;
  created_at: string;
  skill: string | null;
  details: string | null;
  postcode: string;
  mobile: string | null;
  fencers: string[];
};

const row = (n: number, r: Partial<JobListRow>): JobListRow => ({
  id: `sample-job-${n}`,
  reference: `JOB-SAMPLE${n}`,
  created_at: "2026-12-01T01:00:00Z",
  skill: "hinge_joint",
  details: null,
  postcode: "2800",
  mobile: null,
  status: "matched",
  followup_sent_at: "2026-12-15T01:00:00Z",
  outcome: null,
  outcome_metres: null,
  outcome_cost: null,
  fencers: ["Sample Fencing Orange", "Sample Fencing Molong", "Sample Fencing Bathurst"],
  ...r,
});

export const SAMPLE_JOBS: readonly JobListRow[] = [
  row(1, { status: "needs_help", postcode: "2850", skill: "electric_subdivision", details: "Strip grazing on creek flats", followup_sent_at: null, fencers: [], mobile: "+61491570158", created_at: "2026-12-21T01:00:00Z" }),
  row(2, { outcome: "done", outcome_metres: 1200, outcome_cost: 15600, created_at: "2026-12-04T01:00:00Z" }),
  row(3, { outcome: "done", outcome_metres: 400, outcome_cost: 6400, skill: "boundary_repairs", postcode: "2866", created_at: "2026-12-03T01:00:00Z" }),
  row(4, { outcome: "not_yet", postcode: "2795", created_at: "2026-12-02T01:00:00Z" }),
];
