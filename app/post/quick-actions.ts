"use server";
// app/post/quick-actions.ts
// The no-account job post (QR code on an order insert, a paid ad, the home
// page "Post your job free" button). components/posting/QuickJobForm.tsx
// posts here. Pure rules live in lib/guest-post.ts.
//
// Checks, in order: lockdown, honeypot and time trap (silent fake success, so
// a bot learns nothing), form validation, Cloudflare Turnstile, per-IP and
// per-mobile limits, photos.
//
// Writes, through the service role only:
//   1. listings row, status 'draft' (invisible), data_source 'manual'
//      (first-party: the farmer posted it), user_id null, NO contact
//      columns (the public API key can read listings.contact_phone, so a
//      mobile there would be public whatever the page shows), first name +
//      utm tags + photo URLs in metadata;
//   2. the service_details / job_details row;
//   3. guest_post_contacts (private: full name, mobile, email, IP, user
//      agent). Detail pages show the mobile to signed-in viewers from here
//      (lib/guest-contact.ts), as the form says;
//   4. photos into the listing-photos bucket, metadata (EXIF/GPS) stripped
//      on the server first (lib/strip-image-metadata.ts);
//   5. status -> 'active'.
// If a step fails the row stays 'draft' (never shown, never hard-deleted)
// and the farmer is asked to try again. Emails (help@, the poster's copy,
// contractors in the region, search alerts) go out after the response.
import { isIP } from "node:net";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildSlug,
  getLatestPolicyVersionId,
  notifyMatchingSearchAlerts,
} from "@/lib/posting";
import {
  filledTooFast,
  GUEST_IP_LIMIT_PER_HOUR,
  GUEST_MOBILE_LIMIT_PER_DAY,
  firstName,
  guestTeamEmailText,
  parseQuickKind,
  photoProblem,
  publicDescription,
  QUICK_PHOTO_MAX,
  QUICK_PILLAR,
  quickConfirmationPath,
  quickPostSchema,
  quickReference,
  quickTitle,
  resolveQuickCategory,
  type QuickPostKind,
} from "@/lib/guest-post";
import { verifyTurnstile, TURNSTILE_FIELD } from "@/lib/turnstile";
import { pickUtm, type Utm } from "@/lib/utm";
import { listingHref } from "@/lib/format";
import { escapeHtml, NOTIFICATION_TO, sendEmail, DEFAULT_FROM } from "@/lib/email";
import { logEvent } from "@/lib/analytics";
import { notifyProvidersOfRequest } from "@/lib/request-notify";
import { stripImageMetadata } from "@/lib/strip-image-metadata";
import type { QuickPostState } from "@/components/posting/QuickJobForm";

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://www.outbackconnections.com.au";
const PHOTO_BUCKET = "listing-photos";
const MANAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TRY_AGAIN =
  "Sorry, we couldn't post that just now. Please try again in a minute, or call or email help@outbackconnections.com.au.";

function str(fd: FormData, k: string): string {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
}

function echo(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ["name", "mobile", "postcode", "description", "email"]) out[k] = str(fd, k);
  return out;
}

async function requestMeta(): Promise<{ ip: string | null; ua: string | null }> {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  const ip = (xff ? xff.split(",")[0]?.trim() : null) || h.get("x-real-ip") || null;
  // inet column: keep only a real IPv4/IPv6 address (anything else would make
  // the private insert fail and lose the post).
  const safeIp = ip && isIP(ip) !== 0 ? ip : null;
  return { ip: safeIp, ua: (h.get("user-agent") || "").slice(0, 512) || null };
}

function fail(fd: FormData, message: string, field = "_"): QuickPostState {
  return { errors: { [field]: message }, values: echo(fd) };
}

export async function postQuickJob(_prev: QuickPostState, formData: FormData): Promise<QuickPostState> {
  const kind = parseQuickKind(str(formData, "kind"));
  if (!kind) return fail(formData, "Something went wrong with the form. Please reload the page and try again.");

  const { getLockdownState } = await import("@/lib/lockdown");
  if ((await getLockdownState()).active) {
    return fail(formData, "Posting is paused for a short while. Please check back soon.");
  }

  // Bots: pretend it worked, write nothing.
  if (str(formData, "website") !== "" || filledTooFast(str(formData, "started"), Date.now())) {
    redirect(quickConfirmationPath({ kind, reference: null, token: null }));
  }

  const parsed = quickPostSchema.safeParse({
    website: str(formData, "website"),
    name: str(formData, "name"),
    mobile: str(formData, "mobile"),
    postcode: str(formData, "postcode"),
    description: str(formData, "description"),
    email: str(formData, "email"),
  });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const k = String(issue.path[0] ?? "_");
      if (!errors[k]) errors[k] = issue.message;
    }
    return { errors, values: echo(formData) };
  }
  const data = parsed.data;

  const photos = formData
    .getAll("photos")
    .filter((f): f is File => typeof f === "object" && f !== null && "size" in f && (f as File).size > 0)
    .slice(0, QUICK_PHOTO_MAX);
  for (const p of photos) {
    const problem = photoProblem(p);
    if (problem) return fail(formData, problem, "photos");
  }

  const { ip, ua } = await requestMeta();
  const bot = await verifyTurnstile(formData.get(TURNSTILE_FIELD), ip);
  if (!bot.ok) {
    return fail(
      formData,
      bot.reason === "misconfigured"
        ? TRY_AGAIN
        : "We couldn't check you're a person. Please wait a moment and press the button again."
    );
  }
  const turnstile = bot.checked ? "passed" : bot.reason;

  const admin = createAdminClient();
  if (!admin) return fail(formData, TRY_AGAIN);

  // Per-IP and per-mobile limits. A counting error lets the post through (a
  // farmer must not be blocked by our bookkeeping); a real burst is stopped.
  if (ip) {
    const { count, error } = await admin
      .from("guest_post_contacts")
      .select("id", { count: "exact", head: true })
      .eq("consent_ip", ip)
      .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
    if (error) console.error("[quick-post] ip count failed:", error.message);
    else if ((count ?? 0) >= GUEST_IP_LIMIT_PER_HOUR) {
      return fail(formData, "That's a few jobs from this connection in the last hour. Please try again later, or email help@outbackconnections.com.au.");
    }
  }
  {
    const { count, error } = await admin
      .from("guest_post_contacts")
      .select("id", { count: "exact", head: true })
      .eq("mobile", data.mobile.e164)
      .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
    if (error) console.error("[quick-post] mobile count failed:", error.message);
    else if ((count ?? 0) >= GUEST_MOBILE_LIMIT_PER_DAY) {
      return fail(formData, "You've posted a few jobs today already. Please try again tomorrow, or email help@outbackconnections.com.au.");
    }
  }

  const { data: cats } = await admin
    .from("categories")
    .select("id, slug, label")
    .eq("pillar", QUICK_PILLAR[kind])
    .eq("active", true);
  const category = resolveQuickCategory(kind, str(formData, "category"), cats ?? []);
  const policyId = await getLatestPolicyVersionId();
  if (!category || !policyId) {
    console.error("[quick-post] missing", !category ? "category" : "policy version");
    return fail(formData, TRY_AGAIN);
  }

  const utm: Utm = pickUtm(formData);
  const title = quickTitle(kind, category.label, data.description);
  const description = publicDescription(data.description);
  const vertical = kind === "job" ? "job" : "service";

  // 1. listing, invisible until everything else is in place
  const { data: inserted, error: insErr } = await admin
    .from("listings")
    .insert({
      user_id: null,
      kind,
      vertical,
      side: "demand",
      category_id: category.id,
      title,
      description,
      postcode: data.postcode,
      contact_phone: null,
      contact_email: null,
      policy_version_id: policyId,
      data_source: "manual",
      status: "draft",
      slug: `pending-${data.postcode}-${Math.random().toString(36).slice(2, 10)}`,
      metadata: {
        posted_via: "quick_form",
        poster_first_name: firstName(data.name),
        ...(Object.keys(utm).length ? { utm } : {}),
      },
    })
    .select("id, anonymised_id")
    .single();
  if (insErr || !inserted) {
    console.error("[quick-post] listing insert failed:", insErr?.message);
    return fail(formData, TRY_AGAIN);
  }
  const listingId = inserted.id as string;
  const slug = buildSlug(title, data.postcode, inserted.anonymised_id as string);
  const reference = quickReference(kind, inserted.anonymised_id as string);

  const { error: slugErr } = await admin.from("listings").update({ slug }).eq("id", listingId);
  if (slugErr) {
    console.error("[quick-post] slug update failed:", slugErr.message);
    return fail(formData, TRY_AGAIN);
  }

  // 2. detail row
  const detail =
    kind === "job"
      ? admin.from("job_details").insert({ listing_id: listingId, direction: "hiring" })
      : admin.from("service_details").insert({ listing_id: listingId, direction: "requesting" });
  const { error: detErr } = await detail;
  if (detErr) {
    console.error("[quick-post] detail insert failed:", detErr.message);
    return fail(formData, TRY_AGAIN);
  }

  // 3. private details
  const { error: privErr } = await admin.from("guest_post_contacts").insert({
    listing_id: listingId,
    full_name: data.name,
    mobile: data.mobile.e164,
    email: data.email || null,
    postcode: data.postcode,
    consent_ip: ip,
    user_agent: ua,
    utm_source: utm.utm_source ?? null,
    utm_medium: utm.utm_medium ?? null,
    utm_campaign: utm.utm_campaign ?? null,
    turnstile,
  });
  if (privErr) {
    console.error("[quick-post] guest_post_contacts insert failed:", privErr.message);
    return fail(formData, TRY_AGAIN);
  }

  // 4. photos (best effort: a failed upload never loses the job). EXIF/GPS is
  // stripped here whatever the browser did; a photo we can't clean is dropped.
  const photoUrls: string[] = [];
  for (const [i, p] of photos.entries()) {
    const clean = stripImageMetadata(new Uint8Array(await p.arrayBuffer()), p.type);
    if (!clean) {
      console.error("[quick-post] photo dropped: not a well-formed", p.type);
      continue;
    }
    const ext = p.type === "image/png" ? "png" : p.type === "image/webp" ? "webp" : "jpg";
    const path = `${listingId}/${i + 1}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: upErr } = await admin.storage
      .from(PHOTO_BUCKET)
      .upload(path, Buffer.from(clean), { contentType: p.type, upsert: false });
    if (upErr) {
      console.error("[quick-post] photo upload failed:", upErr.message);
      continue;
    }
    const { data: pub } = admin.storage.from(PHOTO_BUCKET).getPublicUrl(path);
    if (pub?.publicUrl) photoUrls.push(pub.publicUrl);
  }

  // 5. live
  const { error: liveErr } = await admin
    .from("listings")
    .update({
      status: "active",
      metadata: {
        posted_via: "quick_form",
        poster_first_name: firstName(data.name),
        ...(Object.keys(utm).length ? { utm } : {}),
        ...(photoUrls.length ? { photos: photoUrls } : {}),
      },
    })
    .eq("id", listingId);
  if (liveErr) {
    console.error("[quick-post] publish failed:", liveErr.message);
    return fail(formData, TRY_AGAIN);
  }

  let token: string | null = null;
  try {
    const { signToken } = await import("@/lib/signed-tokens");
    token = signToken({ p: "guest_manage", u: listingId, l: listingId, ttlMs: MANAGE_TTL_MS });
  } catch {
    token = null; // URL_SIGNING_SECRET missing: no manage link, the post still stands
  }

  const listingUrl = `${BASE_URL}${listingHref(kind, slug)}`;
  after(() =>
    afterQuickPost({
      kind,
      listingId,
      reference,
      slug,
      title,
      listingUrl,
      category,
      data: { name: data.name, mobile: data.mobile.display, email: data.email || null, postcode: data.postcode, description },
      photoCount: photoUrls.length,
      utm,
      turnstile,
      token,
    })
  );

  redirect(quickConfirmationPath({ kind, reference, token }));
}

async function afterQuickPost(a: {
  kind: QuickPostKind;
  listingId: string;
  reference: string;
  slug: string;
  title: string;
  listingUrl: string;
  category: { id: string; slug: string; label: string };
  data: { name: string; mobile: string; email: string | null; postcode: string; description: string };
  photoCount: number;
  utm: Utm;
  turnstile: string;
  token: string | null;
}): Promise<void> {
  // Team copy to help@ (always).
  const teamText = guestTeamEmailText({
    reference: a.reference,
    kind: a.kind,
    categoryLabel: a.category.label,
    title: a.title,
    fullName: a.data.name,
    mobile: a.data.mobile,
    email: a.data.email,
    postcode: a.data.postcode,
    description: a.data.description,
    photoCount: a.photoCount,
    utm: a.utm,
    turnstile: a.turnstile,
    listingUrl: a.listingUrl,
  });
  try {
    await sendEmail({
      to: NOTIFICATION_TO,
      subject: `New job ${a.reference} (no account): ${a.title}`,
      text: teamText,
      html: `<pre style="font-family:-apple-system,system-ui,sans-serif;white-space:pre-wrap;">${escapeHtml(teamText)}</pre>`,
      replyTo: a.data.email ?? undefined,
    });
  } catch (e) {
    console.error("[quick-post] team email failed:", e);
  }

  // The poster's own copy, only if they gave an email.
  if (a.data.email) {
    const manage = a.token ? `${BASE_URL}/signup?next=${encodeURIComponent(`/post/claim?t=${a.token}`)}` : null;
    const lines = [
      `G'day ${firstName(a.data.name)},`,
      ``,
      `Your job is posted on Outback Connections. Contractors will contact you on ${a.data.mobile}.`,
      ``,
      `${a.title}`,
      a.listingUrl,
      `Reference: ${a.reference}`,
      ``,
      manage
        ? `Want to edit or close it later? Create a free account with this email (optional): ${manage}`
        : `To change or take it down, reply to this email with your reference.`,
      ``,
      `You're getting this because you posted a job on outbackconnections.com.au and gave this email. We won't email you anything else unless you ask.`,
      `— Outback Connections · help@outbackconnections.com.au`,
    ];
    try {
      await sendEmail({
        to: a.data.email,
        from: DEFAULT_FROM,
        subject: `Your job is posted: ${a.title}`,
        text: lines.join("\n"),
        html: `<div style="font-family:-apple-system,system-ui,sans-serif;max-width:600px;line-height:1.5;">${lines
          .map((l) =>
            l === a.listingUrl
              ? `<a href="${escapeHtml(l)}">${escapeHtml(l)}</a>`
              : manage && l.includes(manage)
                ? `Want to edit or close it later? <a href="${escapeHtml(manage)}">Create a free account with this email</a> (optional).`
                : escapeHtml(l)
          )
          .join("<br>")}</div>`,
      });
    } catch (e) {
      console.error("[quick-post] poster copy failed:", e);
    }
  }

  // Claimed contractors in the region (service requests only, as the signed-in path does).
  if (a.kind === "service_request") {
    try {
      await notifyProvidersOfRequest({
        categoryId: a.category.id,
        categoryLabel: a.category.label,
        postcode: a.data.postcode,
        title: a.title,
        slug: a.slug,
        reference: a.reference,
      });
    } catch (e) {
      console.error("[quick-post] provider notify failed:", e);
    }
  }

  await notifyMatchingSearchAlerts({
    vertical: a.kind === "job" ? "job" : "service",
    postcode: a.data.postcode,
    title: a.title,
    kind: a.kind,
    slug: a.slug,
    detail: { direction: a.kind === "job" ? "hiring" : "requesting" },
  });

  await logEvent({
    eventType: "job_posted",
    entityType: "listing",
    entityId: a.listingId,
    vertical: a.kind === "job" ? "job" : "service",
    properties: {
      via: "quick_form",
      category: a.category.slug,
      postcode: a.data.postcode,
      photos: a.photoCount,
      ...a.utm,
    },
  });
}
