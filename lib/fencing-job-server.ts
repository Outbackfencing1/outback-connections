// lib/fencing-job-server.ts
// A farmer's job of any kind, from the private links. Two kinds of link: the
// farmer's own page, and one for each fencer picked. Whoever holds a link can
// use it, so nothing here gives a fencer the farmer's link, or the reverse.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildHtmlFooter, buildTextFooter, escapeHtml, NOTIFICATION_TO, sendEmail } from "@/lib/email";
import { bestThree, isMissingTable, pickedFencers } from "@/lib/fencer-store";
import { FENCING_CATEGORY, skillLabel, sydneyDate, type ConfirmedFencer } from "@/lib/fencers";
import { MAX_WORK, type CallPart, type JobPost, type JobReply, type MaterialsAsk } from "@/lib/fencing-job-intake";
import { farmerText, jobWork, placeOf, type JobWords } from "@/lib/job-messages";
import { buildDarylHandoffSummary, DARYL_SALES_EMAIL } from "@/lib/outback-products";
import { ratingFor } from "@/lib/job-ratings";
import { parseAuMobile } from "@/lib/au-mobile";
import { townFor } from "@/lib/postcode-coords";
import { isPracticeMode } from "@/lib/practice-mode";
import { sampleNamed } from "@/lib/sample-fencers";
import { isShortToken, newShortToken } from "@/lib/short-token";
import { createAdminClient } from "@/lib/supabase/admin";
import { workForCategory, type WorkSlug } from "@/lib/work-types";

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";
const DAY = 86_400_000;

/** After this a farmer's page stops showing numbers and a fencer can't answer. */
export const JOB_OPEN_DAYS = 90;
/** A fencer who has just done something here stays listed at least this long. */
const STAY_LISTED_DAYS = 90;

export const jobUrl = (token: string, origin: string = BASE_URL): string => `${origin}/j/${token}`;

/** Has the database step been run? Until then the old forms are used. */
export async function fencingTablesReady(): Promise<boolean> {
  if (isPracticeMode()) return true;
  const admin = createAdminClient();
  if (!admin) return false;
  const { error } = await admin.from("fencing_jobs").select("id").limit(1);
  if (error && !isMissingTable(error)) console.error("[fencing-job] table check failed:", error.message);
  return !error;
}

/** The same for any other rural work (any_rural_job.sql). */
export async function workTablesReady(): Promise<boolean> {
  if (isPracticeMode()) return true;
  const admin = createAdminClient();
  if (!admin) return false;
  const { error } = await admin.from("fencing_jobs").select("work").limit(1);
  if (error && !isMissingTable(error)) console.error("[work] table check failed:", error.message);
  return !error;
}

// ------------------------------------------------------------------------ posting

export type Asked = { id: string; slug: string; title: string; work: WorkSlug };

/** Whose page a farmer pressed "Get a quote" on, from ?for=<slug>. */
export async function askedFencer(slug: unknown): Promise<Asked | null> {
  if (typeof slug !== "string" || !/^[a-z0-9-]{3,200}$/i.test(slug)) return null;
  if (isPracticeMode()) {
    const s = sampleNamed(slug);
    if (s) return { id: s.listing_id, slug: s.slug, title: s.title, work: "fencing" };
  }
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from("listings")
    .select("id, slug, title, category:categories(slug)")
    .eq("slug", slug)
    .in("kind", ["service_offering", "freight"])
    .eq("status", "active")
    .maybeSingle();
  if (!data) return null;
  const category = (Array.isArray(data.category) ? data.category[0] : data.category) as { slug: string } | null;
  return { id: data.id, slug: data.slug, title: data.title, work: workForCategory(category?.slug) };
}

/** Saves the job and the best three. Returns the farmer's private token, or null. */
export async function createJob(
  admin: SupabaseClient,
  post: JobPost,
  from: { ip: string | null; userAgent: string | null },
  wanted: string | null = null
): Promise<string | null> {
  const chosen = await bestThree(admin, post, sydneyDate(), wanted);
  if (!chosen) return null;
  const farmer_token = newShortToken();
  const { data: job, error } = await admin
    .from("fencing_jobs")
    .insert({ ...post, farmer_token, poster_ip: from.ip, user_agent: from.userAgent?.slice(0, 400) ?? null })
    .select("id")
    .single();
  if (error || !job) {
    console.error("[fencing-job] not saved:", error?.message);
    return null;
  }
  if (chosen.length > 0) {
    const { error: matchError } = await admin.from("fencing_job_matches").insert(
      chosen.map((m, i) => ({
        job_id: job.id,
        listing_id: m.fencer.listing_id,
        rank: i + 1,
        distance_km: m.distance_km,
        token: newShortToken(),
      }))
    );
    if (matchError) {
      console.error("[fencing-job] fencers not saved:", matchError.message);
      await admin.from("fencing_jobs").delete().eq("id", job.id);
      return null;
    }
  }
  return farmer_token;
}

// ------------------------------------------------------------------------ reading

export type ReplyRow = {
  reply_kind: string | null;
  reply_price: number | string | null;
  reply_per: string | null;
  reply_call_on: string | null;
  reply_call_part: string | null;
};

export function replyFrom(r: ReplyRow): JobReply | null {
  if (r.reply_kind === "price" && r.reply_price !== null) {
    return { kind: "price", price: Number(r.reply_price), per: r.reply_per === "metre" ? "metre" : "job" };
  }
  if (r.reply_kind === "call" && r.reply_call_on) {
    return { kind: "call", on: r.reply_call_on, part: (r.reply_call_part ?? "morning") as CallPart };
  }
  return null;
}

export type FarmerMatch = {
  rank: number;
  title: string;
  href: string;
  town: string;
  distance_km: number | null;
  confirmed: Pick<ConfirmedFencer, "confirmed_on" | "skills" | "work_types" | "travel_km" | "photo_urls" | "jobs_done" | "phone_checked_on" | "rating_count" | "rating_total"> | null;
  /** Null once they've asked to be left alone, or the job is old. */
  mobile: { display: string; e164: string } | null;
  /** Only when there's no mobile: a number to ring. */
  landline: { display: string; e164: string } | null;
  text: string;
  texted: boolean;
  reply: JobReply | null;
  finished: boolean;
  /** They saw it on the jobs board and put their hand up. */
  from_board: boolean;
  /** They answered this job, so the farmer can rate them. */
  can_rate: boolean;
};

export type FarmerView = {
  role: "farmer";
  token: string;
  reference: string;
  words: JobWords;
  matches: FarmerMatch[];
  answer: { outcome: string | null; rank: number | null; metres: number | null; cost: number | null };
  rating: { stars: number; words: string | null } | null;
  materials_asked: boolean;
  on_board: boolean;
};

export type FencerView = {
  role: "fencer";
  token: string;
  words: JobWords;
  title: string;
  slug: string;
  distance_km: number | null;
  mobile: string | null;
  /** They can still answer. */
  open: boolean;
  reply: JobReply | null;
  needs_check: boolean;
  finished: boolean;
  stopped: boolean;
  /** Only for someone who took it up from the jobs board, while it's open. */
  farmer: { name: string; mobile: { display: string; e164: string } } | null;
  details: Pick<ConfirmedFencer, "skills" | "work_types" | "travel_km" | "public_phone" | "about"> | null;
};

const JOB_COLUMNS =
  "id, reference, created_at, work, notes, board_name, board_mobile, board_at, skill, postcode, metres, timing, farmer_token, poster_ip, outcome, outcome_listing_id, outcome_metres, outcome_cost, materials_asked_at";
const MATCH_COLUMNS =
  "job_id, listing_id, rank, distance_km, token, text_tapped_at, replied_at, reply_kind, reply_price, reply_per, reply_call_on, reply_call_part, needs_check, done_at";

export type JobRecord = JobWords & {
  id: string;
  reference: string;
  created_at: string;
  farmer_token: string;
  poster_ip: string | null;
  board_name: string | null;
  board_mobile: string | null;
  board_at: string | null;
  outcome: string | null;
  outcome_listing_id: string | null;
  outcome_metres: number | null;
  outcome_cost: number | string | null;
  materials_asked_at: string | null;
};

export type MatchRecord = ReplyRow & {
  job_id: string;
  listing_id: string;
  rank: number;
  distance_km: number | null;
  token: string;
  text_tapped_at: string | null;
  replied_at: string | null;
  needs_check: boolean;
  done_at: string | null;
};

const wordsOf = (j: JobWords): JobWords => ({ work: j.work, notes: j.notes, skill: j.skill, postcode: j.postcode, metres: j.metres, timing: j.timing });
/** Ranks above this came from the jobs board. */
export const PICKED_RANKS = 3;
const isRecent = (j: { created_at: string }): boolean => Date.parse(j.created_at) > Date.now() - JOB_OPEN_DAYS * DAY;

export async function jobByFarmerToken(admin: SupabaseClient, token: string): Promise<JobRecord | null> {
  if (!isShortToken(token)) return null;
  const { data } = await admin.from("fencing_jobs").select(JOB_COLUMNS).eq("farmer_token", token).maybeSingle();
  return data as JobRecord | null;
}

export async function matchByToken(admin: SupabaseClient, token: string): Promise<{ job: JobRecord; match: MatchRecord } | null> {
  if (!isShortToken(token)) return null;
  const { data: match } = await admin.from("fencing_job_matches").select(MATCH_COLUMNS).eq("token", token).maybeSingle();
  if (!match) return null;
  const { data: job } = await admin.from("fencing_jobs").select(JOB_COLUMNS).eq("id", match.job_id).maybeSingle();
  return job ? { job: job as JobRecord, match: match as MatchRecord } : null;
}

export const canAnswer = (job: JobRecord): boolean => isRecent(job) && job.outcome !== "done" && job.outcome !== "not_going_ahead";

export async function farmerView(admin: SupabaseClient, job: JobRecord): Promise<FarmerView | null> {
  const [{ data, error }, rating] = await Promise.all([
    admin.from("fencing_job_matches").select(MATCH_COLUMNS).eq("job_id", job.id).order("rank"),
    ratingFor(admin, job.id),
  ]);
  if (error) return null;
  const rows = (data ?? []) as MatchRecord[];
  const fencers = await pickedFencers(admin, rows.map((r) => r.listing_id));
  if (!fencers) return null;
  const byId = new Map(fencers.map((f) => [f.listing_id, f]));
  const words = wordsOf(job);
  return {
    role: "farmer",
    token: job.farmer_token,
    reference: job.reference,
    words,
    matches: rows.flatMap((r): FarmerMatch[] => {
      const f = byId.get(r.listing_id);
      if (!f) return [];
      return [
        {
          rank: r.rank,
          title: f.title,
          href: f.href,
          town: f.suburb ?? townFor(f.base_postcode) ?? f.base_postcode,
          distance_km: r.distance_km,
          confirmed: f.details && {
            confirmed_on: f.details.confirmed_on,
            skills: f.details.skills,
            work_types: f.details.work_types ?? [],
            phone_checked_on: f.details.phone_checked_on,
            rating_count: f.details.rating_count,
            rating_total: f.details.rating_total,
            travel_km: f.details.travel_km,
            photo_urls: f.details.photo_urls,
            jobs_done: f.details.jobs_done,
          },
          mobile: f.mobile && isRecent(job) ? { display: f.mobile.display, e164: f.mobile.e164 } : null,
          landline: f.landline && isRecent(job) ? { display: f.landline.display, e164: f.landline.e164 } : null,
          text: farmerText(words, jobUrl(r.token)),
          texted: !!r.text_tapped_at,
          reply: replyFrom(r),
          finished: !!r.done_at,
          from_board: r.rank > PICKED_RANKS,
          can_rate: !!r.replied_at && !r.needs_check,
        },
      ];
    }),
    answer: {
      outcome: job.outcome,
      rank: rows.find((r) => r.listing_id === job.outcome_listing_id)?.rank ?? null,
      metres: job.outcome_metres,
      cost: job.outcome_cost === null ? null : Number(job.outcome_cost),
    },
    rating,
    materials_asked: !!job.materials_asked_at,
    on_board: !!job.board_at,
  };
}

export async function fencerView(admin: SupabaseClient, job: JobRecord, match: MatchRecord): Promise<FencerView | null> {
  const [{ data: listing }, { data: priv }, { data: details }] = await Promise.all([
    admin.from("listings").select("title, slug, status").eq("id", match.listing_id).maybeSingle(),
    admin.from("fencer_private").select("stopped_at").eq("listing_id", match.listing_id).maybeSingle(),
    admin.from("confirmed_fencers").select("skills, work_types, travel_km, public_phone, about").eq("listing_id", match.listing_id).maybeSingle(),
  ]);
  if (!listing || listing.status !== "active") return null;
  const stopped = !!priv?.stopped_at;
  const mobile = stopped ? null : await pickedMobile(admin, match.listing_id);
  const boardMobile = match.rank > PICKED_RANKS && job.board_name && canAnswer(job) ? parseAuMobile(job.board_mobile) : null;
  return {
    role: "fencer",
    token: match.token,
    words: wordsOf(job),
    title: listing.title,
    slug: listing.slug,
    distance_km: match.distance_km,
    mobile,
    open: canAnswer(job),
    reply: replyFrom(match),
    needs_check: match.needs_check,
    finished: !!match.done_at,
    stopped,
    farmer: boardMobile ? { name: job.board_name!, mobile: { display: boardMobile.display, e164: boardMobile.e164 } } : null,
    details: details as FencerView["details"],
  };
}

/** The mobile farmers' texts go to for this fencer, as people read it out. */
export async function pickedMobile(admin: SupabaseClient, listingId: string): Promise<string | null> {
  return (await pickedFencers(admin, [listingId]))?.[0]?.mobile?.display ?? null;
}

// --------------------------------------------------------------------- confirming

/**
 * A fencer has answered from their own link (or our team said OK): they're
 * confirmed. Only what they told us is saved. Safe to run again.
 */
export async function confirmFencer(
  admin: SupabaseClient,
  listingId: string,
  told: {
    how: ConfirmedFencer["confirmed_how"];
    skills?: string[];
    /** The kind of fence in the job they just said yes to. */
    also?: string | null;
    work?: string[];
    /** The work in the job they just said yes to. */
    also_work?: string | null;
    travel_km?: number;
    public_phone?: string | null;
    about?: string | null;
    phone_checked_on?: string | null;
  }
): Promise<boolean> {
  const today = sydneyDate();
  const [{ data: listing }, { data: old, error: oldError }] = await Promise.all([
    admin.from("listings").select("slug, postcode, status, expires_at, category:categories(slug)").eq("id", listingId).maybeSingle(),
    admin.from("confirmed_fencers").select("*").eq("listing_id", listingId).maybeSingle(),
  ]);
  if (!listing || oldError) {
    console.error("[confirm] lookup failed:", oldError?.message ?? "listing not found");
    return false;
  }
  const had = (old?.work_types ?? []) as string[];
  const category = (Array.isArray(listing.category) ? listing.category[0] : listing.category) as { slug: string } | null;
  const own = had.length > 0 ? had : [workForCategory(category?.slug)];
  const work_types = told.work ?? (told.also_work ? [...new Set([told.also_work, ...own])].slice(0, MAX_WORK) : had);
  const { error } = await admin.from("confirmed_fencers").upsert({
    listing_id: listingId,
    confirmed_on: old?.confirmed_on ?? today,
    confirmed_how: old?.confirmed_how ?? told.how,
    skills: told.skills ?? [...new Set([...((old?.skills ?? []) as string[]), ...(told.also ? [told.also] : [])])],
    work_types,
    about: told.about !== undefined ? told.about : old?.about ?? null,
    phone_checked_on: told.phone_checked_on ?? old?.phone_checked_on ?? null,
    base_postcode: old?.base_postcode ?? listing.postcode,
    travel_km: told.travel_km ?? old?.travel_km ?? null,
    public_phone: told.public_phone !== undefined ? told.public_phone : old?.public_phone ?? null,
    photo_urls: old?.photo_urls ?? [],
    jobs_done: old?.jobs_done ?? 0,
    last_active_on: today,
  });
  if (error) {
    console.error("[confirm] not saved:", error.message);
    return false;
  }
  await countJobs(admin, listingId);
  const stayUntil = new Date(Date.now() + STAY_LISTED_DAYS * DAY);
  if (listing.status === "active" && new Date(listing.expires_at) < stayUntil) {
    const { error: stayError } = await admin.from("listings").update({ expires_at: stayUntil.toISOString() }).eq("id", listingId);
    if (stayError) console.error("[confirm] expiry not extended:", stayError.message);
  }
  return true;
}

/**
 * How many jobs farmers say this fencer finished. Only jobs the fencer answered
 * count, and not ones waiting for us to look at.
 */
export async function countJobs(admin: SupabaseClient, listingId: string): Promise<void> {
  const { data: answered, error } = await admin
    .from("fencing_job_matches")
    .select("job_id")
    .eq("listing_id", listingId)
    .eq("needs_check", false)
    .not("replied_at", "is", null)
    .limit(1000);
  if (error) return console.error("[jobs-done] count failed:", error.message);
  const { data: done, error: doneError } = await admin
    .from("fencing_jobs")
    .select("id")
    .eq("outcome", "done")
    .eq("outcome_listing_id", listingId)
    .limit(1000);
  if (doneError) return console.error("[jobs-done] count failed:", doneError.message);
  const theirs = new Set((answered ?? []).map((a) => a.job_id as string));
  const jobs_done = (done ?? []).filter((d) => theirs.has(d.id)).length;
  await admin.from("confirmed_fencers").update({ jobs_done }).eq("listing_id", listingId);
}

export const FENCER_PAGES = (slug?: string): string[] => [
  `/services/${FENCING_CATEGORY}`,
  ...(slug ? [`/services/listing/${slug}`] : []),
];

// ------------------------------------------------------------------------- emails

const shell = (body: string, footer: { reference: string; whyAreYouGettingThis: string }) => ({
  text: body + buildTextFooter(footer),
  html: `<div style="font-family:-apple-system,system-ui,sans-serif;max-width:600px;margin:0 auto;padding:16px;color:#111;line-height:1.5;"><pre style="white-space:pre-wrap;font:inherit;">${escapeHtml(body)}</pre>${buildHtmlFooter(footer)}</div>`,
});

/** Tells our own team something is waiting for their OK. Never blocks the person. */
export async function tellTeam(subject: string, lines: string[], reference: string): Promise<void> {
  const body = [...lines, "", `OK it here: ${BASE_URL}/dashboard/admin/fencing-jobs`].join("\n");
  try {
    const res = await sendEmail({
      to: NOTIFICATION_TO,
      subject,
      ...shell(body, { reference, whyAreYouGettingThis: "You run Outback Connections and something is waiting for your OK." }),
    });
    if (!res.ok) console.error("[fencing-job] team email not sent:", res.reason);
  } catch (e) {
    console.error("[fencing-job] team email not sent:", e instanceof Error ? e.message : e);
  }
}

/** "Get the mesh and pickets priced": the farmer's own request, to Daryl. */
export async function sendToDaryl(job: Pick<JobRecord, "reference" | "skill" | "postcode" | "timing">, ask: MaterialsAsk): Promise<boolean> {
  const words: JobWords = { skill: job.skill, postcode: job.postcode, metres: ask.metres, timing: job.timing };
  const body = buildDarylHandoffSummary({
    customerName: "",
    businessName: ask.name,
    suburbOrTown: townFor(job.postcode),
    state: "",
    postcode: job.postcode,
    phone: ask.mobile.display,
    email: null,
    productOrJobNotes: `Mesh and pickets for ${jobWork(words)}. Kind of fence: ${job.skill ? skillLabel(job.skill) : "not sure yet"}.`,
    sourceListingSlugOrPage: `Outback Connections fencing job ${job.reference}`,
    handedBy: "The farmer, from their job page",
  });
  try {
    const res = await sendEmail({
      to: DARYL_SALES_EMAIL,
      subject: `Price mesh and pickets: ${ask.metres.toLocaleString("en-AU")} m near ${placeOf(job.postcode)} (${job.reference})`,
      ...shell(body, {
        reference: job.reference,
        whyAreYouGettingThis: "A farmer posted a fencing job on Outback Connections and asked for the materials to be priced.",
      }),
    });
    if (!res.ok) console.error("[materials] not sent:", res.reason);
    return res.ok;
  } catch (e) {
    console.error("[materials] not sent:", e instanceof Error ? e.message : e);
    return false;
  }
}
