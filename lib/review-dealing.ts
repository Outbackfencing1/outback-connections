// lib/review-dealing.ts
// Who may review somebody: only a person whose quote request we passed on to
// that business. Being signed in proves nothing, and the old one-tap vouch
// asked for nothing at all. Ratings after a posted job are in lib/job-ratings.ts.
import "server-only";
import type { User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

type Target = { listingId?: string | null; userId?: string | null; businessId?: string | null };

/** The listing they asked, or null when we have no record of a dealing. */
export async function dealingListing(viewer: Pick<User, "email" | "email_confirmed_at"> | null, target: Target): Promise<string | null> {
  const email = viewer?.email_confirmed_at ? viewer.email?.trim().toLowerCase() : null;
  const admin = email ? createAdminClient() : null;
  if (!admin || !email) return null;
  const { data: asked, error } = await admin
    .from("listing_enquiries")
    .select("listing_id, listing:listings(user_id, business_id)")
    .eq("email", email)
    .not("forwarded_at", "is", null)
    .neq("status", "spam")
    .limit(200);
  if (error) {
    console.error("[review] dealing lookup failed:", error.message);
    return null;
  }
  const found = (asked ?? []).find((a) => {
    const l = (Array.isArray(a.listing) ? a.listing[0] : a.listing) as { user_id: string | null; business_id: string | null } | null;
    return (
      (!!target.listingId && a.listing_id === target.listingId) ||
      (!!target.businessId && l?.business_id === target.businessId) ||
      (!!target.userId && l?.user_id === target.userId)
    );
  });
  return found?.listing_id ?? null;
}
