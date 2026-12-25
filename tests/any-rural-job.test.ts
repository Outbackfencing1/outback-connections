import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAuLandline } from "@/lib/au-mobile";
import { rankFencers, ratingLine, type MatchCandidate } from "@/lib/fencers";
import { checkAnyPost, checkBoard, checkDetails, checkRating, checkWorkPost } from "@/lib/fencing-job-intake";
import { postWorkHref } from "@/lib/job-form";
import { farmerText, finishedText, jobWork, selfDescription, takerText } from "@/lib/job-messages";
import { hashCode, phoneCheckOn } from "@/lib/phone-check";
import { landlineFromRawPayloads } from "@/lib/private-contact";
import { practiceFarmerView } from "@/lib/sample-fencers";
import { matchCategories, WORK_TYPES, workForCategory } from "@/lib/work-types";

const errorsOf = (r: { ok: boolean; errors?: object }) => (r.ok ? [] : Object.keys(r.errors!).sort());
const DRAFT = readFileSync("supabase/migrations/_drafts/20261225160000_any_rural_job.sql", "utf8");
const shear = { work: "shearing", notes: "Shear 600 Merino ewes", postcode: "2870", timing: "within_1_month" };

describe("asking for any rural job", () => {
  it("takes the job in the farmer's words", () => {
    const r = checkWorkPost(shear);
    expect(r).toMatchObject({ ok: true, honeypot: false, value: { ...shear, skill: null, metres: null } });
  });
  it("says what's missing, and refuses links and made-up kinds of work", () => {
    expect(errorsOf(checkWorkPost({ work: "shearing" }))).toEqual(["notes", "postcode", "timing"]);
    expect(errorsOf(checkWorkPost({ ...shear, notes: "see www.scam.example.com now" }))).toEqual(["notes"]);
    expect(errorsOf(checkWorkPost({ ...shear, work: "toString" }))).toEqual(["_"]);
    expect(errorsOf(checkWorkPost({ ...shear, notes: "x".repeat(301) }))).toEqual(["notes"]);
  });
  it("fencing keeps its own questions", () => {
    const get = (o: Record<string, string>) => (k: string) => o[k];
    expect(checkAnyPost(get({ skill: "hinge_joint", postcode: "2800", metres: "800", timing: "within_1_month" }))).toMatchObject({ ok: true, value: { work: "fencing", metres: 800 } });
    expect(checkAnyPost(get(shear))).toMatchObject({ ok: true, value: { work: "shearing" } });
  });
  it("links go to the right form", () => {
    expect(postWorkHref()).toBe("/post/work");
    expect(postWorkHref({ work: "fencing", postcode: "2800" })).toBe("/post/fencing-job?postcode=2800");
    expect(postWorkHref({ work: "shearing", for: "a-b" })).toBe("/post/work?work=shearing&for=a-b");
  });
});

describe("kinds of work", () => {
  it("the database knows the same ones", () => {
    const lists = [...DRAFT.matchAll(/'fencing', 'earthworks'[\s\S]*?'other'/g)].map((m) => [...m[0].matchAll(/'(\w+)'/g)].map((x) => x[1]));
    expect(lists).toHaveLength(2);
    for (const l of lists) expect(l).toEqual(WORK_TYPES.map((w) => w.slug));
  });
  it("nobody is guessed from 'other rural service', and shops fall under something else", () => {
    for (const w of WORK_TYPES) expect(matchCategories(w.slug)).not.toContain("services-other");
    expect(workForCategory("shearing-team")).toBe("shearing");
    expect(workForCategory("livestock-freight")).toBe("stock_transport");
    expect(workForCategory("services-other")).toBe("other");
    expect(workForCategory(null)).toBe("other");
  });
});

describe("the best three for any work", () => {
  const p = (listing_id: string, over: Partial<MatchCandidate> = {}): MatchCandidate => ({
    listing_id, confirmed: false, skills: [], base_postcode: "2870", travel_km: null, jobs_done: 0, last_active_on: null, unanswered: 0, ...over,
  });
  it("someone who told us they do it comes first; someone who told us they don't is left out", () => {
    const ranked = rankFencers(
      { work: "shearing", skill: null, postcode: "2870" },
      [p("listed"), p("told", { confirmed: true, work_types: ["shearing", "stock_work"], base_postcode: "2871" }), p("not", { confirmed: true, work_types: ["welding"] })],
      "2026-12-25"
    );
    expect(ranked.map((m) => m.fencer.listing_id)).toEqual(["told", "listed"]);
  });
});

describe("words", () => {
  const link = "https://www.outbackconnections.com.au/j/AbCdEfGh1234";
  it("the farmer's text carries their own words", () => {
    const t = farmerText({ ...shear, skill: null, metres: null }, link);
    expect(t).toContain("after someone for shearing near Parkes 2870, in the next month. Shear 600 Merino ewes. Can you do it?");
    expect(t.endsWith(link)).toBe(true);
    expect(jobWork({ work: "transport", skill: null, metres: null })).toBe("carting");
  });
  it("someone off the board says who they are and where they saw it", () => {
    expect(takerText({ ...shear, skill: null, metres: null }, "Test Shearing")).toContain("it's Test Shearing. I saw your shearing job near Parkes 2870 on Outback Connections");
    expect(finishedText(link, "shearing")).not.toMatch(/fence|metres/);
  });
  it("a page only says what they told us", () => {
    expect(selfDescription({ work: ["fencing", "welding"], skills: ["hinge_joint"], travel_km: 100, about: "Own ute", postcode: "2866" })).toBe(
      "Stock fence and welding from Molong 2866. Travels up to 100 km. Own ute. Added by the owner."
    );
  });
});

describe("telling us what you do", () => {
  it("needs work, and kinds of fence only for fencers", () => {
    expect(errorsOf(checkDetails({ work: [], travel_km: "100" }))).toEqual(["work"]);
    expect(errorsOf(checkDetails({ work: ["fencing"], travel_km: "100" }))).toEqual(["skills"]);
    expect(checkDetails({ work: ["welding"], skills: ["hinge_joint"], travel_km: "100", about: " " })).toEqual({ ok: true, value: { work: ["welding"], skills: [], travel_km: 100, about: null } });
    expect(errorsOf(checkDetails({ work: WORK_TYPES.slice(1, 7).map((w) => w.slug), travel_km: "100" }))).toEqual(["work"]);
    expect(errorsOf(checkDetails({ work: ["welding"], travel_km: "100", about: "http://x.example" }))).toEqual(["about"]);
  });
});

describe("the jobs board and ratings", () => {
  it("a number only goes up with a tick", () => {
    expect(errorsOf(checkBoard({ name: "Sam", mobile: "0491 570 006" }))).toEqual(["consent"]);
    expect(errorsOf(checkBoard({}))).toEqual(["consent", "mobile", "name"]);
    expect(checkBoard({ name: "Sam", mobile: "0491 570 006", consent: "yes" })).toMatchObject({ ok: true });
  });
  it("a rating is one to five, and skipping it is fine", () => {
    expect(checkRating({})).toEqual({ ok: true, value: null });
    expect(checkRating({ stars: "5", words: "Good job" })).toEqual({ ok: true, value: { stars: 5, words: "Good job" } });
    for (const stars of ["0", "6", "4.5", "x"]) expect(errorsOf(checkRating({ stars }))).toEqual(["stars"]);
    expect(ratingLine({ rating_count: 3, rating_total: 14 })).toBe("4.7 out of 5 from 3 farmers");
    expect(ratingLine({ rating_count: 0, rating_total: 0 })).toBeNull();
  });
  it("nobody signed in can write a review around our server", () => {
    expect(DRAFT).toMatch(/drop policy if exists "Authenticated users insert own vendor reviews"/);
    expect(DRAFT).toMatch(/revoke insert, update, delete, truncate on public\.vendor_reviews from anon, authenticated/);
    expect(readFileSync("app/reviews/actions.ts", "utf8")).toContain("dealingListing");
    expect(readFileSync("app/reviews/actions.ts", "utf8")).not.toContain("submitQuickVouch");
  });
});

describe("numbers", () => {
  it("reads a landline, and only uses it when there's no mobile", () => {
    expect(parseAuLandline("02 5550 0142")).toMatchObject({ display: "(02) 5550 0142", e164: "+61255500142" });
    expect(parseAuLandline("0491 570 006")).toBeNull();
    expect(landlineFromRawPayloads([{ phone: "0491 570 006" }, { phone: "(02) 5550 0142" }])?.national).toBe("0255500142");
  });
  it("draft previews only show numbers that ring nobody", () => {
    const v = practiceFarmerView({ work: "cropping", notes: "Bale 40 ha", skill: null, postcode: "2871", metres: null, timing: "flexible_planning" }, "practice-farmer", "x", "2026-12-25");
    expect(v.matches.length).toBeGreaterThan(0);
    for (const m of v.matches) expect(m.mobile?.display ?? m.landline?.display).toMatch(/^(0491 57\d \d{3}|\(02\) 5550 0142)$/);
  });
});

describe("the phone check", () => {
  const set = { PHONE_CHECK: "on", TWILIO_ACCOUNT_SID: "a", TWILIO_AUTH_TOKEN: "b", TWILIO_FROM: "c" };
  it("is off until someone turns it on, and never on a draft", () => {
    expect(phoneCheckOn({})).toBe(false);
    expect(phoneCheckOn({ ...set, PHONE_CHECK: undefined })).toBe(false);
    expect(phoneCheckOn(set)).toBe(true);
    expect(phoneCheckOn({ ...set, VERCEL_ENV: "preview" })).toBe(false);
  });
  it("a code only fits the listing it was sent for", () => {
    expect(hashCode("a", "123456")).not.toBe(hashCode("b", "123456"));
    expect(hashCode("a", "123456")).not.toContain("123456");
  });
});
