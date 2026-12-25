// lib/ad-results.ts — SERVER-ONLY.
// Notes that a visit from one of our Google ads led to something, if the
// visitor said that was OK. Holds the click ID, what kind of result and when.
// Never who they are, or which job, business or profile it was.
import "server-only";
import { cookies, headers } from "next/headers";
import { AD_COOKIE, parseAdCookie } from "@/lib/ad-click";
import { isPracticeMode } from "@/lib/practice-mode";
import { createAdminClient } from "@/lib/supabase/admin";

export type AdResult = "job" | "quote" | "worker";

/** Only from a server action or route. Never throws: a farmer's job matters more. */
export async function recordAdResult(kind: AdResult): Promise<void> {
  try {
    if (isPracticeMode()) return;
    const jar = await cookies();
    if (jar.get("oc_internal")?.value === "1") return;
    // A privacy signal switched on after a yes is a no.
    const h = await headers();
    if (h.get("sec-gpc") === "1" || h.get("dnt") === "1") return;
    const answer = parseAdCookie(jar.get(AD_COOKIE)?.value);
    if (!answer?.ok) return;
    const admin = createAdminClient();
    if (!admin) return;
    // One of each kind per click, however many jobs they post.
    const { error } = await admin.from("ad_results").upsert(
      {
        kind,
        click_param: answer.click.param,
        click_id: answer.click.id,
        clicked_at: answer.clickedAt.toISOString(),
      },
      { onConflict: "kind,click_id", ignoreDuplicates: true }
    );
    if (error) console.error("[ad-results] not saved:", error.message);
  } catch (e) {
    console.error("[ad-results] failed:", e);
  }
}
