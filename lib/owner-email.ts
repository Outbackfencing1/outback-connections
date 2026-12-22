// lib/owner-email.ts
// Where to email the owner of a claimed business. Its listing may have no email
// (we don't publish the one we found), so use the owner's profile, then their
// confirmed sign-in email. Never the scraped one.
import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

export async function ownerEmail(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  ownerId: string | null
): Promise<string | null> {
  if (!ownerId) return null;
  try {
    const { data: profile } = await admin
      .from("user_profiles")
      .select("contact_email")
      .eq("user_id", ownerId)
      .maybeSingle();
    if (profile?.contact_email) return profile.contact_email as string;
    const { data: account } = await admin.auth.admin.getUserById(ownerId);
    return account?.user?.email_confirmed_at ? account.user.email ?? null : null;
  } catch (e) {
    console.error("[owner-email] lookup failed:", e);
    return null;
  }
}
