// lib/sponsorships.ts
// Pure sponsorship state machine, validation, safety allowlists, and private
// ledger aggregation for regional guide sponsorships. No server imports so it
// can run identically in React client components, server routes, and Vitest.

export const GUIDE_PLACEMENTS = [
  {
    slug: "orange-fencing-guide",
    label: "Orange fencing guide",
    district: "Orange, NSW",
    route: "/guides/orange-fencing",
  },
  {
    slug: "orange-work-board",
    label: "Orange work board",
    district: "Orange, NSW",
    route: "/jobs",
  },
] as const;

export type PlacementSlug = (typeof GUIDE_PLACEMENTS)[number]["slug"];

export const SPONSOR_STATUSES = [
  "draft",
  "in_review",
  "approved",
  "live",
  "paused",
  "ended",
] as const;

export type SponsorStatus = (typeof SPONSOR_STATUSES)[number];
export type SponsorDisplayPhase = SponsorStatus | "expired";

export const BOOKING_STAGES = [
  "quote_sent",
  "booking_signed",
  "cash_received",
  "placement_delivered",
  "credit_due",
  "renewal_paid",
] as const;

export type BookingStage = (typeof BOOKING_STAGES)[number];

export const VENDOR_CATEGORIES = [
  "rural_supplies",
  "farm_equipment",
  "fencing_consumables",
  "hire_machinery",
  "gates_yards",
  "skills_training",
] as const;

export type VendorCategory = (typeof VENDOR_CATEGORIES)[number];

export const RENEWAL_DECISIONS = ["undecided", "renew", "decline"] as const;
export type RenewalDecision = (typeof RENEWAL_DECISIONS)[number];

const VENDOR_CATEGORY_LABELS: Record<VendorCategory, string> = {
  rural_supplies: "Rural supplies",
  farm_equipment: "Farm equipment",
  fencing_consumables: "Fencing consumables",
  hire_machinery: "Post driver & machinery hire",
  gates_yards: "Gates & stock yards",
  skills_training: "Skills & training",
};

const BOOKING_STAGE_LABELS: Record<BookingStage, string> = {
  quote_sent: "Quote sent",
  booking_signed: "Booking signed",
  cash_received: "Cash received",
  placement_delivered: "Placement delivered",
  credit_due: "Credit / make-good due",
  renewal_paid: "Renewal paid",
};

export type SponsorCampaign = {
  id: string;
  placement_slug: string;
  district_label: string;
  vendor_name: string;
  vendor_category: string;
  vendor_contact_name: string | null;
  vendor_contact_email: string | null;
  vendor_contact_phone: string | null;
  distribution_outlet: string | null;
  headline: string;
  offer_copy: string;
  offer_code: string | null;
  destination_url: string;
  terms_note: string | null;
  start_date: string;
  end_date: string;
  fee_ex_gst_cents: number;
  status: SponsorStatus;
  booking_stage: BookingStage;
  is_house_ad: boolean;
  creative_version: number;
  approved_by: string | null;
  approved_at: string | null;
  paused_at: string | null;
  ended_at: string | null;
  reported_views: number | null;
  reported_visits: number | null;
  reported_enquiries: number | null;
  renewal_decision: RenewalDecision;
  internal_notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type SponsorCampaignEvent = {
  id: string;
  campaign_id: string;
  actor_user_id: string | null;
  action: string;
  creative_version: number;
  detail: string | null;
  created_at: string;
};

export type PublicGuideSponsor = {
  id: string;
  vendor_name: string;
  vendor_category_label: string;
  headline: string;
  offer_copy: string;
  offer_code: string | null;
  destination_url: string;
  terms_note: string | null;
  ends_on: string;
  is_house_ad: boolean;
};

export function isGuideSponsorshipEnabled(
  envValue: string | undefined = process.env.ENABLE_GUIDE_SPONSORSHIPS
): boolean {
  return (envValue ?? "").trim().toLowerCase() === "true";
}

export function placementLabel(slug: string): string {
  return GUIDE_PLACEMENTS.find((p) => p.slug === slug)?.label ?? slug;
}

export function placementDistrict(slug: string): string {
  return GUIDE_PLACEMENTS.find((p) => p.slug === slug)?.district ?? "Regional NSW";
}

export function vendorCategoryLabel(category: string): string {
  return VENDOR_CATEGORY_LABELS[category as VendorCategory] ?? category.replace(/_/g, " ");
}

export function bookingStageLabel(stage: string): string {
  return BOOKING_STAGE_LABELS[stage as BookingStage] ?? stage.replace(/_/g, " ");
}

export function sydneyDateIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const stamp = Date.parse(`${s}T00:00:00Z`);
  if (!Number.isFinite(stamp)) return false;
  return new Date(stamp).toISOString().slice(0, 10) === s;
}

export function formatAustralianDate(iso: string): string {
  if (!isValidIsoDate(iso)) return iso;
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(`${iso}T00:00:00Z`));
}

export function isValidSafeHttpUrl(raw: string | null | undefined): boolean {
  const clean = (raw ?? "").trim();
  if (!clean || /\s/.test(clean) || clean.startsWith("//")) return false;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    return Boolean(parsed.hostname && parsed.hostname.includes("."));
  } catch {
    return false;
  }
}

export function effectiveSponsorPhase(
  campaign: Pick<SponsorCampaign, "status" | "end_date">,
  todaySydney: string = sydneyDateIso()
): SponsorDisplayPhase {
  if (
    ["in_review", "approved", "live", "paused"].includes(campaign.status) &&
    isValidIsoDate(campaign.end_date) &&
    todaySydney > campaign.end_date
  ) {
    return "expired";
  }
  return campaign.status;
}

export function isEligibleForPublicDisplay(
  campaign: Pick<
    SponsorCampaign,
    "placement_slug" | "status" | "start_date" | "end_date" | "approved_at" | "approved_by" | "destination_url"
  >,
  placementSlug: string,
  todaySydney: string = sydneyDateIso(),
  featureEnabled: boolean = isGuideSponsorshipEnabled()
): boolean {
  if (!featureEnabled) return false;
  if (campaign.placement_slug !== placementSlug) return false;
  if (campaign.status !== "live") return false;
  if (!campaign.approved_at || !campaign.approved_by) return false;
  if (!isValidIsoDate(campaign.start_date) || !isValidIsoDate(campaign.end_date)) return false;
  if (todaySydney < campaign.start_date || todaySydney > campaign.end_date) return false;
  if (!isValidSafeHttpUrl(campaign.destination_url)) return false;
  return true;
}

export type MaterialCreativeFields = {
  vendor_name: string;
  vendor_category: string;
  placement_slug: string;
  headline: string;
  offer_copy: string;
  offer_code: string | null;
  destination_url: string;
  terms_note: string | null;
  start_date: string;
  end_date: string;
  distribution_outlet: string | null;
  fee_ex_gst_cents: number;
  is_house_ad: boolean;
};

export function hasMaterialCreativeChange(
  prev: MaterialCreativeFields,
  next: MaterialCreativeFields
): boolean {
  return (
    prev.vendor_name.trim() !== next.vendor_name.trim() ||
    prev.vendor_category !== next.vendor_category ||
    prev.placement_slug !== next.placement_slug ||
    prev.headline.trim() !== next.headline.trim() ||
    prev.offer_copy.trim() !== next.offer_copy.trim() ||
    (prev.offer_code ?? "").trim() !== (next.offer_code ?? "").trim() ||
    prev.destination_url.trim() !== next.destination_url.trim() ||
    (prev.terms_note ?? "").trim() !== (next.terms_note ?? "").trim() ||
    prev.start_date !== next.start_date ||
    prev.end_date !== next.end_date ||
    (prev.distribution_outlet ?? "").trim() !== (next.distribution_outlet ?? "").trim() ||
    prev.fee_ex_gst_cents !== next.fee_ex_gst_cents ||
    prev.is_house_ad !== next.is_house_ad
  );
}

export function findOverlappingBookings<
  T extends Pick<SponsorCampaign, "id" | "placement_slug" | "start_date" | "end_date" | "status" | "vendor_name">,
>(
  candidate: { id?: string | null; placement_slug: string; start_date: string; end_date: string },
  existing: readonly T[],
  todaySydney: string = sydneyDateIso()
): T[] {
  if (!isValidIsoDate(candidate.start_date) || !isValidIsoDate(candidate.end_date)) {
    return [];
  }
  return existing.filter((other) => {
    if (candidate.id && other.id === candidate.id) return false;
    if (other.placement_slug !== candidate.placement_slug) return false;
    const phase = effectiveSponsorPhase(other, todaySydney);
    if (!["approved", "live", "paused"].includes(phase)) return false;
    if (!isValidIsoDate(other.start_date) || !isValidIsoDate(other.end_date)) return false;
    return other.start_date <= candidate.end_date && other.end_date >= candidate.start_date;
  });
}

export type PublicSponsorSource = {
  id: string;
  vendor_name: string;
  vendor_category: string;
  headline: string;
  offer_copy: string;
  offer_code?: string | null;
  destination_url: string;
  terms_note?: string | null;
  end_date: string;
  is_house_ad?: boolean | null;
};

/** Strictly allowlists only safe public fields; returns null if destination URL is unsafe. */
export function toPublicGuideSponsor(
  campaign: PublicSponsorSource | null | undefined
): PublicGuideSponsor | null {
  if (!campaign) return null;
  if (!isValidSafeHttpUrl(campaign.destination_url)) return null;
  const vendor = (campaign.vendor_name ?? "").trim();
  const headline = (campaign.headline ?? "").trim();
  const offerCopy = (campaign.offer_copy ?? "").trim();
  if (!vendor || !headline || !offerCopy) return null;

  return {
    id: campaign.id,
    vendor_name: vendor,
    vendor_category_label: vendorCategoryLabel(campaign.vendor_category),
    headline,
    offer_copy: offerCopy,
    offer_code: campaign.offer_code?.trim() ? campaign.offer_code.trim() : null,
    destination_url: campaign.destination_url.trim(),
    terms_note: campaign.terms_note?.trim() ? campaign.terms_note.trim() : null,
    ends_on: formatAustralianDate(campaign.end_date),
    is_house_ad: Boolean(campaign.is_house_ad),
  };
}

export type SponsorDraftInput = {
  placement_slug: string;
  vendor_name: string;
  vendor_category: string;
  vendor_contact_name?: string | null;
  vendor_contact_email?: string | null;
  vendor_contact_phone?: string | null;
  distribution_outlet?: string | null;
  headline: string;
  offer_copy: string;
  offer_code?: string | null;
  destination_url: string;
  terms_note?: string | null;
  start_date: string;
  end_date: string;
  fee_ex_gst_dollars: string;
  is_house_ad?: boolean;
};

export type ValidatedSponsorDraft = {
  placement_slug: PlacementSlug;
  district_label: string;
  vendor_name: string;
  vendor_category: VendorCategory;
  vendor_contact_name: string | null;
  vendor_contact_email: string | null;
  vendor_contact_phone: string | null;
  distribution_outlet: string | null;
  headline: string;
  offer_copy: string;
  offer_code: string | null;
  destination_url: string;
  terms_note: string | null;
  start_date: string;
  end_date: string;
  fee_ex_gst_cents: number;
  is_house_ad: boolean;
};

export function validateSponsorDraft(
  raw: SponsorDraftInput
):
  | { ok: true; value: ValidatedSponsorDraft }
  | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  const placement = GUIDE_PLACEMENTS.find((p) => p.slug === raw.placement_slug);
  if (!placement) errors.placement_slug = "Select a valid placement.";

  const vendorName = (raw.vendor_name ?? "").trim();
  if (vendorName.length < 2 || vendorName.length > 70) {
    errors.vendor_name = "Vendor name must be 2 to 70 characters.";
  }

  const vendorCategory = raw.vendor_category as VendorCategory;
  if (!VENDOR_CATEGORIES.includes(vendorCategory)) {
    errors.vendor_category = "Select a valid vendor category.";
  }

  const headline = (raw.headline ?? "").trim();
  if (headline.length < 4 || headline.length > 85) {
    errors.headline = "Headline must be 4 to 85 characters.";
  }

  const offerCopy = (raw.offer_copy ?? "").trim();
  if (offerCopy.length < 10 || offerCopy.length > 240) {
    errors.offer_copy = "Offer description must be 10 to 240 characters.";
  }

  const offerCodeRaw = (raw.offer_code ?? "").trim();
  if (offerCodeRaw.length > 32) {
    errors.offer_code = "Offer code must be 32 characters or fewer.";
  }

  const destUrl = (raw.destination_url ?? "").trim();
  if (!isValidSafeHttpUrl(destUrl)) {
    errors.destination_url = "Enter a valid https:// or http:// destination URL.";
  }

  const termsRaw = (raw.terms_note ?? "").trim();
  if (termsRaw.length > 180) {
    errors.terms_note = "Offer terms must be 180 characters or fewer.";
  }

  const start = (raw.start_date ?? "").trim();
  const end = (raw.end_date ?? "").trim();
  if (!isValidIsoDate(start)) errors.start_date = "Enter a valid start date.";
  if (!isValidIsoDate(end)) errors.end_date = "Enter a valid end date.";
  if (isValidIsoDate(start) && isValidIsoDate(end) && end < start) {
    errors.end_date = "End date must be on or after the start date.";
  }

  const feeClean = (raw.fee_ex_gst_dollars ?? "").replace(/[$,\s]/g, "");
  let feeCents = 0;
  if (feeClean === "") {
    errors.fee_ex_gst_dollars = "Enter the fee ex GST (0 or more).";
  } else if (!/^\d+(\.\d{1,2})?$/.test(feeClean)) {
    errors.fee_ex_gst_dollars = "Fee must be a non-negative amount with up to 2 decimals.";
  } else {
    feeCents = Math.round(parseFloat(feeClean) * 100);
    if (!Number.isFinite(feeCents) || feeCents > 100_000_000) {
      errors.fee_ex_gst_dollars = "Fee exceeds allowed cap.";
    }
  }

  const contactEmail = (raw.vendor_contact_email ?? "").trim();
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    errors.vendor_contact_email = "Enter a valid vendor email or leave blank.";
  }

  if (Object.keys(errors).length > 0 || !placement) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      placement_slug: placement.slug,
      district_label: placement.district,
      vendor_name: vendorName,
      vendor_category: vendorCategory,
      vendor_contact_name: (raw.vendor_contact_name ?? "").trim().slice(0, 80) || null,
      vendor_contact_email: contactEmail || null,
      vendor_contact_phone: (raw.vendor_contact_phone ?? "").trim().slice(0, 30) || null,
      distribution_outlet: (raw.distribution_outlet ?? "").trim().slice(0, 120) || null,
      headline,
      offer_copy: offerCopy,
      offer_code: offerCodeRaw || null,
      destination_url: destUrl,
      terms_note: termsRaw || null,
      start_date: start,
      end_date: end,
      fee_ex_gst_cents: feeCents,
      is_house_ad: Boolean(raw.is_house_ad),
    },
  };
}

export type SponsorLedgerBucket = {
  totalCampaigns: number;
  liveNow: number;
  quotedExGstCents: number;
  cashCollectedExGstCents: number;
  deliveredPlacements: number;
  renewalsPaid: number;
};

export type SponsorLedgerSummary = {
  independent: SponsorLedgerBucket;
  house: SponsorLedgerBucket;
};

function emptyBucket(): SponsorLedgerBucket {
  return {
    totalCampaigns: 0,
    liveNow: 0,
    quotedExGstCents: 0,
    cashCollectedExGstCents: 0,
    deliveredPlacements: 0,
    renewalsPaid: 0,
  };
}

/** Keeps independent vendor cash and house operator promotions strictly separate. */
export function summarizeSponsorLedger(
  campaigns: readonly SponsorCampaign[],
  todaySydney: string = sydneyDateIso()
): SponsorLedgerSummary {
  const independent = emptyBucket();
  const house = emptyBucket();

  for (const c of campaigns) {
    const bucket = c.is_house_ad ? house : independent;
    bucket.totalCampaigns += 1;
    const phase = effectiveSponsorPhase(c, todaySydney);
    if (phase === "live" && todaySydney >= c.start_date && todaySydney <= c.end_date) {
      bucket.liveNow += 1;
    }
    bucket.quotedExGstCents += Math.max(0, c.fee_ex_gst_cents || 0);
    if (
      c.booking_stage === "cash_received" ||
      c.booking_stage === "placement_delivered" ||
      c.booking_stage === "renewal_paid"
    ) {
      bucket.cashCollectedExGstCents += Math.max(0, c.fee_ex_gst_cents || 0);
    }
    if (c.booking_stage === "placement_delivered" || c.booking_stage === "renewal_paid") {
      bucket.deliveredPlacements += 1;
    }
    if (c.booking_stage === "renewal_paid") {
      bucket.renewalsPaid += 1;
    }
  }

  return { independent, house };
}
