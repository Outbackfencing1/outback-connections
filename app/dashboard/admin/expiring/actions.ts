"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  MAX_PER_SAVE,
  checkedListingUpdate,
  directoryCheckNote,
  expiringCutoff,
  renewalBlocker,
  renewedUntil,
  type RenewableRow,
} from "@/lib/directory-renewal";
import { outreachMarks } from "@/lib/directory-checks";
import { formatAustralianShortDate } from "@/lib/trust";

const InputSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(MAX_PER_SAVE),
  result: z.enum(["trading", "not_found"]),
});

export type RecordCheckResult = { ok: boolean; message: string };

type BusinessRef = { id: string; claim_status: string | null; status: string | null };
type Row = Omit<RenewableRow, "business"> & {
  id: string;
  title: string;
  expires_at: string;
  metadata: unknown;
  businesses: BusinessRef | BusinessRef[] | null;
};

/**
 * Records that a staff member looked at each entry's source today. "trading"
 * keeps it up; "not_found" leaves it to lapse. Staff-gated here as well as on
 * the page, because a server action can be called on its own.
 */
export async function recordDirectoryCheck(
  input: z.input<typeof InputSchema>
): Promise<RecordCheckResult> {
  // Count before parsing: zod 3 reads every item of an oversized list before it
  // says no (GHSA-mrhx-c7xc-m3w5), and this runs before the staff check.
  const tooMany = Array.isArray(input?.ids) && input.ids.length > MAX_PER_SAVE;
  const parsed = tooMany ? null : InputSchema.safeParse(input);
  if (!parsed?.success) {
    return { ok: false, message: `Tick between 1 and ${MAX_PER_SAVE} entries.` };
  }

  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, message: "Sign in again." };
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("is_admin, is_staff")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (!(profile?.is_admin || profile?.is_staff)) {
    return { ok: false, message: "Staff and admins only." };
  }

  const admin = createAdminClient();
  if (!admin) return { ok: false, message: "This environment can't save changes." };

  const ids = Array.from(new Set(parsed.data.ids));
  const { data, error } = await admin
    .from("listings")
    .select(
      "id, title, expires_at, data_source, source_platform, user_id, status, under_review, flag_count, canonical_listing_id, metadata, businesses(id, claim_status, status)"
    )
    .in("id", ids);
  if (error) {
    console.error("[expiring] read failed:", error.message);
    return { ok: false, message: "Couldn't load those entries. Nothing was changed." };
  }

  const rows = (data ?? []) as Row[];
  const businessOf = (row: Row) =>
    Array.isArray(row.businesses) ? row.businesses[0] ?? null : row.businesses;
  const marks = await outreachMarks(admin);
  if (!marks) {
    return { ok: false, message: "Couldn't check who asked not to be contacted. Nothing was changed." };
  }

  const now = new Date();
  const until = formatAustralianShortDate(renewedUntil(now).toISOString());
  const problems: string[] = [];
  let saved = 0;

  for (const row of rows) {
    const business = businessOf(row);
    // A page left open: someone else has since checked it and kept it up.
    const alreadyKept =
      parsed.data.result === "not_found" && new Date(row.expires_at) > expiringCutoff(now)
        ? "Someone has already kept it up."
        : null;
    const blocker =
      renewalBlocker({
        ...row,
        business,
        outreach_status: business ? marks.get(business.id) : null,
      }) ?? alreadyKept;
    if (blocker || !business) {
      problems.push(`${row.title}: ${blocker ?? "The business is hidden."}`);
      continue;
    }

    // The filters repeat the rules that can change between the read and here.
    const { data: updated, error: updateError } = await admin
      .from("listings")
      .update(checkedListingUpdate(parsed.data.result, row.metadata, now))
      .eq("id", row.id)
      .eq("data_source", "scraped")
      .is("user_id", null)
      .eq("status", row.status)
      .eq("flag_count", 0)
      .not("under_review", "is", true)
      .is("canonical_listing_id", null)
      .select("id");
    if (updateError || !updated || updated.length === 0) {
      if (updateError) console.error("[expiring] update failed:", row.id, updateError.message);
      problems.push(`${row.title}: couldn't be saved, try it again.`);
      continue;
    }
    saved += 1;

    if (parsed.data.result === "trading") {
      const { error: sourceError } = await admin
        .from("listing_sources")
        .update({ last_seen_at: now.toISOString() })
        .eq("listing_id", row.id);
      if (sourceError) console.error("[expiring] source date failed:", row.id, sourceError.message);
    }

    // Who checked it goes in the staff-only history, not on the public listing.
    const { error: historyError } = await admin.from("business_outreach_events").insert({
      business_id: business.id,
      actor_user_id: userData.user.id,
      action: "note",
      note:
        parsed.data.result === "trading"
          ? directoryCheckNote(`source looked at, still trading. Listing kept up until ${until}.`)
          : directoryCheckNote("couldn't confirm it is still trading. Listing left to lapse."),
    });
    if (historyError) console.error("[expiring] history failed:", row.id, historyError.message);
  }

  const missing = ids.length - rows.length;
  if (missing > 0) problems.push(`${missing} not found.`);

  revalidatePath("/dashboard/admin/expiring");
  revalidatePath("/services");
  revalidatePath("/freight");

  const done =
    parsed.data.result === "trading"
      ? `${saved} kept up until ${until}.`
      : `${saved} marked as couldn't confirm.`;
  return {
    ok: problems.length === 0,
    message: problems.length === 0 ? done : `${done} Not saved: ${problems.join(" ")}`,
  };
}
