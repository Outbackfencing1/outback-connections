import { describe, expect, it } from "vitest";
import {
  findOverlappingBookings,
  hasMaterialCreativeChange,
  isEligibleForPublicDisplay,
  isGuideSponsorshipEnabled,
  summarizeSponsorLedger,
  toPublicGuideSponsor,
  validateSponsorDraft,
  type SponsorCampaign,
} from "@/lib/sponsorships";

function makeCampaign(over: Partial<SponsorCampaign> = {}): SponsorCampaign {
  return {
    id: "camp-1",
    placement_slug: "orange-fencing-guide",
    district_label: "Orange, NSW",
    vendor_name: "Central West Ag Supplies",
    vendor_category: "rural_supplies",
    vendor_contact_name: "Sam Merchant",
    vendor_contact_email: "sam@example.test",
    vendor_contact_phone: "0400 123 456",
    distribution_outlet: "Orange produce counter",
    headline: "Galvanised gates & hinge-joint packs in Orange",
    offer_copy: "10% off gate hinge kits on local paddock orders this month.",
    offer_code: "ORANGE28",
    destination_url: "https://example.test/orange-offer",
    terms_note: "Valid on Orange counter orders",
    start_date: "2026-11-15",
    end_date: "2026-12-13",
    fee_ex_gst_cents: 25000,
    status: "live",
    booking_stage: "cash_received",
    is_house_ad: false,
    creative_version: 1,
    approved_by: "admin-uuid",
    approved_at: "2026-11-14T00:00:00.000Z",
    paused_at: null,
    ended_at: null,
    reported_views: null,
    reported_visits: null,
    reported_enquiries: null,
    renewal_decision: "undecided",
    internal_notes: "Private invoice #104",
    created_by: "staff-uuid",
    created_at: "2026-11-14T00:00:00.000Z",
    updated_at: "2026-11-14T00:00:00.000Z",
    ...over,
  };
}

describe("regional guide sponsorships gate & state rules", () => {
  it("defaults ENABLE_GUIDE_SPONSORSHIPS to false unless strictly 'true'", () => {
    expect(isGuideSponsorshipEnabled(undefined)).toBe(false);
    expect(isGuideSponsorshipEnabled("")).toBe(false);
    expect(isGuideSponsorshipEnabled("false")).toBe(false);
    expect(isGuideSponsorshipEnabled("1")).toBe(false);
    expect(isGuideSponsorshipEnabled("true")).toBe(true);
  });

  it("permits public display ONLY when flag on, live, approved, in Sydney date window, matching slot, safe URL", () => {
    const live = makeCampaign();
    expect(isEligibleForPublicDisplay(live, "orange-fencing-guide", "2026-11-22", true)).toBe(true);
    expect(isEligibleForPublicDisplay(live, "orange-fencing-guide", "2026-11-22", false)).toBe(false);
    expect(isEligibleForPublicDisplay(live, "orange-work-board", "2026-11-22", true)).toBe(false);
    expect(isEligibleForPublicDisplay(makeCampaign({ status: "draft" }), "orange-fencing-guide", "2026-11-22", true)).toBe(false);
    expect(isEligibleForPublicDisplay(makeCampaign({ status: "in_review" }), "orange-fencing-guide", "2026-11-22", true)).toBe(false);
    expect(isEligibleForPublicDisplay(makeCampaign({ status: "approved" }), "orange-fencing-guide", "2026-11-22", true)).toBe(false);
    expect(isEligibleForPublicDisplay(makeCampaign({ status: "paused" }), "orange-fencing-guide", "2026-11-22", true)).toBe(false);
    expect(isEligibleForPublicDisplay(makeCampaign({ status: "ended" }), "orange-fencing-guide", "2026-11-22", true)).toBe(false);
    expect(isEligibleForPublicDisplay(live, "orange-fencing-guide", "2026-11-14", true)).toBe(false);
    expect(isEligibleForPublicDisplay(live, "orange-fencing-guide", "2026-12-14", true)).toBe(false);
    expect(isEligibleForPublicDisplay(makeCampaign({ approved_at: null }), "orange-fencing-guide", "2026-11-22", true)).toBe(false);
    expect(
      isEligibleForPublicDisplay(
        makeCampaign({ destination_url: "javascript:alert(1)" }),
        "orange-fencing-guide",
        "2026-11-22",
        true
      )
    ).toBe(false);
  });

  it("detects material edits to trigger approval invalidation", () => {
    const base = makeCampaign();
    expect(hasMaterialCreativeChange(base, { ...base })).toBe(false);
    expect(hasMaterialCreativeChange(base, { ...base, headline: "New unreviewed claim" })).toBe(true);
    expect(hasMaterialCreativeChange(base, { ...base, destination_url: "https://other.test/x" })).toBe(true);
    expect(hasMaterialCreativeChange(base, { ...base, end_date: "2026-12-20" })).toBe(true);
    expect(hasMaterialCreativeChange(base, { ...base, fee_ex_gst_cents: 50000 })).toBe(true);
  });

  it("prevents overlapping bookings on the same slot while allowing sequential windows or other slots", () => {
    const existing = [
      makeCampaign({ id: "c1", status: "live", start_date: "2026-11-15", end_date: "2026-12-13" }),
      makeCampaign({ id: "c2", status: "ended", start_date: "2026-11-01", end_date: "2026-11-28" }),
      makeCampaign({ id: "c3", placement_slug: "orange-work-board", status: "live", start_date: "2026-11-15", end_date: "2026-12-13" }),
    ];

    expect(
      findOverlappingBookings(
        { id: "new-1", placement_slug: "orange-fencing-guide", start_date: "2026-12-01", end_date: "2026-12-29" },
        existing,
        "2026-11-22"
      ).map((c) => c.id)
    ).toEqual(["c1"]);

    expect(
      findOverlappingBookings(
        { id: "new-2", placement_slug: "orange-fencing-guide", start_date: "2026-12-14", end_date: "2027-01-10" },
        existing,
        "2026-11-22"
      )
    ).toEqual([]);
  });

  it("strips private fees, contacts, actors and notes from public projection and rejects unsafe URLs", () => {
    const pub = toPublicGuideSponsor(makeCampaign());
    expect(pub).toEqual({
      id: "camp-1",
      vendor_name: "Central West Ag Supplies",
      vendor_category_label: "Rural supplies",
      headline: "Galvanised gates & hinge-joint packs in Orange",
      offer_copy: "10% off gate hinge kits on local paddock orders this month.",
      offer_code: "ORANGE28",
      destination_url: "https://example.test/orange-offer",
      terms_note: "Valid on Orange counter orders",
      ends_on: "13 Dec 2026",
      is_house_ad: false,
    });
    expect(Object.keys(pub!)).not.toContain("fee_ex_gst_cents");
    expect(Object.keys(pub!)).not.toContain("vendor_contact_email");
    expect(Object.keys(pub!)).not.toContain("approved_by");
    expect(Object.keys(pub!)).not.toContain("internal_notes");

    expect(toPublicGuideSponsor(makeCampaign({ destination_url: "data:text/html,<script>" }))).toBeNull();
  });

  it("separates independent vendor cash and renewals from house promotions", () => {
    const ledger = summarizeSponsorLedger(
      [
        makeCampaign({ id: "ind-1", is_house_ad: false, fee_ex_gst_cents: 25000, booking_stage: "renewal_paid" }),
        makeCampaign({ id: "ind-2", is_house_ad: false, fee_ex_gst_cents: 25000, booking_stage: "quote_sent" }),
        makeCampaign({ id: "house-1", is_house_ad: true, fee_ex_gst_cents: 0, booking_stage: "placement_delivered" }),
      ],
      "2026-11-22"
    );

    expect(ledger.independent.totalCampaigns).toBe(2);
    expect(ledger.independent.quotedExGstCents).toBe(50000);
    expect(ledger.independent.cashCollectedExGstCents).toBe(25000);
    expect(ledger.independent.renewalsPaid).toBe(1);
    expect(ledger.house.totalCampaigns).toBe(1);
    expect(ledger.house.cashCollectedExGstCents).toBe(0);
    expect(ledger.house.renewalsPaid).toBe(0);
  });

  it("validates draft fields cleanly and rejects reversed dates or unsafe URLs", () => {
    const bad = validateSponsorDraft({
      placement_slug: "orange-fencing-guide",
      vendor_name: "V",
      vendor_category: "rural_supplies",
      headline: "Ok",
      offer_copy: "Too short",
      destination_url: "javascript:alert(1)",
      start_date: "2026-12-10",
      end_date: "2026-11-10",
      fee_ex_gst_dollars: "-5",
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors.vendor_name).toBeDefined();
      expect(bad.errors.destination_url).toBeDefined();
      expect(bad.errors.end_date).toBeDefined();
      expect(bad.errors.fee_ex_gst_dollars).toBeDefined();
    }
  });
});
