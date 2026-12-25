// lib/job-ratings.ts
// Ratings, with the guard against fake ones: a rating can only come from the
// private page of a farmer whose job that person answered, one a job, and
// nobody sees it until one of us has looked. A person's own word never counts.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTable } from "@/lib/db-errors";
import type { Rating } from "@/lib/fencing-job-intake";
import { placeOf } from "@/lib/job-messages";

/** What this farmer already said, for their own page. */
export async function ratingFor(admin: SupabaseClient, jobId: string): Promise<Rating | null> {
  const { data } = await admin.from("job_ratings").select("stars, words").eq("job_id", jobId).maybeSingle();
  return (data as Rating | null) ?? null;
}

/** Adds up the ratings we've looked at. Safe to run again. */
export async function countRatings(admin: SupabaseClient, listingId: string): Promise<void> {
  const { data, error } = await admin.from("job_ratings").select("stars").eq("listing_id", listingId).eq("status", "shown").limit(1000);
  if (error) return console.error("[ratings] count failed:", error.message);
  const stars = (data ?? []).map((r) => r.stars as number);
  const { error: saveError } = await admin
    .from("confirmed_fencers")
    .update({ rating_count: stars.length, rating_total: stars.reduce((a, b) => a + b, 0) })
    .eq("listing_id", listingId);
  if (saveError) console.error("[ratings] total not saved:", saveError.message);
}

/**
 * Saves, changes or drops the rating on a job. `listingId` is who the farmer says
 * did it; null (someone else, or not done) drops any rating. A changed rating
 * goes back to waiting for us. Returns true only when there's a new one to look at.
 */
export async function saveRating(
  admin: SupabaseClient,
  job: { id: string; postcode: string },
  listingId: string | null,
  rating: Rating | null
): Promise<boolean> {
  const { data: old, error: oldError } = await admin.from("job_ratings").select("listing_id, stars, words, status").eq("job_id", job.id).maybeSingle();
  if (oldError) {
    console.error("[ratings] lookup failed:", oldError.message);
    return false;
  }
  if (old && old.listing_id === listingId && (!rating || (old.stars === rating.stars && (old.words ?? null) === rating.words))) return false;
  let allowed = false;
  if (listingId && rating) {
    const { data: match } = await admin
      .from("fencing_job_matches")
      .select("job_id")
      .eq("job_id", job.id)
      .eq("listing_id", listingId)
      .eq("needs_check", false)
      .not("replied_at", "is", null)
      .maybeSingle();
    allowed = !!match;
  }
  if (allowed && rating) {
    const { error } = await admin
      .from("job_ratings")
      .upsert({ job_id: job.id, listing_id: listingId, stars: rating.stars, words: rating.words, signed: `Farmer near ${placeOf(job.postcode)}`, status: "waiting" });
    if (error) {
      console.error("[ratings] not saved:", error.message);
      return false;
    }
  } else if (old) {
    await admin.from("job_ratings").delete().eq("job_id", job.id);
  }
  if (old?.status === "shown") await countRatings(admin, old.listing_id);
  return allowed;
}

export type ShownRating = { stars: number; words: string | null; signed: string; rated_on: string };

/** For the person's own page. Newest first. */
export async function shownRatings(client: SupabaseClient, listingId: string): Promise<ShownRating[]> {
  const { data, error } = await client
    .from("job_ratings")
    .select("stars, words, signed, rated_on")
    .eq("listing_id", listingId)
    .eq("status", "shown")
    .order("rated_on", { ascending: false })
    .limit(20);
  if (error && !isMissingTable(error)) console.error("[ratings] read failed:", error.message);
  return (data ?? []) as ShownRating[];
}
