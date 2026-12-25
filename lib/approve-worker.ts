// lib/approve-worker.ts
// Puts up somebody who added themselves: after our team said OK, or after they
// typed in the code we texted to their mobile.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sydneyDate } from "@/lib/fencers";
import { confirmFencer } from "@/lib/fencing-job-server";
import type { WaitingDetails } from "@/lib/fencing-job-list";

/** The listing that is now theirs, or null when it didn't work. */
export async function approveWorker(admin: SupabaseClient, listingId: string, told: WaitingDetails, phoneChecked: boolean): Promise<string | null> {
  // Already listed under the same mobile: that listing gets the details, the
  // photos and their private link.
  const target = told.same_as ?? listingId;
  if (told.same_as) {
    const { error } = await admin.from("fencer_photos").update({ listing_id: target }).eq("listing_id", listingId);
    if (error) {
      console.error("[approve] photos not moved:", error.message);
      return null;
    }
    await admin.from("work_calendar_links").delete().eq("listing_id", target);
    const { error: linkError } = await admin.from("work_calendar_links").update({ listing_id: target }).eq("listing_id", listingId);
    if (linkError) console.error("[approve] link not moved:", linkError.message);
  }
  const { error } = await admin
    .from("listings")
    .update(told.same_as ? { status: "deleted_by_admin", canonical_listing_id: target } : { status: "active" })
    .eq("id", listingId);
  if (error) {
    console.error("[approve] entry not put up:", error.message);
    return null;
  }
  const ok = await confirmFencer(admin, target, {
    how: "self_added",
    skills: told.skills,
    work: told.work,
    about: told.about,
    travel_km: told.travel_km,
    public_phone: told.mobile,
    phone_checked_on: phoneChecked ? sydneyDate() : null,
  });
  if (!ok) return null;
  await admin.from("fencer_private").update({ waiting: null }).eq("listing_id", listingId);
  return target;
}
