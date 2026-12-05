// lib/signup-attribution.ts
// Where a new account came from: the utm_ tags it arrived with (an ad, the
// /fencer QR code on an order insert, a Facebook post). Saved once, at sign-up,
// on user_profiles.signup_utm and as a "signup" event, so contractor sign-ups
// can be counted per campaign. Tags are cleaned by lib/utm.ts (no emails or
// phone numbers). Best-effort: a failure here never blocks a sign-up.
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logEvent } from "@/lib/analytics";
import { hasUtm, pickUtm, type Utm } from "@/lib/utm";

export async function recordSignupAttribution(args: {
  userId: string;
  utm: Utm;
  /** password = signed in at once; email_link = confirmed via the emailed link (magic link or confirm) */
  method: "password" | "email_link";
}): Promise<void> {
  const utm = pickUtm(args.utm as Record<string, string>);
  const admin = createAdminClient();
  if (admin && hasUtm(utm)) {
    // Never overwrite: the first campaign that brought them in is the one that counts.
    const { error } = await admin
      .from("user_profiles")
      .update({ signup_utm: utm })
      .eq("user_id", args.userId)
      .is("signup_utm", null);
    if (error) console.error("[signup-attribution] user_profiles update failed:", error.message);
  }
  await logEvent({
    eventType: "signup",
    entityType: "user",
    entityId: args.userId,
    userId: args.userId,
    properties: { method: args.method, ...utm },
  });
}
