// lib/fencing-job-list.ts
// Farmers' fencing jobs for our own screens. Callers must have checked
// getStaffAccess() first. A farmer's mobile is only included while our team
// still has to ring around for them.
import "server-only";
import { isMissingTable } from "@/lib/fencer-store";
import { isPracticeMode } from "@/lib/practice-mode";
import { SAMPLE_JOBS, type JobListRow } from "@/lib/sample-fencers";
import { createAdminClient } from "@/lib/supabase/admin";

export type JobList = { rows: JobListRow[]; state: "ok" | "practice" | "not_ready" | "failed" };

export async function fencingJobs(): Promise<JobList> {
  if (isPracticeMode()) return { rows: [...SAMPLE_JOBS], state: "practice" };
  const admin = createAdminClient();
  if (!admin) return { rows: [], state: "failed" };
  const { data, error } = await admin
    .from("fencing_jobs")
    .select(
      `id, reference, created_at, skill, details, postcode, mobile, status, followup_sent_at,
       outcome, outcome_metres, outcome_cost,
       matches:fencing_job_matches(rank, listing:listings(title))`
    )
    .neq("status", "awaiting_code")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) {
    if (isMissingTable(error)) return { rows: [], state: "not_ready" };
    console.error("[fencing-jobs] list failed:", error.message);
    return { rows: [], state: "failed" };
  }
  const rows = (data ?? []).map((r) => {
    const { matches, ...job } = r as unknown as JobListRow & {
      matches: { rank: number; listing: { title: string } | { title: string }[] | null }[] | null;
    };
    const waiting = job.status === "needs_help" || job.status === "verified";
    return {
      ...job,
      mobile: waiting ? job.mobile : null,
      fencers: [...(matches ?? [])]
        .sort((a, b) => a.rank - b.rank)
        .map((m) => (Array.isArray(m.listing) ? m.listing[0] : m.listing)?.title ?? "Listing removed"),
    };
  });
  return { rows, state: "ok" };
}
