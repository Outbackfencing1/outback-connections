// lib/request-notify.ts
// When a farmer posts a job request, tell the listed businesses that could
// do it. Only CLAIMED businesses are told (they opted in by claiming), at
// their listing's email or the owner's own; unclaimed rows are never emailed
// automatically. Same region first, then same state. Capped. Best-effort:
// a notification failure never blocks the post.
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildHtmlFooter, buildTextFooter, escapeHtml, sendEmail } from "@/lib/email";
import { ownerEmail } from "@/lib/owner-email";
import { regionsForPostcodes } from "@/lib/regions";

const BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";
const MAX_NOTIFY = 20;

export async function notifyProvidersOfRequest(args: {
  categoryId: string;
  categoryLabel: string;
  postcode: string;
  title: string;
  slug: string;
  reference: string;
  /** Who posted it, so they aren't told about their own request. */
  posterId: string;
}): Promise<{ notified: number }> {
  const admin = createAdminClient();
  if (!admin) return { notified: 0 };

  const { data: offerings } = await admin
    .from("listings")
    .select(
      `id, postcode, contact_email, title, user_id,
       business:businesses!inner(claim_status, claimed_by)`
    )
    .eq("kind", "service_offering")
    .eq("category_id", args.categoryId)
    .eq("status", "active")
    .gt("expires_at", new Date().toISOString())
    .neq("business.claim_status", "unclaimed")
    .limit(500);
  type Biz = { claimed_by: string | null };
  const rows = ((offerings ?? []) as {
    id: string;
    postcode: string;
    contact_email: string | null;
    title: string;
    user_id: string | null;
    business: Biz | Biz[] | null;
  }[])
    .map((r) => {
      const biz = Array.isArray(r.business) ? r.business[0] : r.business;
      return { ...r, owner: r.user_id ?? biz?.claimed_by ?? null };
    })
    // Without an email or an owner there is nobody to tell.
    .filter((r) => (r.contact_email || r.owner) && r.owner !== args.posterId);
  if (rows.length === 0) return { notified: 0 };

  const regionMap = await regionsForPostcodes([args.postcode, ...rows.map((r) => r.postcode)]);
  const target = regionMap.get(args.postcode);
  const sameRegion = rows.filter((r) => {
    const reg = regionMap.get(r.postcode);
    return !!target && !!reg && reg.region_name === target.region_name && reg.state === target.state;
  });
  const sameState = rows.filter((r) => {
    const reg = regionMap.get(r.postcode);
    return !!target && !!reg && reg.state === target.state && !sameRegion.includes(r);
  });
  const nearestFirst = [...sameRegion, ...sameState];
  const seen = new Set<string>();

  const requestUrl = `${BASE_URL}/services/listing/${args.slug}`;
  const where = target ? `${target.region_name}, ${target.state}` : `postcode ${args.postcode}`;
  const why = `Your business has a claimed ${args.categoryLabel.toLowerCase()} listing on Outback Connections, and a job request was posted in your area.`;
  const footer = { reference: args.reference, whyAreYouGettingThis: why };

  let emailed = 0;
  let notified = 0;
  for (const r of nearestFirst) {
    // The cap counts people emailed, not rows tried: an owner with no address,
    // or one already told, mustn't take somebody else's place.
    if (emailed >= MAX_NOTIFY) break;
    // One email each, even if their listings have different addresses.
    if (r.owner && seen.has(r.owner)) continue;
    const to = r.contact_email || (await ownerEmail(admin, r.owner));
    if (!to || seen.has(to.toLowerCase())) continue;
    seen.add(to.toLowerCase());
    if (r.owner) seen.add(r.owner);
    emailed++;
    const text = [
      `G'day,`,
      ``,
      `A job request just went up near ${where}:`,
      `${args.title}`,
      ``,
      `See the details and contact them here (sign in to see their contact details):`,
      requestUrl,
      ``,
      `You're getting this because ${r.title} is listed in ${args.categoryLabel}. Requests go to the listed businesses in the same region first.`,
    ].join("\n") + buildTextFooter(footer);
    const html = `<div style="font-family:-apple-system,system-ui,sans-serif;max-width:600px;margin:0 auto;padding:16px;color:#111;line-height:1.5;">
<p>G'day,</p>
<p>A job request just went up near <strong>${escapeHtml(where)}</strong>:</p>
<p><strong>${escapeHtml(args.title)}</strong></p>
<p><a href="${escapeHtml(requestUrl)}" style="display:inline-block;background:#15803d;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600;">See the request</a><br>
<span style="font-size:0.9em;color:#555;">Sign in to see their contact details.</span></p>
<p style="font-size:0.9em;color:#555;">You're getting this because ${escapeHtml(r.title)} is listed in ${escapeHtml(args.categoryLabel)}. Requests go to the listed businesses in the same region first.</p>
${buildHtmlFooter(footer)}
</div>`;
    try {
      const sent = await sendEmail({
        to,
        subject: `Job request near ${where}: ${args.title}`,
        text,
        html,
      });
      if (sent.ok) notified++;
    } catch (e) {
      console.error("[request-notify] send failed:", e);
    }
  }
  return { notified };
}
