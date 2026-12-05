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

/** "REQ-1A2B3C4D" style reference from the listing's short id. */
export function quickReference(kind: QuickPostKind, anonymisedId: string): string {
  const tail = anonymisedId.replace(/^LST/i, "").slice(-8).toUpperCase();
  return `${kind === "job" ? "JOB" : "REQ"}-${tail}`;
}
