// lib/fencing-job-intake.ts
// The rules for every form in the fencing job flow: the farmer's job, the
// fencer's answer, how it went, the materials price, and adding yourself.
// Pure: no server imports, so tests run the real thing.
import { AU_MOBILE_ERROR, parseAuMobile, type AuMobile } from "@/lib/au-mobile";
import { isSkill, TRAVEL_OPTIONS } from "@/lib/fencers";
import type { FenceTimingSlug, FenceTypeSlug } from "@/lib/fencing-job";
import { FENCING_WORK, isFencingWork, isWork, type WorkSlug } from "@/lib/work-types";

export const NOT_SURE = "not_sure";

type Errors = Record<string, string>;
type Checked<T> = { ok: true; value: T } | { ok: false; errors: Errors };

const t = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

// Anything typed here can end up in front of a stranger under our name, so a
// link would be a gift to scammers.
const LINK = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|au|io|co|info|biz|xyz|top|link|ly|me|app)\b)/i;

/** "800", "800m", "1,200 metres", "1.2 km" → whole metres. Null if unreadable. */
export function parseMetres(input: unknown): number | null {
  const m = /^(?:about|roughly|approx\.?|~)?\s*([\d,]*\.?\d+)\s*(km|kms|kilomet(?:re|er)s?|m|mtrs?|met(?:re|er)s?)?\.?$/i.exec(t(input));
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "")) * (/^k/i.test(m[2] ?? "") ? 1000 : 1);
  const metres = Math.round(n);
  return Number.isFinite(metres) && metres >= 1 && metres <= 500_000 ? metres : null;
}

/** "$12,500", "12500", "12.5k" → dollars. Null if unreadable. */
export function parseCost(input: unknown): number | null {
  const m = /^(?:about|roughly|approx\.?|~)?\s*\$?\s*([\d,]*\.?\d+)\s*(k)?$/i.exec(t(input));
  if (!m) return null;
  const n = Math.round(Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1) * 100) / 100;
  return Number.isFinite(n) && n >= 1 && n <= 20_000_000 ? n : null;
}

export const dollars = (n: number, cents = false): string =>
  `$${n.toLocaleString("en-AU", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;

/** "$9,600", or "$12.50" when there are cents. */
export const price = (n: number): string => dollars(n, !Number.isInteger(n));

const METRES_ERROR = "Just the number, like 800 or 1.2 km.";

// ------------------------------------------------------------- the farmer's job

export const TIMING_CHOICES: { slug: FenceTimingSlug; label: string; phrase: string }[] = [
  { slug: "urgent_2_weeks", label: "In the next 2 weeks", phrase: "in the next two weeks" },
  { slug: "within_1_month", label: "In the next month", phrase: "in the next month" },
  { slug: "within_3_months", label: "In the next 3 months", phrase: "in the next three months" },
  { slug: "flexible_planning", label: "No rush", phrase: "no rush" },
];

export const timingPhrase = (slug: string): string =>
  TIMING_CHOICES.find((c) => c.slug === slug)?.phrase ?? "no rush";

export type JobPost = {
  work: WorkSlug;
  /** What needs doing, in the farmer's words. Null for fencing. */
  notes: string | null;
  /** The kind of fence. Null when they aren't sure, and for any other work. */
  skill: FenceTypeSlug | null;
  postcode: string;
  /** Null when they aren't sure. */
  metres: number | null;
  timing: FenceTimingSlug;
};

export type JobPostCheck =
  | { ok: true; value: JobPost; honeypot: boolean }
  | { ok: false; errors: Errors };

export function checkJobPost(input: {
  skill?: unknown;
  postcode?: unknown;
  metres?: unknown;
  timing?: unknown;
  website?: unknown;
}): JobPostCheck {
  const errors: Errors = {};
  const skill = t(input.skill);
  const postcode = t(input.postcode);
  const metres = t(input.metres) ? parseMetres(input.metres) : null;
  const timing = TIMING_CHOICES.find((c) => c.slug === t(input.timing))?.slug;

  if (skill !== NOT_SURE && !isSkill(skill)) errors.skill = "Pick what you need. Not sure is fine.";
  if (!/^[0-9]{4}$/.test(postcode)) errors.postcode = "Enter the 4-digit postcode where the fence is.";
  if (t(input.metres) && metres === null) errors.metres = METRES_ERROR;
  if (!timing) errors.timing = "Pick when you'd like it done.";
  if (Object.keys(errors).length > 0 || !timing) return { ok: false, errors };
  return {
    ok: true,
    honeypot: t(input.website) !== "",
    value: { work: FENCING_WORK, notes: null, skill: isSkill(skill) ? skill : null, postcode, metres, timing },
  };
}

export const NOTES_MAX = 300;

/** Any other rural job: what needs doing, where and when. */
export function checkWorkPost(input: {
  work?: unknown;
  notes?: unknown;
  postcode?: unknown;
  timing?: unknown;
  website?: unknown;
}): JobPostCheck {
  const errors: Errors = {};
  const work = t(input.work);
  const notes = t(input.notes).replace(/\s+/g, " ");
  const postcode = t(input.postcode);
  const timing = TIMING_CHOICES.find((c) => c.slug === t(input.timing))?.slug;
  if (!isWork(work) || isFencingWork(work)) errors._ = "Pick the kind of work first.";
  if (notes.length < 8) errors.notes = "Say what needs doing in a few words.";
  else if (notes.length > NOTES_MAX) errors.notes = `Keep it under ${NOTES_MAX} letters.`;
  else if (LINK.test(notes)) errors.notes = "Leave out web links.";
  if (!/^[0-9]{4}$/.test(postcode)) errors.postcode = "Enter the 4-digit postcode of the job.";
  if (!timing) errors.timing = "Pick when you'd like it done.";
  if (Object.keys(errors).length > 0 || !timing || !isWork(work)) return { ok: false, errors };
  return { ok: true, honeypot: t(input.website) !== "", value: { work, notes, skill: null, postcode, metres: null, timing } };
}

/** Whatever was posted, from a form or a draft preview's address. */
export const checkAnyPost = (get: (name: string) => unknown): JobPostCheck => {
  const work = t(get("work")) || FENCING_WORK;
  const common = { postcode: get("postcode"), timing: get("timing"), website: get("website") };
  return isFencingWork(work)
    ? checkJobPost({ ...common, skill: get("skill"), metres: get("metres") })
    : checkWorkPost({ ...common, work, notes: get("notes") });
};

// ------------------------------------------------------------- the jobs board

export type BoardAsk = { name: string; mobile: AuMobile };

/** The farmer puts the job on the board: a first name and a mobile. */
export function checkBoard(input: { name?: unknown; mobile?: unknown; consent?: unknown }): Checked<BoardAsk> {
  const errors: Errors = {};
  const name = t(input.name);
  const mobile = parseAuMobile(input.mobile);
  const bad = nameProblem(name, "Your first name is plenty.");
  if (bad) errors.name = bad;
  if (!mobile) errors.mobile = AU_MOBILE_ERROR;
  if (t(input.consent) !== "yes") errors.consent = "Tick the box so people who can do it can reach you.";
  if (Object.keys(errors).length > 0 || !mobile) return { ok: false, errors };
  return { ok: true, value: { name, mobile } };
}

// ------------------------------------------------------------------- a rating

export type Rating = { stars: number; words: string | null };
export const RATING_WORDS_MAX = 300;

/** Optional. No stars means no rating, whatever else is there. */
export function checkRating(input: { stars?: unknown; words?: unknown }): Checked<Rating | null> {
  if (!t(input.stars)) return { ok: true, value: null };
  const stars = Number(t(input.stars));
  const words = t(input.words).replace(/\s+/g, " ");
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { ok: false, errors: { stars: "Pick one to five." } };
  if (words.length > RATING_WORDS_MAX) return { ok: false, errors: { words: `Keep it under ${RATING_WORDS_MAX} letters.` } };
  if (LINK.test(words)) return { ok: false, errors: { words: "Leave out web links." } };
  return { ok: true, value: { stars, words: words || null } };
}

// ------------------------------------------------------------ the fencer's answer

export const CALL_PARTS = [
  { slug: "morning", label: "Morning", phrase: "in the morning" },
  { slug: "midday", label: "Middle of the day", phrase: "around the middle of the day" },
  { slug: "afternoon", label: "Afternoon", phrase: "in the afternoon" },
  { slug: "evening", label: "Evening", phrase: "in the evening" },
] as const;
export type CallPart = (typeof CALL_PARTS)[number]["slug"];

export type JobReply =
  | { kind: "price"; price: number; per: "job" | "metre" }
  | { kind: "call"; on: string; part: CallPart };

/** How many days ahead a fencer can offer to ring. */
export const CALL_DAYS = 7;

const addDays = (ymd: string, n: number): string =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The days a fencer can pick to ring, today first. */
export const callDays = (today: string): string[] => Array.from({ length: CALL_DAYS }, (_, i) => addDays(today, i));

export function checkReply(
  input: { kind?: unknown; price?: unknown; per?: unknown; call_on?: unknown; call_part?: unknown },
  today: string
): Checked<JobReply> {
  const errors: Errors = {};
  if (t(input.kind) === "price") {
    const amount = parseCost(input.price);
    const per = t(input.per);
    if (amount === null) errors.price = "Just the dollars, like 9600.";
    if (per !== "job" && per !== "metre") errors.per = "Pick one.";
    if (amount === null || (per !== "job" && per !== "metre")) return { ok: false, errors };
    return { ok: true, value: { kind: "price", price: amount, per } };
  }
  if (t(input.kind) === "call") {
    const on = t(input.call_on);
    const part = CALL_PARTS.find((p) => p.slug === t(input.call_part))?.slug;
    // A page left open overnight can still offer yesterday's list of days.
    if (!callDays(today).includes(on)) errors.call_on = "Pick a day.";
    if (!part) errors.call_part = "Pick a time of day.";
    if (Object.keys(errors).length > 0 || !part) return { ok: false, errors };
    return { ok: true, value: { kind: "call", on, part } };
  }
  return { ok: false, errors: { kind: "Give a price, or a time you'll ring." } };
}

// ------------------------------------------------------------- how the job went

export const JOB_OUTCOMES = ["done", "not_yet", "not_going_ahead"] as const;
export type JobOutcome = (typeof JOB_OUTCOMES)[number];

export const JOB_OUTCOME_LABELS: Record<JobOutcome, string> = {
  done: "Yes, it's done",
  not_yet: "Not yet",
  not_going_ahead: "It's not going ahead",
};

export const SOMEONE_ELSE = "someone_else";

export type OutcomeAnswer = {
  outcome: JobOutcome;
  /** Which of the people shown did it; null for someone else, or not done. */
  rank: number | null;
  metres: number | null;
  cost: number | null;
};

/** Metres and cost only count on a finished job, and leaving one out is fine. */
export function checkOutcome(input: {
  outcome?: unknown;
  who?: unknown;
  metres?: unknown;
  cost?: unknown;
}): Checked<OutcomeAnswer> {
  const outcome = t(input.outcome) as JobOutcome;
  if (!JOB_OUTCOMES.includes(outcome)) return { ok: false, errors: { outcome: "Pick one." } };
  if (outcome !== "done") return { ok: true, value: { outcome, rank: null, metres: null, cost: null } };
  const errors: Errors = {};
  const who = t(input.who);
  if (who !== SOMEONE_ELSE && !/^[1-8]$/.test(who)) errors.who = "Pick who did it.";
  const metres = t(input.metres) ? parseMetres(input.metres) : null;
  const cost = t(input.cost) ? parseCost(input.cost) : null;
  if (t(input.metres) && metres === null) errors.metres = METRES_ERROR;
  if (t(input.cost) && cost === null) errors.cost = "Just the dollars, like 12500.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { outcome, rank: who === SOMEONE_ELSE ? null : Number(who), metres, cost } };
}

// --------------------------------------------------- mesh and pickets, to Daryl

const NAME_MAX = 80;

function nameProblem(name: string, empty: string): string | null {
  if (name.length < 2) return empty;
  if (name.length > NAME_MAX) return `Keep it under ${NAME_MAX} letters.`;
  if (LINK.test(name)) return "Leave out web links.";
  return null;
}

export type MaterialsAsk = { name: string; mobile: AuMobile; metres: number };

export function checkMaterials(input: {
  name?: unknown;
  mobile?: unknown;
  metres?: unknown;
  consent?: unknown;
}): Checked<MaterialsAsk> {
  const errors: Errors = {};
  const name = t(input.name);
  const mobile = parseAuMobile(input.mobile);
  const metres = parseMetres(input.metres);
  const badName = nameProblem(name, "Tell Daryl who to ask for.");
  if (badName) errors.name = badName;
  if (!mobile) errors.mobile = AU_MOBILE_ERROR;
  if (metres === null) errors.metres = t(input.metres) ? METRES_ERROR : "About how many metres? A guess is fine.";
  if (t(input.consent) !== "yes") errors.consent = "Tick the box so we can pass your number to Daryl.";
  if (Object.keys(errors).length > 0 || !mobile || metres === null) return { ok: false, errors };
  return { ok: true, value: { name, mobile, metres } };
}

// ----------------------------------------------------- what a fencer tells us

export const MAX_FENCER_PHOTOS = 6;

/** Kinds of work one person can list. */
export const MAX_WORK = 5;
export const ABOUT_MAX = 300;

export type FencerDetails = {
  work: WorkSlug[];
  /** Kinds of fence. Only when they do fencing. */
  skills: FenceTypeSlug[];
  travel_km: number;
  /** Tickets, gear, experience: their own words. */
  about: string | null;
};

/** With no `work` given it's a fencer: the forms on a fencing job don't ask. */
export function checkDetails(input: { work?: unknown[]; skills?: unknown[]; travel_km?: unknown; about?: unknown }): Checked<FencerDetails> {
  const errors: Errors = {};
  const work = input.work === undefined ? [FENCING_WORK as WorkSlug] : [...new Set(input.work.filter(isWork))];
  const fences = work.includes(FENCING_WORK);
  const skills = fences ? [...new Set((input.skills ?? []).filter(isSkill))] : [];
  const travel = Number(t(input.travel_km));
  const about = t(input.about).replace(/\s+/g, " ");
  if (work.length === 0) errors.work = "Tick what you do.";
  else if (work.length > MAX_WORK) errors.work = `Pick your main ${MAX_WORK}.`;
  if (fences && skills.length === 0) errors.skills = "Tick at least one.";
  if (!(TRAVEL_OPTIONS as readonly number[]).includes(travel)) errors.travel_km = "Pick how far you'll go.";
  if (about.length > ABOUT_MAX) errors.about = `Keep it under ${ABOUT_MAX} letters.`;
  else if (LINK.test(about)) errors.about = "Leave out web links.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { work, skills, travel_km: travel, about: about || null } };
}

export type NewFencer = FencerDetails & { name: string; postcode: string; mobile: AuMobile };

export type NewFencerCheck = { ok: true; value: NewFencer; honeypot: boolean } | { ok: false; errors: Errors };

export function checkNewFencer(input: {
  name?: unknown;
  work?: unknown[];
  skills?: unknown[];
  postcode?: unknown;
  travel_km?: unknown;
  about?: unknown;
  mobile?: unknown;
  consent?: unknown;
  website?: unknown;
}): NewFencerCheck {
  const details = checkDetails(input);
  const errors: Errors = details.ok ? {} : { ...details.errors };
  const name = t(input.name);
  const postcode = t(input.postcode);
  const mobile = parseAuMobile(input.mobile);
  const badName = nameProblem(name, "Your name, or your business name.");
  if (badName) errors.name = badName;
  if (!/^[0-9]{4}$/.test(postcode)) errors.postcode = "Enter the 4-digit postcode you work from.";
  if (!mobile) errors.mobile = AU_MOBILE_ERROR;
  if (t(input.consent) !== "yes") errors.consent = "Tick the box so we can show farmers your number.";
  if (!details.ok || !mobile || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, honeypot: t(input.website) !== "", value: { ...details.value, name, postcode, mobile } };
}

// ------------------------------------------------------------------ the numbers

export type JobRow = {
  /** A Text button was tapped. We can't see whether it was sent. */
  texted: boolean;
  replied: boolean;
  outcome: string | null;
  outcome_metres: number | null;
  outcome_cost: number | string | null;
};

export type JobTotals = {
  posted: number;
  texted: number;
  replied: number;
  done: number;
  metres: number;
  cost: number;
  /** Only from jobs where the farmer gave both numbers. */
  perMetre: number | null;
};

export function totalJobs(rows: readonly JobRow[]): JobTotals {
  const out: JobTotals = { posted: rows.length, texted: 0, replied: 0, done: 0, metres: 0, cost: 0, perMetre: null };
  let bothMetres = 0;
  let bothCost = 0;
  for (const r of rows) {
    if (r.texted) out.texted += 1;
    if (r.replied) out.replied += 1;
    if (r.outcome !== "done") continue;
    out.done += 1;
    const metres = r.outcome_metres ?? 0;
    const cost = r.outcome_cost === null ? 0 : Number(r.outcome_cost);
    out.metres += metres;
    out.cost += cost;
    if (metres > 0 && cost > 0) {
      bothMetres += metres;
      bothCost += cost;
    }
  }
  if (bothMetres > 0) out.perMetre = Math.round((bothCost / bothMetres) * 100) / 100;
  return out;
}
