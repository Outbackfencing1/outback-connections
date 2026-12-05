import { describe, expect, it } from "vitest";
import {
  filledTooFast,
  guestTeamEmailText,
  isQuickPost,
  parseQuickKind,
  quickConfirmationPath,
  quickPostDisplay,
  quickPostSchema,
  quickReference,
  quickTitle,
  QUICK_MIN_FILL_MS,
  resolveQuickCategory,
} from "@/lib/guest-post";

describe("filledTooFast (time trap)", () => {
  const now = 1_765_000_000_000;
  it("lets a form with no JavaScript timestamp through", () => {
    expect(filledTooFast("", now)).toBe(false);
    expect(filledTooFast(undefined, now)).toBe(false);
    expect(filledTooFast("abc", now)).toBe(false);
  });
  it("stops a fill faster than a person can type", () => {
    expect(filledTooFast(String(now - 500), now)).toBe(true);
    expect(filledTooFast(String(now - QUICK_MIN_FILL_MS + 1), now)).toBe(true);
  });
  it("lets a normal fill through", () => {
    expect(filledTooFast(String(now - 45_000), now)).toBe(false);
  });
  it("stops a timestamp from the future", () => {
    expect(filledTooFast(String(now + 10 * 60_000), now)).toBe(true);
  });
});

describe("parseQuickKind", () => {
  it("accepts only the two quick boards", () => {
    expect(parseQuickKind("service_request")).toBe("service_request");
    expect(parseQuickKind("job")).toBe("job");
    expect(parseQuickKind("for_sale")).toBeNull();
    expect(parseQuickKind("service_offering")).toBeNull();
    expect(parseQuickKind(undefined)).toBeNull();
  });
});

describe("resolveQuickCategory", () => {
  const services = [
    { id: "1", slug: "fencing-contractor", label: "Fencing contractor" },
    { id: "2", slug: "bore-pump-water", label: "Bore / pump / water" },
    { id: "3", slug: "digital-websites", label: "Websites" },
  ];
  it("defaults to fencing", () => {
    expect(resolveQuickCategory("service_request", "", services)?.slug).toBe("fencing-contractor");
    expect(resolveQuickCategory("service_request", "nonsense", services)?.slug).toBe("fencing-contractor");
  });
  it("keeps a valid category from the URL", () => {
    expect(resolveQuickCategory("service_request", "bore-pump-water", services)?.slug).toBe("bore-pump-water");
  });
  it("never picks a digital-services category", () => {
    expect(resolveQuickCategory("service_request", "digital-websites", services)?.slug).toBe("fencing-contractor");
  });
  it("defaults jobs to other rural work, and refuses when nothing fits", () => {
    expect(resolveQuickCategory("job", "", [{ id: "9", slug: "jobs-other", label: "Other rural work" }])?.slug).toBe("jobs-other");
    expect(resolveQuickCategory("job", "", [])).toBeNull();
  });
});

describe("quickConfirmationPath", () => {
  it("carries only the kind, the public reference and the signed token", () => {
    expect(quickConfirmationPath({ kind: "service_request", reference: "REQ-LEVQBJ76", token: "a.b" })).toBe(
      "/post/posted?kind=service_request&ref=REQ-LEVQBJ76&t=a.b"
    );
    expect(quickConfirmationPath({ kind: "job", reference: null, token: null })).toBe("/post/posted?kind=job");
  });
});

describe("quickReference", () => {
  it("matches the live LST-XXXXXXXX id format", () => {
    expect(quickReference("service_request", "LST-LEVQBJ76")).toBe("REQ-LEVQBJ76");
    expect(quickReference("job", "LST-QNANQVMD")).toBe("JOB-QNANQVMD");
  });
});

describe("quickPostSchema + title", () => {
  it("parses a typical farmer post", () => {
    const r = quickPostSchema.safeParse({
      name: "Sam Smith",
      mobile: "0412 345 678",
      postcode: "2850",
      description: "2 km of boundary fence, plain wire and star pickets, before March",
      email: "",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.mobile.e164).toBe("+61412345678");
      expect(quickTitle("service_request", "Fencing contractor", r.data.description)).toMatch(/^Fencing job: 2 km of boundary fence/);
    }
  });
  it("rejects a landline and a filled honeypot", () => {
    const base = { name: "Sam", postcode: "2850", description: "x".repeat(30), email: "" };
    expect(quickPostSchema.safeParse({ ...base, mobile: "02 6365 2247" }).success).toBe(false);
    expect(quickPostSchema.safeParse({ ...base, mobile: "0412345678", website: "spam.example" }).success).toBe(false);
  });
});

describe("isQuickPost", () => {
  it("is true only for a first-party row posted through the quick form", () => {
    expect(isQuickPost({ posted_via: "quick_form" }, "manual")).toBe(true);
    expect(isQuickPost({ posted_via: "quick_form" }, "claimed")).toBe(true);
    expect(isQuickPost({ posted_via: "quick_form" }, "scraped")).toBe(false);
    expect(isQuickPost({ posted_via: "form" }, "manual")).toBe(false);
    expect(isQuickPost(null, "manual")).toBe(false);
  });
});

describe("quickPostDisplay", () => {
  const supa = "https://abc.supabase.co";
  const ok = `${supa}/storage/v1/object/public/listing-photos/uuid/1-x.jpg`;
  const meta = { posted_via: "quick_form", poster_first_name: "Sam", photos: [ok, "https://evil.example/x.jpg", `${supa}/storage/v1/object/public/listing-photos/../profile-photos/a.jpg`] };
  it("shows the first name and only our own bucket's photos", () => {
    expect(quickPostDisplay(meta, "manual", supa)).toEqual({ firstName: "Sam", photos: [ok] });
  });
  it("shows nothing on scraped rows or rows not from the quick form", () => {
    expect(quickPostDisplay(meta, "scraped", supa)).toEqual({ firstName: null, photos: [] });
    expect(quickPostDisplay({ ...meta, posted_via: "import" }, "manual", supa)).toEqual({ firstName: null, photos: [] });
    expect(quickPostDisplay(null, "manual", supa)).toEqual({ firstName: null, photos: [] });
  });
});

describe("guestTeamEmailText", () => {
  it("gives help@ everything needed to follow up", () => {
    const t = guestTeamEmailText({
      reference: "REQ-LEVQBJ76",
      kind: "service_request",
      categoryLabel: "Fencing contractor",
      title: "Fencing job: 2 km boundary",
      fullName: "Sam Smith",
      mobile: "0412 345 678",
      email: null,
      postcode: "2850",
      description: "2 km boundary",
      photoCount: 2,
      utm: { utm_source: "order_insert", utm_medium: "qr", utm_campaign: "insert_job" },
      turnstile: "passed",
      listingUrl: "https://www.outbackconnections.com.au/services/listing/x",
    });
    expect(t).toContain("WITHOUT an account");
    expect(t).toContain("Mobile: 0412 345 678");
    expect(t).toContain("Email: (not given)");
    expect(t).toContain("Came from: order_insert / qr / insert_job");
    expect(t).toContain("Photos: 2");
  });
});
