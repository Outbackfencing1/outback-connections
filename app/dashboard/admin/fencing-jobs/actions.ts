"use server";

// What our team can do about fencing jobs: say OK to a new fencer, a photo or an
// answer that looked odd, or take a confirmation back.
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { removePhotos, showPhotos } from "@/lib/fencer-photos";
import type { WaitingDetails } from "@/lib/fencing-job-list";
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
  [PAGE, "/dashboard", ...FENCER_PAGES()].forEach((p) => revalidatePath(p));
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
    // Already listed under the same mobile: that listing gets the details.
    const target = told.same_as ?? listingId;
    if (told.same_as) {
      const { error } = await admin.from("fencer_photos").update({ listing_id: target }).eq("listing_id", listingId);
      if (error) return console.error("[fencing-jobs] photos not moved:", error.message);
    }
    const { error } = await admin
      .from("listings")
      .update(told.same_as ? { status: "deleted_by_admin", canonical_listing_id: target } : { status: "active" })
      .eq("id", listingId);
    if (error) return console.error("[fencing-jobs] entry not put up:", error.message);
    const ok = await confirmFencer(admin, target, {
      how: "self_added",
      skills: told.skills,
      travel_km: told.travel_km,
      public_phone: told.mobile,
    });
    if (!ok) return;
    await showPhotos(admin, target);
  }
  await admin.from("fencer_private").update({ waiting: null }).eq("listing_id", listingId);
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
  const { data: job } = await admin.from("fencing_jobs").select("skill").eq("id", jobId).maybeSingle();
  await confirmFencer(admin, listingId, { how: "job_reply", also: job?.skill });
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
