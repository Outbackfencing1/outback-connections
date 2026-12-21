// lib/fencing-job-intake.ts
// The rules for a farmer's fencing job post and for their "did it get done?"
// answer. Pure: no server imports, so tests run the real thing.
import { AU_MOBILE_ERROR, parseAuMobile, type AuMobile } from "@/lib/au-mobile";
import { isSkill } from "@/lib/fencers";
import type { FenceTypeSlug } from "@/lib/fencing-job";

export const NOT_SURE = "not_sure";
export const DETAILS_MAX = 300;
export const CODE_MINUTES = 10;
export const MAX_CODE_SENDS = 3;

const t = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export type JobPost = {
  skill: FenceTypeSlug | null;
  details: string | null;
  postcode: string;
  mobile: AuMobile;
};

export type JobPostCheck =
  | { ok: true; value: JobPost; honeypot: boolean }
  | { ok: false; errors: Record<string, string> };

// The farmer's words go into a text to three fencers under our name, so a link
// in there would be a gift to scammers.
const LINK = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|au|io|co|info|biz|xyz|top|link|ly|me|app)\b)/i;

export function checkJobPost(input: {
  skill?: unknown;
  details?: unknown;
  postcode?: unknown;
  mobile?: unknown;
  consent?: unknown;
  website?: unknown;
}): JobPostCheck {
  const errors: Record<string, string> = {};
  const skill = t(input.skill);
  const details = t(input.details);
  const postcode = t(input.postcode);
  const mobile = parseAuMobile(input.mobile);

  if (skill !== NOT_SURE && !isSkill(skill)) errors.skill = "Pick what you need. Not sure is fine.";
  if (!/^[0-9]{4}$/.test(postcode)) errors.postcode = "Enter the 4-digit postcode where the fence is.";
  if (!mobile) errors.mobile = AU_MOBILE_ERROR;
  if (details.length > DETAILS_MAX) errors.details = `Keep it under ${DETAILS_MAX} characters.`;
  else if (LINK.test(details)) errors.details = "Leave out web links. Just say what needs doing.";
  if (t(input.consent) !== "yes") errors.consent = "Tick the box so we can pass your number to the fencers.";
  if (Object.keys(errors).length > 0 || !mobile) return { ok: false, errors };

  return {
    ok: true,
    honeypot: t(input.website) !== "",
    value: { skill: isSkill(skill) ? skill : null, details: details || null, postcode, mobile },
  };
}

/** The six digits, however they were typed. Null if it isn't six digits. */
export function cleanCode(input: unknown): string | null {
  const d = t(input).replace(/[\s-]/g, "");
  return /^\d{6}$/.test(d) ? d : null;
}

// ---------------------------------------------------------------- the answer

export const JOB_OUTCOMES = ["done", "not_yet", "not_going_ahead"] as const;
export type JobOutcome = (typeof JOB_OUTCOMES)[number];

export const JOB_OUTCOME_LABELS: Record<JobOutcome, string> = {
  done: "Yes, it's done",
  not_yet: "Not yet",
  not_going_ahead: "No, it's not going ahead",
};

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

export type OutcomeCheck =
  | { ok: true; value: { outcome: JobOutcome; metres: number | null; cost: number | null } }
  | { ok: false; errors: Record<string, string> };

/** Metres and cost only count on a finished job, and leaving one out is fine. */
export function checkOutcome(input: { outcome?: unknown; metres?: unknown; cost?: unknown }): OutcomeCheck {
  const outcome = t(input.outcome) as JobOutcome;
  if (!JOB_OUTCOMES.includes(outcome)) return { ok: false, errors: { outcome: "Pick one." } };
  if (outcome !== "done") return { ok: true, value: { outcome, metres: null, cost: null } };
  const errors: Record<string, string> = {};
  const metres = t(input.metres) ? parseMetres(input.metres) : null;
  const cost = t(input.cost) ? parseCost(input.cost) : null;
  if (t(input.metres) && metres === null) errors.metres = "Just the number, like 800 or 1.2 km.";
  if (t(input.cost) && cost === null) errors.cost = "Just the dollars, like 12500.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { outcome, metres, cost } };
}

// ---------------------------------------------------------------- the totals

export type JobRow = {
  status: string;
  followup_sent_at: string | null;
  outcome: string | null;
  outcome_metres: number | null;
  outcome_cost: number | string | null;
};

export type JobTotals = {
  posted: number;
  matched: number;
  needsHelp: number;
  asked: number;
  answered: number;
  done: number;
  metres: number;
  cost: number;
  /** Only from jobs where the farmer gave both numbers. */
  perMetre: number | null;
};

export function totalJobs(rows: readonly JobRow[]): JobTotals {
  const out: JobTotals = { posted: 0, matched: 0, needsHelp: 0, asked: 0, answered: 0, done: 0, metres: 0, cost: 0, perMetre: null };
  let bothMetres = 0;
  let bothCost = 0;
  for (const r of rows) {
    // A job whose code was never entered isn't a job yet.
    if (r.status === "awaiting_code") continue;
    out.posted += 1;
    if (r.status === "matched") out.matched += 1;
    if (r.status === "needs_help" || r.status === "verified") out.needsHelp += 1;
    if (r.followup_sent_at) out.asked += 1;
    if (r.outcome) out.answered += 1;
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

export const dollars = (n: number, cents = false): string =>
  `$${n.toLocaleString("en-AU", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;
