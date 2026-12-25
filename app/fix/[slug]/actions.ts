"use server";

// A business asks us to fix or remove the page we made for it. Taking it down,
// or taking the number off, happens straight away; a person then looks at it on
// /dashboard/admin/listed-numbers and can put it back. Only pages nobody has
// claimed can be changed from here.
import { headers } from "next/headers";
import { isMissingTable } from "@/lib/db-errors";
import { escapeHtml, NOTIFICATION_TO, sendEmail } from "@/lib/email";
import { checkFix, FIX_KINDS } from "@/lib/fix-request";
import { getLockdownState } from "@/lib/lockdown";
import { isPracticeMode } from "@/lib/practice-mode";
import { clientIpFromHeaders } from "@/lib/request-ip";
import { createAdminClient } from "@/lib/supabase/admin";

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";
const HELP = "help@outbackconnections.com.au";
const TROUBLE = `Something went wrong at our end. Try again, or email ${HELP}.`;
/** One person can't take a district off the site. */
const PER_DAY = 3;

export type FixResult = { ok: true; message: string } | { ok: false; errors: Record<string, string> };
const no = (message: string): FixResult => ({ ok: false, errors: { _: message } });

const DONE = {
  take_down: "Done. Your page is off the site.",
  hide_number: "Done. Your number is off the page.",
  fix: "Thanks. We'll look at it and fix the page.",
} as const;

export async function sendFix(slug: string, fd: FormData): Promise<FixResult> {
  const checked = checkFix({ kind: fd.get("kind"), message: fd.get("message"), reply_to: fd.get("reply_to") });
  if (!checked.ok) return { ok: false, errors: checked.errors };
  const ask = checked.value;
  if (isPracticeMode() || String(fd.get("website") ?? "") !== "") return { ok: true, message: DONE[ask.kind] };
  if ((await getLockdownState()).active) return no(`This is paused for now. Email ${HELP}.`);
  const admin = createAdminClient();
  if (!admin || typeof slug !== "string") return no(TROUBLE);

  const { data: listing } = await admin
    .from("listings")
    .select("id, title")
    .eq("slug", slug)
    // A page that has run out can still be opened, so it can still be removed.
    .in("status", ["active", "expired"])
    .eq("data_source", "scraped")
    .is("user_id", null)
    .maybeSingle();
  if (!listing) return no("That page isn't up any more.");

  const ip = clientIpFromHeaders(await headers());
  if (ip) {
    const { count } = await admin
      .from("listing_fix_requests")
      .select("id", { count: "exact", head: true })
      .eq("ip", ip)
      .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
    if ((count ?? 0) >= PER_DAY) return no(`That's a few in one day. Email ${HELP} and we'll sort the rest.`);
  }
  // Written down first: nothing comes off the site without a record of who asked.
  const { data: request, error } = await admin.from("listing_fix_requests").insert({ listing_id: listing.id, ...ask, ip }).select("id").single();
  if (error || !request) {
    if (!isMissingTable(error)) console.error("[fix] not saved:", error?.message);
    return no(TROUBLE);
  }
  // Their page, the business behind it and the number, in one step we can undo.
  // No revalidatePath: it would redraw this form as "not found" before they
  // read that it worked, and the pages are never cached.
  if (ask.kind !== "fix") {
    const { data: applied, error: applyError } = await admin.rpc("apply_fix_request", { p_id: request.id });
    if (applyError || applied !== true) {
      console.error("[fix] not applied:", applyError?.message ?? request.id);
      return no(TROUBLE);
    }
  }

  const text = [
    `${FIX_KINDS.find((k) => k.value === ask.kind)?.label}: ${listing.title}`,
    ask.message ? `\n${ask.message}` : "",
    ask.reply_to ? `\nReply to: ${ask.reply_to}` : "",
    `\nSee it and finish it off: ${BASE_URL}/dashboard/admin/listed-numbers`,
  ].join("\n");
  await sendEmail({
    to: NOTIFICATION_TO,
    subject: `A business asked us to change its page: ${listing.title}`,
    text,
    html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
  }).catch((e) => console.error("[fix] team email failed:", e));
  return { ok: true, message: DONE[ask.kind] };
}
