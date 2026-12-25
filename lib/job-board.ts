// lib/job-board.ts
// The jobs board: jobs a farmer chose to put up. Everyone sees the work, the
// town and when. The farmer's first name and mobile only go to someone with a
// page of their own that we've looked at, five at most, and only while it's open.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTable } from "@/lib/db-errors";
import { JOB_OPEN_DAYS, PICKED_RANKS } from "@/lib/fencing-job-server";
import type { JobWords } from "@/lib/job-messages";
import { roadKm } from "@/lib/postcode-coords";
import { isPracticeMode } from "@/lib/practice-mode";
import { SAMPLE_BOARD } from "@/lib/sample-fencers";
import { newShortToken } from "@/lib/short-token";
import type { Worker } from "@/lib/worker-link";

export const BOARD_DAYS = 30;
/** People who can take up one job from the board. */
export const BOARD_PLACES = 5;
/** Jobs one person can take up in a day, so nobody collects farmers' numbers. */
const TAKES_A_DAY = 5;

export type BoardJob = JobWords & { reference: string; work: string; board_at: string; places_left: number };

type Row = JobWords & { id: string; reference: string; work: string; board_at: string; created_at: string; outcome: string | null; matches: { rank: number }[] | null };
const COLUMNS = "id, reference, work, notes, skill, postcode, metres, timing, board_at, created_at, outcome, matches:fencing_job_matches(rank)";

const since = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString();
const taken = (r: Row): number => (r.matches ?? []).filter((m) => m.rank > PICKED_RANKS).length;
const open = (r: Row): boolean =>
  (r.outcome === null || r.outcome === "not_yet") && r.created_at > since(JOB_OPEN_DAYS) && r.board_at > since(BOARD_DAYS) && taken(r) < BOARD_PLACES;

/** Only what a stranger may see. */
const toPublic = (r: Row): BoardJob => ({
  reference: r.reference,
  work: r.work,
  notes: r.notes,
  skill: r.skill,
  postcode: r.postcode,
  metres: r.metres,
  timing: r.timing,
  board_at: r.board_at,
  places_left: BOARD_PLACES - taken(r),
});

export async function boardJobs(admin: SupabaseClient | null, filter: { work?: string; near?: string } = {}): Promise<(BoardJob & { distance_km: number | null })[]> {
  let jobs: BoardJob[] = [];
  if (isPracticeMode()) jobs = [...SAMPLE_BOARD];
  else if (admin) {
    const { data, error } = await admin.from("fencing_jobs").select(COLUMNS).gt("board_at", since(BOARD_DAYS)).order("board_at", { ascending: false }).limit(200);
    if (error && !isMissingTable(error)) console.error("[board] list failed:", error.message);
    jobs = ((data ?? []) as unknown as Row[]).filter(open).map(toPublic);
  }
  const placed = jobs
    .filter((j) => !filter.work || j.work === filter.work)
    .map((j) => ({ ...j, distance_km: filter.near ? roadKm(filter.near, j.postcode) : null }));
  return filter.near ? placed.sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999)) : placed;
}

const isReference = (v: string): boolean => /^[A-Z0-9-]{4,40}$/i.test(v);

export async function boardJob(admin: SupabaseClient | null, reference: string): Promise<BoardJob | null> {
  if (isPracticeMode()) return SAMPLE_BOARD.find((j) => j.reference === reference) ?? null;
  if (!admin || !isReference(reference)) return null;
  const { data } = await admin.from("fencing_jobs").select(COLUMNS).eq("reference", reference).not("board_at", "is", null).maybeSingle();
  const row = data as unknown as Row | null;
  return row && open(row) ? toPublic(row) : null;
}

export type Taken = { ok: true; token: string } | { ok: false; why: "gone" | "full" | "too_many" | "trouble" };

/** Someone puts their hand up. Gives them their own private link to the job. */
export async function takeBoardJob(admin: SupabaseClient, reference: string, who: Worker): Promise<Taken> {
  if (!who.trusted || !isReference(reference)) return { ok: false, why: "gone" };
  const { data } = await admin.from("fencing_jobs").select(COLUMNS).eq("reference", reference).not("board_at", "is", null).maybeSingle();
  const job = data as unknown as Row | null;
  if (!job) return { ok: false, why: "gone" };
  const { data: had } = await admin.from("fencing_job_matches").select("token, rank").eq("job_id", job.id).eq("listing_id", who.listing_id).maybeSingle();
  // The farmer was already shown them: same link, no second place used.
  if (had) return { ok: true, token: had.token };
  if (!open(job)) return { ok: false, why: taken(job) >= BOARD_PLACES ? "full" : "gone" };
  const { count, error } = await admin
    .from("fencing_job_matches")
    .select("job_id", { count: "exact", head: true })
    .eq("listing_id", who.listing_id)
    .gt("rank", PICKED_RANKS)
    .gte("created_at", since(1));
  if (error) return { ok: false, why: "trouble" };
  if ((count ?? 0) >= TAKES_A_DAY) return { ok: false, why: "too_many" };
  const token = newShortToken();
  // Two people at once can want the same place. The table lets one have it.
  const used = new Set((job.matches ?? []).map((m) => m.rank));
  for (let rank = PICKED_RANKS + 1; rank <= PICKED_RANKS + BOARD_PLACES; rank++) {
    if (used.has(rank)) continue;
    const { error: insertError } = await admin
      .from("fencing_job_matches")
      .insert({ job_id: job.id, listing_id: who.listing_id, rank, distance_km: roadKm(who.postcode, job.postcode), token });
    if (!insertError) return { ok: true, token };
    if (insertError.code !== "23505") {
      console.error("[board] not taken:", insertError.message);
      return { ok: false, why: "trouble" };
    }
  }
  return { ok: false, why: "full" };
}
