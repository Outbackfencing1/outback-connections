// lib/enquiries.ts
// Pure validation for a farmer's "get a quote" enquiry. No server imports so
// the same rules run in tests. The server action adds rate limiting, the
// honeypot drop, the write and the emails.

export type EnquiryInput = {
  name: string;
  email?: string;
  phone?: string;
  postcode?: string;
  message: string;
  consent: boolean;
  /** Honeypot. Real people never fill it. */
  website?: string;
};

export type EnquiryValue = {
  name: string;
  email: string | null;
  phone: string | null;
  postcode: string | null;
  message: string;
};

export type EnquiryValidation =
  | { ok: true; value: EnquiryValue; honeypot: boolean }
  | { ok: false; errors: Record<string, string> };

/** How the team's copy describes a request, from what actually happened. */
export function teamCopyRouting(params: { claimed: boolean; emailedBusiness: boolean }): {
  status: string;
  subjectSuffix: string;
} {
  if (params.emailedBusiness) return { status: "claimed, emailed to the business", subjectSuffix: "" };
  return {
    status: params.claimed
      ? "claimed, but NOT emailed to the business, forward it"
      : "NOT CLAIMED, forward it",
    subjectSuffix: " (forward)",
  };
}

const t = (v: string | undefined | null): string => (v ?? "").trim();

/**
 * Who a quote request may be emailed to without a person in the loop.
 *
 * A farmer's details go straight to a business only when its owner controls
 * the record: they posted the listing themselves (`manual`) or an approved
 * claim linked it to their account (`claimed`, or `claimed_by` set on a
 * business that isn't back to `unclaimed`). `abn_verified` and `trusted` are things staff can set on a row
 * nobody has claimed, so on their own they are NOT ownership, and any email
 * on such a business is one we found online. Those enquiries wait for a
 * person to forward (AGENTS.md rule 3).
 *
 * The business-profile email is used as a fallback only when the business
 * itself is owner-claimed.
 */
export function resolveEnquiryDelivery(params: {
  listingDataSource?: string | null;
  listingContactEmail?: string | null;
  business?: {
    claim_status?: string | null;
    claimed_by?: string | null;
    contact_email?: string | null;
  } | null;
}): { claimed: boolean; recipientEmail: string | null } {
  const biz = params.business ?? null;
  // A status alone isn't ownership: when an owner deletes their account the
  // business keeps its row but has nobody behind it.
  const businessOwnerClaimed =
    !!biz && Boolean(biz.claimed_by) && biz.claim_status !== "unclaimed";
  const ownerPosted =
    params.listingDataSource === "manual" || params.listingDataSource === "claimed";
  const claimed = ownerPosted || businessOwnerClaimed;
  if (!claimed) return { claimed: false, recipientEmail: null };
  const recipientEmail =
    t(params.listingContactEmail) ||
    (businessOwnerClaimed ? t(biz?.contact_email) : "") ||
    null;
  return { claimed: true, recipientEmail };
}

export function validateEnquiry(input: EnquiryInput): EnquiryValidation {
  const errors: Record<string, string> = {};
  const name = t(input.name);
  const email = t(input.email);
  const phone = t(input.phone).replace(/\s+/g, " ");
  const postcode = t(input.postcode);
  const message = t(input.message);

  if (name.length < 2 || name.length > 80) errors.name = "Your name: 2 to 80 characters.";
  if (!email && !phone) errors.phone = "Give us a phone number or an email so they can reach you.";
  if (email && !/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(email)) errors.email = "That email doesn't look right.";
  if (phone && !/^[0-9 ()+-]{6,20}$/.test(phone)) errors.phone = "Phone: digits, spaces and brackets only.";
  if (postcode && !/^[0-9]{4}$/.test(postcode)) errors.postcode = "Postcode: 4 digits.";
  if (message.length < 10) errors.message = "Tell them a bit more: what, where, roughly when.";
  if (message.length > 2000) errors.message = "Keep it under 2000 characters.";
  if (!input.consent) errors.consent = "Tick the box so we can pass your details on.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    honeypot: t(input.website) !== "",
    value: {
      name,
      email: email || null,
      phone: phone || null,
      postcode: postcode || null,
      message,
    },
  };
}
