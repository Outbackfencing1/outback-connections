// The no-account post's mobile, email and surname must never reach a listings
// column: the public API key can read listings.contact_phone, contact_email
// and metadata. These tests pin the row builders that app/post/quick-actions.ts
// uses, the detail pages' reveal rule and the edit form's private-mobile path.
import { describe, expect, it } from "vitest";
import {
  contactColumns,
  QUICK_EDIT_PHONE_STANDIN,
  quickEditInput,
  quickListingInsert,
  quickPublishPatch,
  shouldRevealGuestMobile,
} from "@/lib/guest-post";
import { parseAuMobile } from "@/lib/au-mobile";

// made-up test details
const MOBILE = "0499 000 111";
const EMAIL = "test.poster@example.invalid";
const NAME = "Testa Surnamey";
const utm = { utm_source: "order_insert", utm_medium: "qr", utm_campaign: "insert_job" };

function leaks(row: unknown): string[] {
  const s = JSON.stringify(row);
  const m = parseAuMobile(MOBILE)!;
  const digitsOnly = s.replace(/\D/g, "");
  const found: string[] = [];
  for (const v of [m.e164, m.national, m.display, EMAIL, "Surnamey"]) if (s.includes(v)) found.push(v);
  if (digitsOnly.includes("499000111")) found.push("mobile digits");
  return found;
}

describe("quickListingInsert / quickPublishPatch", () => {
  const insert = quickListingInsert({
    kind: "service_request",
    categoryId: "cat-1",
    title: "Fencing job near 2800",
    description: "Need 2 km of ringlock replaced along the creek paddock",
    postcode: "2800",
    policyVersionId: "pol-1",
    posterName: NAME,
    utm,
    pendingSlug: "pending-abc",
  });

  it("inserts a hidden first-party draft with no contact column and no owner", () => {
    expect(insert.contact_phone).toBeNull();
    expect(insert.contact_email).toBeNull();
    expect(insert.user_id).toBeNull();
    expect(insert.status).toBe("draft");
    expect(insert.data_source).toBe("manual");
    expect(insert.side).toBe("demand");
    expect(insert.vertical).toBe("service");
    expect(insert.metadata).toMatchObject({ posted_via: "quick_form", poster_first_name: "Testa", utm });
  });

  it("puts no mobile, email or surname anywhere in the row", () => {
    expect(leaks(insert)).toEqual([]);
  });

  it("a job post is vertical job", () => {
    const job = quickListingInsert({ ...baseArgs(), kind: "job" });
    expect(job.vertical).toBe("job");
  });

  it("publishes with status and metadata only (no contact column)", () => {
    const patch = quickPublishPatch({ posterName: NAME, utm, photoUrls: ["https://x.supabase.co/storage/v1/object/public/listing-photos/a.jpg"] });
    expect(Object.keys(patch).sort()).toEqual(["metadata", "status"]);
    expect(patch.status).toBe("active");
    expect(patch.metadata).toMatchObject({ posted_via: "quick_form", poster_first_name: "Testa" });
    expect((patch.metadata as { photos: string[] }).photos).toHaveLength(1);
    expect(leaks(patch)).toEqual([]);
  });

  it("leaves utm and photos out when there are none", () => {
    const patch = quickPublishPatch({ posterName: NAME, utm: {}, photoUrls: [] });
    expect(patch.metadata).toEqual({ posted_via: "quick_form", poster_first_name: "Testa" });
  });
});

function baseArgs() {
  return {
    kind: "service_request" as const,
    categoryId: "cat-1",
    title: "t",
    description: "d",
    postcode: "2800",
    policyVersionId: "pol-1",
    posterName: NAME,
    utm,
    pendingSlug: "pending-abc",
  };
}

describe("shouldRevealGuestMobile", () => {
  const live = {
    signedIn: true,
    expiredOrFilled: false,
    contactPhone: null,
    contactEmail: null,
    metadata: { posted_via: "quick_form" },
    dataSource: "manual",
  };

  it("shows a live quick post's private mobile to a signed-in viewer", () => {
    expect(shouldRevealGuestMobile(live)).toBe(true);
    expect(shouldRevealGuestMobile({ ...live, dataSource: "claimed" })).toBe(true);
  });

  it("never to a signed-out viewer, or once the post is closed", () => {
    expect(shouldRevealGuestMobile({ ...live, signedIn: false })).toBe(false);
    expect(shouldRevealGuestMobile({ ...live, expiredOrFilled: true })).toBe(false);
  });

  it("not when the owner put a contact of their own on the listing", () => {
    expect(shouldRevealGuestMobile({ ...live, contactEmail: "owner@example.invalid" })).toBe(false);
    expect(shouldRevealGuestMobile({ ...live, contactPhone: "0499 000 222" })).toBe(false);
  });

  it("not on any other kind of row", () => {
    expect(shouldRevealGuestMobile({ ...live, dataSource: "scraped" })).toBe(false);
    expect(shouldRevealGuestMobile({ ...live, metadata: { posted_via: "form" } })).toBe(false);
    expect(shouldRevealGuestMobile({ ...live, metadata: null })).toBe(false);
  });
});

describe("quickEditInput / contactColumns (editing a claimed quick post)", () => {
  it("both contacts blank on a quick post: schema sees a stand-in, columns stay null", () => {
    const { input, keepPrivateMobile } = quickEditInput({ title: "t", contact_email: "", contact_phone: "  " }, true);
    expect(keepPrivateMobile).toBe(true);
    expect(input.contact_phone).toBe(QUICK_EDIT_PHONE_STANDIN);
    expect(input.title).toBe("t");
    expect(contactColumns({ contact_phone: QUICK_EDIT_PHONE_STANDIN, contact_email: "" }, true)).toEqual({
      contact_email: null,
      contact_phone: null,
    });
  });

  it("a contact the owner types is saved as typed", () => {
    const raw = { contact_email: "owner@example.invalid", contact_phone: "" };
    const { input, keepPrivateMobile } = quickEditInput(raw, true);
    expect(keepPrivateMobile).toBe(false);
    expect(input).toBe(raw);
    expect(contactColumns({ contact_email: "owner@example.invalid", contact_phone: "" }, false)).toEqual({
      contact_email: "owner@example.invalid",
      contact_phone: null,
    });
  });

  it("a member's ordinary listing is untouched (the schema still asks for a contact)", () => {
    const raw = { contact_email: "", contact_phone: "" };
    const { input, keepPrivateMobile } = quickEditInput(raw, false);
    expect(keepPrivateMobile).toBe(false);
    expect(input).toBe(raw);
  });

  it("the stand-in is never written to a column", () => {
    const cols = contactColumns({ contact_phone: QUICK_EDIT_PHONE_STANDIN }, true);
    expect(JSON.stringify(cols)).not.toContain(QUICK_EDIT_PHONE_STANDIN);
  });
});
