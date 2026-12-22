// What the public may be told about a business: contacts only once an owner
// controls the record, and no "available" or "checked" claim without one.
import { describe, expect, it } from "vitest";
import {
  buildSpecificTrustChecks,
  dealTypeLabel,
  profileCardAvailabilityBadge,
  publicBio,
  publicBusinessContact,
  resolvePublicContactVisibility,
} from "@/lib/trust";

const contact = { contact_phone: "0400 000 000", contact_email: "fixture@example.test" };

describe("publicBusinessContact", () => {
  it("hides the contact of a business nobody controls", () => {
    const hidden = { ownerControlled: false, phone: null, email: null };
    expect(publicBusinessContact(null)).toEqual(hidden);
    expect(publicBusinessContact({ claim_status: "unclaimed", claimed_by: null, ...contact })).toEqual(hidden);
    expect(publicBusinessContact({ claim_status: "abn_verified", claimed_by: null, ...contact })).toEqual(hidden);
    expect(publicBusinessContact({ claim_status: "trusted", claimed_by: null, ...contact })).toEqual(hidden);
    // The owner deleted their account.
    expect(publicBusinessContact({ claim_status: "claimed", claimed_by: null, ...contact })).toEqual(hidden);
  });

  it("shows the contact once an owner has claimed it", () => {
    expect(publicBusinessContact({ claim_status: "claimed", claimed_by: "owner", ...contact })).toEqual({
      ownerControlled: true,
      phone: contact.contact_phone,
      email: contact.contact_email,
    });
  });
});

describe("resolvePublicContactVisibility", () => {
  it("keeps an unclaimed business's phone and email off the page", () => {
    const v = resolvePublicContactVisibility({
      claimStatus: "unclaimed",
      isClaimedBusiness: false,
      contactPhone: contact.contact_phone,
      contactEmail: contact.contact_email,
    });
    expect(v.publicPhone).toBeNull();
    expect(v.publicPhoneHref).toBeNull();
    expect(v.publicEmail).toBeNull();
  });
});

describe("profileCardAvailabilityBadge", () => {
  it("never says an unclaimed business is available", () => {
    const badge = profileCardAvailabilityBadge({
      isClaimedBusiness: false,
      userId: null,
      availabilityStatus: "available",
    });
    expect(badge.isLiveAvailability).toBe(false);
    expect(badge.shortLabel).not.toMatch(/available/i);
  });
});

describe("buildSpecificTrustChecks", () => {
  it("does not call an ABN checked just because one is on file", () => {
    const checks = buildSpecificTrustChecks({
      hasBusinessRecord: true,
      claimStatus: "unclaimed",
      abn: "51824753556",
      abnVerified: false,
    });
    expect(checks.some((c) => c.status === "verified")).toBe(false);
  });
});

describe("dealTypeLabel", () => {
  it("doesn't claim an unknown dealing was verified", () => {
    expect(dealTypeLabel("something_else")).toBe("Dealing");
  });
});

describe("publicBio", () => {
  const bio = "Rural fencing near Orange. Contact direct by phone or request a quote below.";
  it("doesn't tell people to phone when no number is shown", () => {
    expect(publicBio(bio, false)).toBe("Rural fencing near Orange.");
    expect(publicBio(bio, true)).toBe(bio);
    expect(publicBio(null, false)).toBeNull();
  });
});
