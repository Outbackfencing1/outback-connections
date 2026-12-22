"use server";

// A farmer asks a listed business for a quote. Works for unclaimed directory
// rows (the team forwards it by phone/email from the admin queue) and for
// claimed listings (the business is emailed directly, and the team is cc'd
// via the queue). No sign-in needed: the whole point is fewer steps.
//
// Safety: honeypot (silent fake success), per-IP rate limit, length caps,
// consent recorded with ip + user agent, PII stored admin-only and purged
// after 12 months. The contractor's private contact is never sent to the
// farmer.

import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { NOTIFICATION_TO, buildHtmlFooter, buildTextFooter, escapeHtml, sendEmail } from "@/lib/email";
import { listingHref } from "@/lib/format";
import { logEvent } from "@/lib/analytics";
import { regionsForPostcodes } from "@/lib/regions";
import { resolveEnquiryDelivery, teamCopyRouting, validateEnquiry } from "@/lib/enquiries";
import { formatFencingJobSpecSummary } from "@/lib/fencing-job";
import type { EnquiryFailureCode } from "@/lib/enquiry-fallback";

const BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";
const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = 5;
const DEDUPE_WINDOW_MS = 15 * 60 * 1000;

const IN_FLIGHT_ENQUIRIES = new Map<string, Promise<EnquiryResult>>();

export type EnquiryResult =
  | { ok: true; reference: string; direct: boolean }
  | { ok: false; errors: Record<string, string>; code: EnquiryFailureCode };

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

async function requestMeta(): Promise<{ ip: string | null; ua: string | null }> {
  try {
    const h = await headers();
    const xff = h.get("x-forwarded-for");
    const ip = xff ? xff.split(",")[0]?.trim() || null : h.get("x-real-ip");
    return { ip: ip || null, ua: h.get("user-agent") || null };
  } catch {
    return { ip: null, ua: null };
  }
}

// A claimed business may have no email on its listing yet (we don't publish
// the one we found), so fall back to the owner's profile, then their
// confirmed sign-in email.
async function ownerEmail(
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
    // The request is already saved; the team copy will say to forward it.
    console.error("[enquiry] owner email lookup failed:", e);
    return null;
  }
}

export async function submitEnquiry(formData: FormData): Promise<EnquiryResult> {
  const listingId = str(formData, "listing_id");
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) return { ok: false, errors: { _: "Bad request." }, code: "bad" };

  const rawMessage = str(formData, "message").trim();
  const fencingBrief = formatFencingJobSpecSummary({
    fenceType: str(formData, "fence_type") || null,
    approxLength: str(formData, "approx_length") || null,
    timing: str(formData, "timing") || null,
    materialsStatus: str(formData, "materials_status") || null,
    photoUrls: str(formData, "photo_url") ? [str(formData, "photo_url").trim()] : [],
  });
  const combinedMessage =
    fencingBrief && rawMessage
      ? `${fencingBrief}\n\n${rawMessage}`
      : rawMessage;

  const v = validateEnquiry({
    name: str(formData, "name"),
    email: str(formData, "email"),
    phone: str(formData, "phone"),
    postcode: str(formData, "postcode"),
    message: combinedMessage,
    consent: str(formData, "consent") === "on" || str(formData, "consent") === "true",
    website: str(formData, "website"),
  });
  if (!v.ok) return { ...v, code: "invalid" };
  // Bots fill the hidden field. Pretend it worked; write nothing.
  if (v.honeypot) return { ok: true, reference: "ENQ-OK", direct: false };

  const admin = createAdminClient();
  if (!admin) return { ok: false, errors: { _: "Enquiries aren't configured on this environment." }, code: "config" };

  const inFlightKey = [
    listingId,
    v.value.phone ?? "",
    (v.value.email ?? "").toLowerCase(),
    v.value.message,
  ].join("::");

  const pendingRun = IN_FLIGHT_ENQUIRIES.get(inFlightKey);
  if (pendingRun) return pendingRun;

  const run = processVerifiedEnquiry({
    admin,
    listingId,
    validated: v.value,
  }).finally(() => {
    IN_FLIGHT_ENQUIRIES.delete(inFlightKey);
  });

  IN_FLIGHT_ENQUIRIES.set(inFlightKey, run);
  return run;
}

async function processVerifiedEnquiry({
  admin,
  listingId,
  validated,
}: {
  admin: NonNullable<ReturnType<typeof createAdminClient>>;
  listingId: string;
  validated: {
    name: string;
    email: string | null;
    phone: string | null;
    postcode: string | null;
    message: string;
  };
}): Promise<EnquiryResult> {
  // Check for an identical non-spam submission within the last 15 minutes
  // BEFORE counting against rate limits or inserting a second row.
  const dedupeSince = new Date(Date.now() - DEDUPE_WINDOW_MS).toISOString();
  let dupQuery = admin
    .from("listing_enquiries")
    .select("anonymised_id, status, forwarded_via")
    .eq("listing_id", listingId)
    .eq("message", validated.message)
    .neq("status", "spam")
    .gte("created_at", dedupeSince)
    .order("created_at", { ascending: false })
    .limit(1);
  if (validated.phone) dupQuery = dupQuery.eq("phone", validated.phone);
  else if (validated.email) dupQuery = dupQuery.eq("email", validated.email);
  const { data: existingDup } = await dupQuery.maybeSingle();
  if (existingDup?.anonymised_id) {
    return {
      ok: true,
      reference: existingDup.anonymised_id as string,
      direct: existingDup.status === "forwarded" && existingDup.forwarded_via === "email_direct",
    };
  }

  const { ip, ua } = await requestMeta();

  // Rate limit per IP. Fails open on a counting error (a rural user must not be
  // blocked by our own bookkeeping), closed on a real burst.
  if (ip) {
    const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
    const { count, error } = await admin
      .from("listing_enquiries")
      .select("id", { count: "exact", head: true })
      .eq("consent_ip", ip)
      .gte("created_at", since);
    if (!error && (count ?? 0) >= RATE_MAX) {
      return { ok: false, errors: { _: "That's a few enquiries in a short time. Try again in an hour, or email help@outbackconnections.com.au." }, code: "rate" };
    }
  }

  const { data: listing } = await admin
    .from("listings")
    .select(
      `id, title, slug, kind, vertical, status, expires_at, business_id, user_id, data_source, contact_email,
       category:categories(slug, label),
       business:businesses(claim_status, claimed_by, trading_name, contact_email)`
    )
    .eq("id", listingId)
    .maybeSingle();
  if (!listing || listing.status !== "active" || new Date(listing.expires_at) <= new Date()) {
    return { ok: false, errors: { _: "That listing isn't live any more." }, code: "gone" };
  }
  const cat = Array.isArray(listing.category) ? listing.category[0] : listing.category;
  const biz = Array.isArray(listing.business) ? listing.business[0] : listing.business;
  // Owner-controlled records only; see resolveEnquiryDelivery for the rule.
  const { claimed, recipientEmail } = resolveEnquiryDelivery({
    listingDataSource: listing.data_source,
    listingContactEmail: listing.contact_email,
    business: biz ?? null,
  });

  let regionState: string | null = null;
  if (validated.postcode) {
    const map = await regionsForPostcodes([validated.postcode]);
    regionState = map.get(validated.postcode)?.state ?? null;
  }

  const { data: inserted, error } = await admin
    .from("listing_enquiries")
    .insert({
      listing_id: listing.id,
      business_id: listing.business_id ?? null,
      vertical: listing.vertical ?? null,
      category_slug: cat?.slug ?? null,
      name: validated.name,
      email: validated.email,
      phone: validated.phone,
      postcode: validated.postcode,
      region_state: regionState,
      message: validated.message,
      consent_ip: ip,
      user_agent: ua,
    })
    .select("anonymised_id")
    .maybeSingle();
  if (error || !inserted) {
    console.error("[enquiry] insert failed:", error?.message);
    return { ok: false, errors: { _: "Couldn't send that. Please try again, or email help@outbackconnections.com.au." }, code: "failed" };
  }
  const reference = inserted.anonymised_id as string;

  await logEvent({
    eventType: "enquiry",
    entityType: "listing",
    entityId: listing.id,
    vertical: listing.vertical ?? null,
    properties: { category: cat?.slug ?? null, claimed, postcode: validated.postcode, region_state: regionState },
  });

  const listingPath = listingHref(listing.kind, listing.slug);
  const contactLines = [
    validated.phone ? `Phone: ${validated.phone}` : null,
    validated.email ? `Email: ${validated.email}` : null,
    validated.postcode ? `Postcode: ${validated.postcode}${regionState ? ` (${regionState})` : ""}` : null,
  ].filter(Boolean) as string[];

  const failureNotes: string[] = [];

  // Direct to the business only when the owner controls the record: the email
  // on the listing or their claimed business, else the owner's own profile or
  // confirmed sign-in email. Everything else is forwarded by a person.
  let direct = false;
  const businessEmail = claimed
    ? recipientEmail || (await ownerEmail(admin, listing.user_id ?? biz?.claimed_by ?? null))
    : null;
  if (businessEmail) {
    const why = `Someone used the "Get a quote" form on your Outback Connections listing "${listing.title}".`;
    const footer = { reference, whyAreYouGettingThis: why };
    const bodyText = [
      `G'day,`,
      ``,
      `${validated.name} has asked for a quote through your listing on Outback Connections.`,
      ``,
      ...contactLines,
      ``,
      `Message:`,
      validated.message,
      ``,
      `They've agreed to us passing their details to you. Please reply to them directly.`,
      `Your listing: ${BASE_URL}${listingPath}`,
    ].join("\n");
    const bodyHtml = `<p>G'day,</p>
<p><strong>${escapeHtml(validated.name)}</strong> has asked for a quote through your listing on Outback Connections.</p>
<p>${contactLines.map(escapeHtml).join("<br>")}</p>
<p><strong>Message:</strong><br>${escapeHtml(validated.message).replace(/\n/g, "<br>")}</p>
<p>They've agreed to us passing their details to you. Please reply to them directly.<br>
Your listing: <a href="${BASE_URL}${listingPath}">${BASE_URL}${listingPath}</a></p>`;
    try {
      const sent = await sendEmail({
        to: businessEmail,
        subject: `Quote request from ${validated.name} via Outback Connections`,
        text: bodyText + buildTextFooter(footer),
        html: `<div style="font-family:-apple-system,system-ui,sans-serif;max-width:600px;margin:0 auto;padding:16px;color:#111;line-height:1.5;">${bodyHtml}${buildHtmlFooter(footer)}</div>`,
        replyTo: validated.email ?? undefined,
      });
      direct = sent.ok;
      if (sent.ok) {
        await admin
          .from("listing_enquiries")
          .update({ status: "forwarded", forwarded_at: new Date().toISOString(), forwarded_via: "email_direct" })
          .eq("anonymised_id", reference);
      } else {
        failureNotes.push("[auto] Direct email to contractor failed — forward manually.");
      }
    } catch (e) {
      console.error("[enquiry] business email failed:", e);
      failureNotes.push("[auto] Direct email to contractor failed — forward manually.");
    }
  }

  // Team copy: always. This is the queue's inbox mirror. Sent last so it can say
  // whether a person still has to pass the request on.
  const routing = teamCopyRouting({ claimed, emailedBusiness: direct });
  const teamText = [
    `New enquiry ${reference} for ${listing.title} (${routing.status}).`,
    ``,
    `From: ${validated.name}`,
    ...contactLines,
    ``,
    `Message:`,
    validated.message,
    ``,
    `Listing: ${BASE_URL}${listingPath}`,
    `Queue: ${BASE_URL}/dashboard/admin/enquiries`,
  ].join("\n");
  try {
    const teamSent = await sendEmail({
      to: NOTIFICATION_TO,
      subject: `Enquiry ${reference}: ${listing.title}${routing.subjectSuffix}`,
      text: teamText,
      html: `<pre style="font-family:-apple-system,system-ui,sans-serif;white-space:pre-wrap;">${escapeHtml(teamText)}</pre>`,
      replyTo: validated.email ?? undefined,
    });
    if (!teamSent.ok) {
      failureNotes.push(
        teamSent.reason === "no_api_key"
          ? "[auto] Team email not sent (mail key unset) — check queue."
          : "[auto] Team notification email failed — check queue."
      );
    }
  } catch (e) {
    console.error("[enquiry] team email failed:", e);
    failureNotes.push("[auto] Team notification email failed — check queue.");
  }

  if (failureNotes.length > 0) {
    try {
      await admin
        .from("listing_enquiries")
        .update({ notes: failureNotes.join(" ") })
        .eq("anonymised_id", reference);
    } catch (e) {
      console.error("[enquiry] failure notes update failed:", e);
    }
  }

  return { ok: true, reference, direct };
}
