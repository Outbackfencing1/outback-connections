// lib/guest-contact.ts
// The mobile of a job posted without an account lives only in the private
// guest_post_contacts table (service role), never in listings.contact_phone:
// the public API key can read that column, so a mobile there would be public
// whatever the page shows. Detail pages call this only for a SIGNED-IN viewer
// of a live quick post, the same people who see a member's phone.
// Server only (service role).
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseAuMobile } from "@/lib/au-mobile";

export async function guestPosterMobile(listingId: string): Promise<string | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data, error } = await admin
    .from("guest_post_contacts")
    .select("mobile")
    .eq("listing_id", listingId)
    .maybeSingle();
  if (error) {
    console.error("[guest-contact] lookup failed:", error.message);
    return null;
  }
  return parseAuMobile(data?.mobile)?.display ?? null;
}
