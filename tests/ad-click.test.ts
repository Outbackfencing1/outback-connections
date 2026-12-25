import { beforeEach, describe, expect, it, vi } from "vitest";
import { adClickFrom, adCookieValue, parseAdCookie } from "@/lib/ad-click";
import { buildVisitPayload } from "@/lib/visit-sources";

const GCLID = "Cj0KCQiA_test-Click_ID1234567890";
const NOW = new Date("2026-12-26T00:00:00Z");
const q = (s: string) => new URLSearchParams(s);

const state = vi.hoisted(() => ({ jar: {} as Record<string, string>, sent: {} as Record<string, string>, upsert: vi.fn(), practice: false }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (state.jar[n] ? { value: state.jar[n] } : undefined) }),
  headers: async () => new Headers(state.sent),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ upsert: state.upsert }) }) }));
vi.mock("@/lib/practice-mode", () => ({ isPracticeMode: () => state.practice }));

describe("the ad click on an address", () => {
  it("finds Google's three click IDs and nothing else", () => {
    expect(adClickFrom(q(`gclid=${GCLID}`))).toEqual({ param: "gclid", id: GCLID });
    expect(adClickFrom(q("wbraid=CjkKCQiAtest12345"))).toEqual({ param: "wbraid", id: "CjkKCQiAtest12345" });
    expect(adClickFrom(q("fbclid=IwAR0abcdefghijk"))).toBeNull();
    expect(adClickFrom(q("gclid=<script>alert(1)</script>"))).toBeNull();
    expect(adClickFrom(q("gclid=short"))).toBeNull();
  });

  it("survives the round trip through the cookie", () => {
    const click = { param: "gclid" as const, id: GCLID };
    expect(parseAdCookie(adCookieValue(click, NOW))).toEqual({ ok: true, click, clickedAt: NOW });
    expect(parseAdCookie(adCookieValue(null, NOW))).toEqual({ ok: false });
  });

  it("ignores a cookie we didn't write", () => {
    for (const raw of [undefined, "", "yes", `gclid.${GCLID}`, `gclid.${GCLID}.soon`, `gclid.${GCLID}.1798243200.x`, `other.${GCLID}.1798243200`]) {
      expect(parseAdCookie(raw)).toBeNull();
    }
  });
});

describe("an ad link nobody tagged", () => {
  const visit = (href: string) => buildVisitPayload({ href, referrer: "https://www.google.com/", privacySignal: false });

  it("still counts as a paid Google visit, without keeping the click ID", () => {
    const p = visit(`https://www.outbackconnections.com.au/post/work?gclid=${GCLID}`);
    expect(p).toMatchObject({ utm_source: "google", utm_medium: "cpc" });
    expect(JSON.stringify(p)).not.toContain(GCLID);
  });

  it("keeps the link's own tags when it has them", () => {
    const p = visit(`https://www.outbackconnections.com.au/?gclid=${GCLID}&utm_source=google&utm_medium=cpc&utm_campaign=connections_nsw`);
    expect(p).toMatchObject({ utm_campaign: "connections_nsw" });
  });
});

describe("recordAdResult", () => {
  beforeEach(() => {
    state.jar = {};
    state.sent = {};
    state.practice = false;
    state.upsert.mockReset().mockResolvedValue({ error: null });
  });
  const record = async () => (await import("@/lib/ad-results")).recordAdResult("job");
  const yes = adCookieValue({ param: "gclid", id: GCLID }, NOW);

  it("saves the click, the kind and the time, and nothing about the person", async () => {
    state.jar = { oc_ad: yes };
    await record();
    expect(state.upsert).toHaveBeenCalledWith(
      { kind: "job", click_param: "gclid", click_id: GCLID, clicked_at: NOW.toISOString() },
      { onConflict: "kind,click_id", ignoreDuplicates: true }
    );
  });

  it("saves nothing without a yes, for our own team, or on a practice site", async () => {
    await record();
    state.jar = { oc_ad: "no" };
    await record();
    state.jar = { oc_ad: yes, oc_internal: "1" };
    await record();
    state.jar = { oc_ad: yes };
    state.practice = true;
    await record();
    expect(state.upsert).not.toHaveBeenCalled();
  });

  it("takes a privacy signal as a no, even after a yes", async () => {
    state.jar = { oc_ad: yes };
    for (const sent of [{ "sec-gpc": "1" }, { dnt: "1" }]) {
      state.sent = sent as unknown as Record<string, string>;
      await record();
    }
    expect(state.upsert).not.toHaveBeenCalled();
  });

  it("never breaks the job when saving fails", async () => {
    state.jar = { oc_ad: yes };
    state.upsert.mockRejectedValue(new Error("down"));
    await expect(record()).resolves.toBeUndefined();
  });
});
