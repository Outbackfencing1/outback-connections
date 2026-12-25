"use server";

// What our team can do about fencing jobs: say OK to a new fencer, a photo or an
// answer that looked odd, or take a confirmation back.
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { removePhotos, showPhotos } from "@/lib/fencer-photos";
import type { WaitingDetails } from "@/lib/fencing-job-list";
import { approveWorker } from "@/lib/approve-worker";
import { countRatings } from "@/lib/job-ratings";
import { confirmFencer, countJobs, FENCER_PAGES } from "@/lib/fencing-job-server";
import { isPracticeMode } from "@/lib/practice-mode";
import { getStaffAccess } from "@/lib/staff-access";
import { createAdminClient } from "@/lib/supabase/admin";

const PAGE = "/dashboard/admin/fencing-jobs";
const isId = (v: string): boolean => /^[0-9a-f-]{36}$/i.test(v);

async function staffAdmin(): Promise<SupabaseClient | null> {
  if (isPracticeMode()) return null;
  return (await getStaffAccess()).ok ? createAdminClient() : null;
}

function refresh() {
  [PAGE, "/dashboard", "/jobs", ...FENCER_PAGES()].forEach((p) => revalidatePath(p));
}

const id = (fd: FormData, name: string): string | null => {
  const v = String(fd.get(name) ?? "");
  return isId(v) ? v : null;
};

/** A fencer who added themselves: put them on the site, or take the entry down. */
export async function decideFencer(fd: FormData): Promise<void> {
  const admin = await staffAdmin();
  const listingId = id(fd, "listing_id");
  if (!admin || !listingId) return;
  const { data: row } = await admin.from("fencer_private").select("waiting").eq("listing_id", listingId).maybeSingle();
  const told = row?.waiting as WaitingDetails | null | undefined;
  if (!told) return;

  if (fd.get("ok") !== "yes") {
    await removePhotos(admin, { listingId });
    const { error } = await admin.from("listings").update({ status: "deleted_by_admin" }).eq("id", listingId);
    if (error) return console.error("[fencing-jobs] entry not taken down:", error.message);
  } else {
    const target = await approveWorker(admin, listingId, told, false);
    if (!target) return;
    await showPhotos(admin, target);
  }
  await admin.from("fencer_private").update({ waiting: null }).eq("listing_id", listingId);
  refresh();
}

/** A farmer's rating: show it, or leave it out for good. */
export async function decideRating(fd: FormData): Promise<void> {
  const admin = await staffAdmin();
  const jobId = id(fd, "job_id");
  if (!admin || !jobId) return;
  const { data, error } = await admin
    .from("job_ratings")
    .update({ status: fd.get("ok") === "yes" ? "shown" : "removed" })
    .eq("job_id", jobId)
    .eq("status", "waiting")
    .select("listing_id");
  if (error || !data?.length) return;
  await countRatings(admin, data[0].listing_id);
  refresh();
}

/** Photos a confirmed fencer sent: show them all, or delete one. */
export async function decidePhotos(fd: FormData): Promise<void> {
  const admin = await staffAdmin();
  const listingId = id(fd, "listing_id");
  const photoId = id(fd, "photo_id");
  if (!admin) return;
  if (photoId) await removePhotos(admin, { id: photoId });
  else if (listingId) await showPhotos(admin, listingId);
  refresh();
}

/** An answer sent from the same phone or connection as the job. */
export async function okAnswer(fd: FormData): Promise<void> {
  const admin = await staffAdmin();
  const listingId = id(fd, "listing_id");
  const jobId = id(fd, "job_id");
  if (!admin || !listingId || !jobId) return;
  const { data, error } = await admin
    .from("fencing_job_matches")
    .update({ needs_check: false })
    .eq("job_id", jobId)
    .eq("listing_id", listingId)
    .eq("needs_check", true)
    .select("job_id");
  if (error || !data?.length) return;
  const { data: job } = await admin.from("fencing_jobs").select("skill, work").eq("id", jobId).maybeSingle();
  await confirmFencer(admin, listingId, { how: "job_reply", also: job?.skill, also_work: job?.work });
  refresh();
}

/** It wasn't them after all: back to the plain list, photos gone. */
export async function undoConfirm(fd: FormData): Promise<void> {
  const admin = await staffAdmin();
  const listingId = id(fd, "listing_id");
  if (!admin || !listingId) return;
  await removePhotos(admin, { listingId });
  await admin.from("fencing_job_matches").update({ needs_check: true }).eq("listing_id", listingId).not("replied_at", "is", null);
  const { error } = await admin.from("confirmed_fencers").delete().eq("listing_id", listingId);
  if (error) console.error("[fencing-jobs] not undone:", error.message);
  await countJobs(admin, listingId);
  refresh();
}
