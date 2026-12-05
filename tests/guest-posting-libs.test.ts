import { describe, expect, it, vi } from "vitest";
import { parseAuMobile, phoneKey, AU_MOBILE_ERROR } from "@/lib/au-mobile";
import { verifyTurnstile } from "@/lib/turnstile";
import { pickUtm, hasUtm, parseStoredUtm, utmQuery, utmWithDefaults } from "@/lib/utm";

describe("parseAuMobile", () => {
  it.each([
    ["0412345678", "0412 345 678"],
    ["0412 345 678", "0412 345 678"],
    ["0412-345-678", "0412 345 678"],
    ["(0412) 345 678", "0412 345 678"],
    ["+61412345678", "0412 345 678"],
    ["+61 412 345 678", "0412 345 678"],
    ["61 412 345 678", "0412 345 678"],
    ["+61 (0)412 345 678", "0412 345 678"],
    ["  0412.345.678  ", "0412 345 678"],
  ])("accepts %s", (input, display) => {
    const m = parseAuMobile(input);
    expect(m?.display).toBe(display);
    expect(m?.e164).toBe("+61412345678");
    expect(m?.national).toBe("0412345678");
  });

  it.each([
    "",
    "0263652247", // landline
    "(02) 6365 2247",
    "+61 2 6365 2247",
    "1300 123 456",
    "041234567", // 9 digits
    "04123456789", // 11 digits
    "+44 7700 900123",
    "0412 345 67x",
    "04+12345678",
    "call me",
  ])("rejects %s", (input) => {
    expect(parseAuMobile(input)).toBeNull();
  });

  it("rejects non-strings", () => {
    expect(parseAuMobile(undefined)).toBeNull();
    expect(parseAuMobile(412345678)).toBeNull();
  });

  it("has a farmer-readable error", () => {
    expect(AU_MOBILE_ERROR).toMatch(/0412 345 678/);
  });
});

describe("phoneKey", () => {
  it("gives one key for every way a number is written", () => {
    const k = "0263652247";
    expect(phoneKey("+61 2 6365 2247")).toBe(k);
    expect(phoneKey("(02) 6365 2247")).toBe(k);
    expect(phoneKey("02 6365 2247")).toBe(k);
    expect(phoneKey("0263652247")).toBe(k);
    expect(phoneKey("+61 (0)2 6365 2247")).toBe(k);
    expect(phoneKey("0061 2 6365 2247")).toBe(k);
    expect(phoneKey("+61 402 600 030")).toBe("0402600030");
    expect(phoneKey("0402 600 030")).toBe("0402600030");
  });

  it("returns null for junk", () => {
    expect(phoneKey("")).toBeNull();
    expect(phoneKey("n/a")).toBeNull();
    expect(phoneKey("123")).toBeNull();
    expect(phoneKey(null)).toBeNull();
    // JS \D is ASCII-only, like the SQL [^0-9] in phone_key(): full-width or
    // Arabic-Indic digits never form a key (made-up numbers)
    expect(phoneKey("０４１２００００００")).toBeNull();
    expect(phoneKey("٠٤١٢٠٠٠٠٠٠")).toBeNull();
  });
});

describe("verifyTurnstile", () => {
  const okJson = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

  it("skips (allows) when neither key is configured", async () => {
    const r = await verifyTurnstile("tok", null, { secret: null, siteKey: null });
    expect(r).toEqual({ ok: true, checked: false, reason: "not_configured" });
  });

  it("fails closed when only one key is configured", async () => {
    expect(await verifyTurnstile("tok", null, { secret: "s", siteKey: null })).toEqual({ ok: false, reason: "misconfigured" });
    expect(await verifyTurnstile("tok", null, { secret: null, siteKey: "k" })).toEqual({ ok: false, reason: "misconfigured" });
  });

  it("rejects a missing token when configured", async () => {
    const f = vi.fn();
    const r = await verifyTurnstile("", "1.2.3.4", { secret: "s", siteKey: "k", fetch: f });
    expect(r).toEqual({ ok: false, reason: "missing_token" });
    expect(f).not.toHaveBeenCalled();
  });

  it("passes a token Cloudflare accepts, sending secret, token and ip", async () => {
    const f = vi.fn().mockImplementation(() => okJson({ success: true }));
    const r = await verifyTurnstile("tok", "1.2.3.4", { secret: "s", siteKey: "k", fetch: f });
    expect(r).toEqual({ ok: true, checked: true });
    const body = new URLSearchParams(f.mock.calls[0][1].body as string);
    expect(body.get("secret")).toBe("s");
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("1.2.3.4");
  });

  it("rejects a token Cloudflare refuses", async () => {
    const f = vi.fn().mockImplementation(() => okJson({ success: false, "error-codes": ["invalid-input-response"] }));
    expect(await verifyTurnstile("tok", null, { secret: "s", siteKey: "k", fetch: f })).toEqual({ ok: false, reason: "rejected" });
  });

  it("treats a bad secret as misconfigured, not as the farmer's fault", async () => {
    const f = vi.fn().mockImplementation(() => okJson({ success: false, "error-codes": ["invalid-input-secret"] }));
    expect(await verifyTurnstile("tok", null, { secret: "s", siteKey: "k", fetch: f })).toEqual({ ok: false, reason: "misconfigured" });
  });

  it("lets the post through when Cloudflare is down", async () => {
    const down = vi.fn().mockImplementation(() => Promise.reject(new Error("ECONNRESET")));
    expect(await verifyTurnstile("tok", null, { secret: "s", siteKey: "k", fetch: down })).toEqual({ ok: true, checked: false, reason: "unavailable" });
    const http500 = vi.fn().mockImplementation(() => okJson({}, 500));
    expect(await verifyTurnstile("tok", null, { secret: "s", siteKey: "k", fetch: http500 })).toEqual({ ok: true, checked: false, reason: "unavailable" });
  });
});

describe("utm helpers", () => {
  it("picks and cleans the three tags from a query string", () => {
    const u = pickUtm(new URLSearchParams("utm_source=Order_Insert&utm_medium=QR&utm_campaign=Box%20Insert%20Dec&gclid=x"));
    expect(u).toEqual({ utm_source: "order_insert", utm_medium: "qr", utm_campaign: "box insert dec" });
  });

  it("drops emails and phone numbers smuggled into tags", () => {
    const u = pickUtm({ utm_source: "joe@example.com", utm_medium: "0412 345 678", utm_campaign: "ok" });
    expect(u).toEqual({ utm_campaign: "ok" });
  });

  it("reads Next searchParams objects (arrays included)", () => {
    expect(pickUtm({ utm_source: ["facebook", "x"], utm_medium: undefined })).toEqual({ utm_source: "facebook" });
  });

  it("reads FormData", () => {
    const fd = new FormData();
    fd.set("utm_source", "google");
    fd.set("utm_medium", "cpc");
    expect(pickUtm(fd)).toEqual({ utm_source: "google", utm_medium: "cpc" });
  });

  it("parses stored values defensively", () => {
    expect(parseStoredUtm('{"utm_source":"facebook","evil":"x"}')).toEqual({ utm_source: "facebook" });
    expect(parseStoredUtm("not json")).toEqual({});
    expect(parseStoredUtm(null)).toEqual({});
    expect(parseStoredUtm("x".repeat(2000))).toEqual({});
  });

  it("builds a carry-along query string", () => {
    expect(utmQuery({})).toBe("");
    expect(utmQuery({ utm_source: "facebook" }, { category: "fencing-contractor" })).toBe(
      "?category=fencing-contractor&utm_source=facebook"
    );
  });

  it("applies QR defaults only when the URL has no tags", () => {
    const d = { utm_source: "order_insert", utm_medium: "qr", utm_campaign: "box_insert" };
    expect(utmWithDefaults({}, d)).toEqual(d);
    expect(utmWithDefaults({ utm_campaign: "spring" }, d)).toEqual({ utm_campaign: "spring" });
    expect(hasUtm({})).toBe(false);
    expect(hasUtm({ utm_medium: "qr" })).toBe(true);
  });
});

import { fireConversion, GA4_EVENT, META_EVENT } from "@/lib/conversions";

describe("fireConversion", () => {
  it("does nothing when no ad tags are on the page", () => {
    expect(fireConversion("job_posted", { reference: "REQ-1" }, {})).toEqual({ ga4: false, meta: false });
  });

  it("uses each platform's standard event names with the reference as dedupe id", () => {
    const gtag = vi.fn();
    const fbq = vi.fn();
    const r = fireConversion("job_posted", { reference: "REQ-ABC", category: "fencing-contractor" }, { gtag, fbq });
    expect(r).toEqual({ ga4: true, meta: true });
    expect(gtag).toHaveBeenCalledWith("event", "generate_lead", expect.objectContaining({ transaction_id: "REQ-ABC", category: "fencing-contractor" }));
    expect(fbq).toHaveBeenCalledWith("track", "Lead", expect.any(Object), { eventID: "REQ-ABC" });
    expect(GA4_EVENT.contractor_signup).toBe("sign_up");
    expect(META_EVENT.contractor_signup).toBe("CompleteRegistration");
  });

  it("survives a broken tag", () => {
    const gtag = vi.fn(() => {
      throw new Error("boom");
    });
    expect(fireConversion("contractor_signup", { reference: "u1" }, { gtag })).toEqual({ ga4: false, meta: false });
  });
});

import { shortLinkTarget } from "@/lib/short-links";

describe("QR short links", () => {
  it("/job goes to the fencing job form with insert tags by default", () => {
    expect(shortLinkTarget("job", new URLSearchParams(""))).toBe(
      "/post/service/request?category=fencing-contractor&utm_source=order_insert&utm_medium=qr&utm_campaign=insert_job"
    );
  });

  it("/fencer goes to the contractor door with insert tags by default", () => {
    expect(shortLinkTarget("fencer", new URLSearchParams(""))).toBe(
      "/for-contractors?utm_source=order_insert&utm_medium=qr&utm_campaign=insert_fencer"
    );
  });

  it("keeps a print run's own tags and drops everything else", () => {
    expect(shortLinkTarget("job", new URLSearchParams("utm_campaign=Autumn_2027&category=evil&next=//x.com"))).toBe(
      "/post/service/request?category=fencing-contractor&utm_campaign=autumn_2027"
    );
  });
});
