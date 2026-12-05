// lib/guest-post.ts
// The no-account quick job form (QR code on an order insert, a paid ad, the
// home page "Post your job free" button). Pure: validation and the generated
// title only, so it is unit tested. The server action is
// app/post/quick-actions.ts.
//
// What a farmer has to give: first name, mobile, postcode, what the job is.
// Optional: email (so we can send a copy and a sign-in link to manage the
// job), up to 3 photos. Nothing else.
import { z } from "zod";
import { AU_MOBILE_ERROR, parseAuMobile } from "./au-mobile";
import { redactStreetAddressForPublicDisplay } from "./fencing-job";
import type { Utm } from "./utm";

/** Which board a quick post goes on. */
export type QuickPostKind = "service_request" | "job";

export const QUICK_DESCRIPTION_MIN = 20;
export const QUICK_DESCRIPTION_MAX = 2000;
export const QUICK_PHOTO_MAX = 3;
/** Per photo, after the browser shrinks it (components/posting/QuickJobForm.tsx). */
export const QUICK_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const QUICK_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const quickPostSchema = z.object({
  // honeypot: a person never sees or fills this
  website: z.string().max(0).optional().default(""),
  name: z
    .string()
    .trim()
    .min(1, "Tell contractors who to ask for")
    .max(60, "Keep your name under 60 characters")
    .refine((v) => !/[<>@]|https?:/i.test(v), "Just your name, please"),
  mobile: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const m = parseAuMobile(v);
      if (!m) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: AU_MOBILE_ERROR });
        return z.NEVER;
      }
      return m;
    }),
  postcode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Postcode is 4 digits, like 2850")
    .refine((v) => v !== "0000", "Postcode is 4 digits, like 2850"),
  description: z
    .string()
    .trim()
    .min(QUICK_DESCRIPTION_MIN, "Add a few more words about the job, like how far and what kind of fence")
    .max(QUICK_DESCRIPTION_MAX, `Keep it under ${QUICK_DESCRIPTION_MAX} characters`),
  email: z
    .string()
    .trim()
    .max(255)
    .optional()
    .default("")
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "That email doesn't look right (or leave it blank)"),
});

export type QuickPostInput = z.infer<typeof quickPostSchema>;

/** First word of what the poster typed as their name, for the public listing. */
export function firstName(name: string): string {
  const w = name.trim().split(/\s+/)[0] ?? "";
  return w.slice(0, 30);
}

/**
 * The public description: street addresses redacted (the poster may type the
 * farm address; contractors get the mobile and ask), whitespace tidied.
 */
export function publicDescription(description: string): string {
  return redactStreetAddressForPublicDisplay(description)
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * A listing title from the description, since the quick form has no title
 * field: "Fencing job: Replace 2 km of boundary fence, plain wire…".
 * Cut at a word boundary, max 120 characters (the listings title limit).
 */
export function quickTitle(kind: QuickPostKind, categoryLabel: string | null, description: string): string {
  const lead =
    kind === "job"
      ? "Worker wanted"
      : categoryLabel && /fenc/i.test(categoryLabel)
        ? "Fencing job"
        : categoryLabel
          ? `${categoryLabel} needed`
          : "Job";
  const firstLine = publicDescription(description).split("\n")[0]?.replace(/\s+/g, " ").trim() ?? "";
  const room = 120 - lead.length - 2;
  let snippet = firstLine;
  if (snippet.length > Math.min(room, 70)) {
    const cut = snippet.slice(0, Math.min(room, 70));
    const lastSpace = cut.lastIndexOf(" ");
    snippet = (lastSpace > 20 ? cut.slice(0, lastSpace) : cut).replace(/[,.;:\s-]+$/, "") + "…";
  }
  const title = snippet ? `${lead}: ${snippet.charAt(0).toUpperCase()}${snippet.slice(1)}` : lead;
  return title.length >= 5 ? title : `${lead} wanted`;
}

/** Photo checks the server repeats (the browser already shrank them). */
export function photoProblem(file: { size: number; type: string }): string | null {
  if (!QUICK_PHOTO_TYPES.includes(file.type as (typeof QUICK_PHOTO_TYPES)[number])) {
    return "Photos need to be JPG, PNG or WebP";
  }
  if (file.size > QUICK_PHOTO_MAX_BYTES) return "One of the photos is too big (2 MB max each)";
  return null;
}

// ------------------------------------------------------------
// Anti-spam limits (the server action app/post/quick-actions.ts applies them)
// ------------------------------------------------------------

/** A person can't read the form and type a job in under this. */
export const QUICK_MIN_FILL_MS = 3000;
/** Posts per IP address per hour. A shared farm or library connection may post a few. */
export const GUEST_IP_LIMIT_PER_HOUR = 3;
/** Posts per mobile number per day. */
export const GUEST_MOBILE_LIMIT_PER_DAY = 3;

/**
 * The time trap. `started` is the ms timestamp the form wrote when it became
 * interactive. Empty or junk means no JavaScript ran: let it through (the
 * other checks still apply). A fill faster than QUICK_MIN_FILL_MS, or a
 * timestamp from the future, is a script.
 */
export function filledTooFast(started: unknown, now: number): boolean {
  if (typeof started !== "string" || !/^\d{12,14}$/.test(started)) return false;
  const t = Number(started);
  if (t > now + 60_000) return true;
  return now - t < QUICK_MIN_FILL_MS;
}

/** The kinds the quick form accepts; anything else is a tampered form. */
export function parseQuickKind(v: unknown): QuickPostKind | null {
  return v === "service_request" || v === "job" ? v : null;
}

/** Default category per board when the URL doesn't name a valid one. */
export const QUICK_DEFAULT_CATEGORY: Record<QuickPostKind, string> = {
  service_request: "fencing-contractor",
  job: "jobs-other",
};

/** The pillar a quick post's category must come from. */
export const QUICK_PILLAR: Record<QuickPostKind, "services" | "jobs"> = {
  service_request: "services",
  job: "jobs",
};

type Cat = { id: string; slug: string; label: string };

/**
 * The category a quick post goes in: the one asked for if it is an active
 * category of the right pillar (never a digital-services one), else the
 * board default, else null (the action then refuses to post).
 */
export function resolveQuickCategory(kind: QuickPostKind, wanted: unknown, cats: Cat[]): Cat | null {
  const ok = cats.filter((c) => !/^digital/i.test(c.slug));
  const w = typeof wanted === "string" ? wanted : "";
  return ok.find((c) => c.slug === w) ?? ok.find((c) => c.slug === QUICK_DEFAULT_CATEGORY[kind]) ?? null;
}

/**
 * The confirmation page URL. `ref` is the public listing reference (already
 * in the listing's own URL); `t` is the signed manage token, present only
 * when URL_SIGNING_SECRET is set. No personal details ever go in this URL.
 */
export function quickConfirmationPath(args: { kind: QuickPostKind; reference: string | null; token: string | null }): string {
  const sp = new URLSearchParams({ kind: args.kind });
  if (args.reference) sp.set("ref", args.reference);
  if (args.token) sp.set("t", args.token);
  return `/post/posted?${sp.toString()}`;
}

/** Plain-text team email for a new no-account post (to help@). */
export function guestTeamEmailText(args: {
  reference: string;
  kind: QuickPostKind;
  categoryLabel: string;
  title: string;
  fullName: string;
  mobile: string;
  email: string | null;
  postcode: string;
  description: string;
  photoCount: number;
  utm: Partial<Record<"utm_source" | "utm_medium" | "utm_campaign", string>>;
  turnstile: string;
  listingUrl: string;
}): string {
  const utm = [args.utm.utm_source, args.utm.utm_medium, args.utm.utm_campaign].filter(Boolean).join(" / ");
  return [
    `New ${args.kind === "job" ? "job ad (hiring)" : "job request"} ${args.reference}, posted WITHOUT an account. It is live now.`,
    ``,
    `Title: ${args.title}`,
    `Category: ${args.categoryLabel}`,
    `Postcode: ${args.postcode}`,
    ``,
    `From: ${args.fullName}`,
    `Mobile: ${args.mobile}`,
    `Email: ${args.email ?? "(not given)"}`,
    ``,
    `What they wrote:`,
    args.description,
    ``,
    `Photos: ${args.photoCount}`,
    `Came from: ${utm || "(no campaign tags)"}`,
    `Bot check: ${args.turnstile}`,
    ``,
    `Listing: ${args.listingUrl}`,
    `To take it down: use "Report" on the listing, then "Hide listing" in Admin > Flags.`,
  ].join("\n");
}

/**
 * True for a first-party row posted through the no-account quick form. Its
 * mobile is NOT in listings.contact_phone (the public API key can read that
 * column); it lives only in guest_post_contacts, read by lib/guest-contact.ts.
 */
export function isQuickPost(metadata: unknown, dataSource: string | null | undefined): boolean {
  if (dataSource !== "manual" && dataSource !== "claimed") return false;
  if (!metadata || typeof metadata !== "object") return false;
  return (metadata as Record<string, unknown>).posted_via === "quick_form";
}

/**
 * What a detail page may show from a quick post's metadata: the poster's first
 * name and photo URLs. Photos are only ever our own listing-photos bucket
 * (anything else in metadata is ignored), and only on first-party rows.
 */
export function quickPostDisplay(
  metadata: unknown,
  dataSource: string | null | undefined,
  supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL
): { firstName: string | null; photos: string[] } {
  const none = { firstName: null, photos: [] as string[] };
  if (!isQuickPost(metadata, dataSource)) return none;
  const m = metadata as Record<string, unknown>;
  const name = typeof m.poster_first_name === "string" ? m.poster_first_name.trim().slice(0, 30) : "";
  const prefix = supabaseUrl ? `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/listing-photos/` : null;
  const photos = Array.isArray(m.photos)
    ? m.photos
        .filter((u): u is string => typeof u === "string" && !!prefix && u.startsWith(prefix) && !u.includes(".."))
        .slice(0, QUICK_PHOTO_MAX)
    : [];
  return { firstName: name || null, photos };
}

/** "REQ-1A2B3C4D" style reference from the listing's short id. */
export function quickReference(kind: QuickPostKind, anonymisedId: string): string {
  const tail = anonymisedId.replace(/^LST/i, "").slice(-8).toUpperCase();
  return `${kind === "job" ? "JOB" : "REQ"}-${tail}`;
}

/**
 * The public metadata of a quick post. Only the first name, utm tags and our
 * own photo URLs: never the full name, mobile or email (anon can read
 * listings.metadata through the public API key).
 */
export function quickPostMetadata(args: {
  posterName: string;
  utm: Utm;
  photoUrls?: string[];
}): Record<string, unknown> {
  return {
    posted_via: "quick_form",
    poster_first_name: firstName(args.posterName),
    ...(Object.keys(args.utm).length ? { utm: args.utm } : {}),
    ...(args.photoUrls?.length ? { photos: args.photoUrls } : {}),
  };
}

/**
 * The listings row a quick post inserts (step 1 in app/post/quick-actions.ts):
 * a hidden draft with NO contact column. listings_contact_required lets a
 * first-party row through without one only when metadata says quick_form
 * (supabase/migrations/_drafts/20261205110000_quick_post_contact_private.sql).
 */
export function quickListingInsert(args: {
  kind: QuickPostKind;
  categoryId: string;
  title: string;
  description: string;
  postcode: string;
  policyVersionId: string;
  posterName: string;
  utm: Utm;
  pendingSlug: string;
}) {
  return {
    user_id: null,
    kind: args.kind,
    vertical: args.kind === "job" ? "job" : "service",
    side: "demand",
    category_id: args.categoryId,
    title: args.title,
    description: args.description,
    postcode: args.postcode,
    contact_phone: null,
    contact_email: null,
    policy_version_id: args.policyVersionId,
    data_source: "manual",
    status: "draft",
    slug: args.pendingSlug,
    metadata: quickPostMetadata({ posterName: args.posterName, utm: args.utm }),
  } as const;
}

/** The update that publishes a quick post (step 5): status and metadata only. */
export function quickPublishPatch(args: { posterName: string; utm: Utm; photoUrls: string[] }) {
  return {
    status: "active",
    metadata: quickPostMetadata(args),
  } as const;
}

/**
 * Editing a quick post after the poster claimed it (/post/claim). Its mobile
 * is private (guest_post_contacts), so the owner may leave Email and Phone
 * blank, which the member schemas refuse. Then the schema sees a stand-in
 * phone, and contactColumns() writes both contact columns as null: the
 * listing keeps showing the private mobile to signed-in viewers only.
 * Anything the owner does type is saved as typed.
 */
export const QUICK_EDIT_PHONE_STANDIN = "(private mobile)";

export function quickEditInput(
  raw: Record<string, unknown>,
  quick: boolean
): { input: Record<string, unknown>; keepPrivateMobile: boolean } {
  const blank = (v: unknown) => typeof v !== "string" || v.trim() === "";
  const keepPrivateMobile = quick && blank(raw.contact_email) && blank(raw.contact_phone);
  return {
    input: keepPrivateMobile ? { ...raw, contact_phone: QUICK_EDIT_PHONE_STANDIN } : raw,
    keepPrivateMobile,
  };
}

export function contactColumns(
  data: { contact_email?: string | null; contact_phone?: string | null },
  keepPrivateMobile: boolean
): { contact_email: string | null; contact_phone: string | null } {
  if (keepPrivateMobile) return { contact_email: null, contact_phone: null };
  return { contact_email: data.contact_email || null, contact_phone: data.contact_phone || null };
}

/**
 * Whether a detail page may look up and show a quick post's private mobile
 * (from guest_post_contacts): only to a signed-in viewer, only while the post
 * is live, only on a quick-form row, and only when the owner hasn't put a
 * contact of their own on the listing (a claimed owner who chose email-only
 * gets email-only).
 */
export function shouldRevealGuestMobile(args: {
  signedIn: boolean;
  expiredOrFilled: boolean;
  contactPhone: string | null | undefined;
  contactEmail: string | null | undefined;
  metadata: unknown;
  dataSource: string | null | undefined;
}): boolean {
  return (
    args.signedIn &&
    !args.expiredOrFilled &&
    !args.contactPhone &&
    !args.contactEmail &&
    isQuickPost(args.metadata, args.dataSource)
  );
}
