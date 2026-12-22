// lib/fencing-job-list.ts
// Fencing jobs, and what's waiting for our OK, for our own screens. Callers
// must have checked getStaffAccess() first.
import "server-only";
import { isMissingTable } from "@/lib/fencer-store";
import type { JobReply, JobRow } from "@/lib/fencing-job-intake";
import { replyFrom, type ReplyRow } from "@/lib/fencing-job-server";
import type { JobWords } from "@/lib/job-messages";
import { isPracticeMode } from "@/lib/practice-mode";
import { SAMPLE_JOBS, SAMPLE_WAITING } from "@/lib/sample-fencers";
import { createAdminClient } from "@/lib/supabase/admin";

export type JobListRow = JobRow &
  JobWords & {
    id: string;
    reference: string;
    created_at: string;
    finished_by: string | null;
    materials_asked: boolean;
    fencers: {
      listing_id: string;
      title: string;
      texted: boolean;
      reply: JobReply | null;
      needs_check: boolean;
      finished: boolean;
    }[];
  };

type Photo = { id: string; url: string };

export type WaitingFencer = {
  listing_id: string;
  name: string;
  skills: string[];
  postcode: string;
  travel_km: number;
  mobile: string;
  /** Their number is already on a listing: saying OK updates that one. */
  already_listed: boolean;
  photos: Photo[];
};

export type WaitingPhotos = { listing_id: string; name: string; photos: Photo[] };

export type JobList = {
  state: "ok" | "practice" | "not_ready" | "failed";
  rows: JobListRow[];
  /** Visits where someone started the form. */
  started: number;
  waiting: WaitingFencer[];
  photos: WaitingPhotos[];
};

/** What a self-added fencer told us, kept in fencer_private until our OK. */
export type WaitingDetails = { skills: string[]; travel_km: number; mobile: string; same_as: string | null };

const none = (state: JobList["state"]): JobList => ({ state, rows: [], started: 0, waiting: [], photos: [] });
const first = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
type Title = { title: string } | { title: string }[] | null;

export async function fencingJobs(): Promise<JobList> {
  if (isPracticeMode()) return { state: "practice", rows: [...SAMPLE_JOBS], started: 9, waiting: [...SAMPLE_WAITING], photos: [] };
  const admin = createAdminClient();
  if (!admin) return none("failed");
  const [jobs, starts, waiting, photos] = await Promise.all([
    admin
      .from("fencing_jobs")
      .select(
        `id, reference, created_at, skill, postcode, metres, timing, outcome, outcome_metres, outcome_cost, outcome_listing_id, materials_asked_at,
         matches:fencing_job_matches(listing_id, rank, text_tapped_at, replied_at, reply_kind, reply_price, reply_per, reply_call_on, reply_call_part,
           needs_check, done_at, listing:listings(title))`
      )
      .order("created_at", { ascending: false })
      .limit(1000),
    admin.from("events").select("session_id").eq("event_type", "fencing_job_started").eq("is_bot", false).limit(5000),
    admin
      .from("fencer_private")
      .select("listing_id, waiting, listing:listings(title, postcode)")
      .not("waiting", "is", null)
      .limit(100),
    admin
      .from("fencer_photos")
      .select("id, listing_id, url, listing:listings(title)")
      .eq("status", "waiting")
      .order("created_at", { ascending: true })
      .limit(200),
  ]);
  const failed = jobs.error ?? waiting.error ?? photos.error;
  if (failed) {
    if (isMissingTable(failed)) return none("not_ready");
    console.error("[fencing-jobs] list failed:", failed.message);
    return none("failed");
  }

  type Match = ReplyRow & {
    listing_id: string;
    rank: number;
    text_tapped_at: string | null;
    replied_at: string | null;
    needs_check: boolean;
    done_at: string | null;
    listing: Title;
  };
  const rows = (jobs.data ?? []).map((r): JobListRow => {
    const { matches, outcome_listing_id, materials_asked_at, ...job } = r as unknown as Omit<JobListRow, "fencers"> & {
      matches: Match[] | null;
      outcome_listing_id: string | null;
      materials_asked_at: string | null;
    };
    const picked = [...(matches ?? [])].sort((a, b) => a.rank - b.rank);
    const name = (m: Match) => first(m.listing)?.title ?? "Listing removed";
    const by = picked.find((m) => m.listing_id === outcome_listing_id);
    return {
      ...job,
      texted: picked.some((m) => m.text_tapped_at),
      replied: picked.some((m) => m.replied_at),
      finished_by: by ? name(by) : null,
      materials_asked: !!materials_asked_at,
      fencers: picked.map((m) => ({
        listing_id: m.listing_id,
        title: name(m),
        texted: !!m.text_tapped_at,
        reply: replyFrom(m),
        needs_check: m.needs_check,
        finished: !!m.done_at,
      })),
    };
  });

  const byListing = new Map<string, WaitingPhotos>();
  for (const p of photos.data ?? []) {
    const group: WaitingPhotos = byListing.get(p.listing_id) ?? { listing_id: p.listing_id, name: first(p.listing as Title)?.title ?? "Listing removed", photos: [] };
    group.photos.push({ id: p.id, url: p.url });
    byListing.set(p.listing_id, group);
  }
  const newFencers = (waiting.data ?? []).map((w): WaitingFencer => {
    const listing = first(w.listing as { title: string; postcode: string } | { title: string; postcode: string }[] | null);
    const told = w.waiting as WaitingDetails;
    const theirs = byListing.get(w.listing_id)?.photos ?? [];
    byListing.delete(w.listing_id);
    return {
      listing_id: w.listing_id,
      name: listing?.title ?? "Listing removed",
      postcode: listing?.postcode ?? "",
      skills: told.skills,
      travel_km: told.travel_km,
      mobile: told.mobile,
      already_listed: !!told.same_as,
      photos: theirs,
    };
  });
  return {
    state: "ok",
    rows,
    started: new Set((starts.data ?? []).map((s) => s.session_id)).size,
    waiting: newFencers,
    photos: [...byListing.values()],
  };
}
