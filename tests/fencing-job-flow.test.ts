import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  callDays,
  checkDetails,
  checkJobPost,
  checkMaterials,
  checkNewFencer,
  checkOutcome,
  checkReply,
  NOT_SURE,
  parseCost,
  parseMetres,
  SOMEONE_ELSE,
  TIMING_CHOICES,
  totalJobs,
  type JobRow,
} from "@/lib/fencing-job-intake";
import { FENCE_TIMING_OPTIONS } from "@/lib/fencing-job";
import { farmerText, finishedText, jobWork, replyLine, replyText, selfDescription, smsHref } from "@/lib/job-messages";
import { postFencingJobHref, requestFormHref } from "@/lib/job-form";
import { isPracticeMode } from "@/lib/practice-mode";
import { mobileFromRawPayloads } from "@/lib/private-contact";
import { practiceFarmerView, practiceFencerView } from "@/lib/sample-fencers";

const TODAY = "2026-12-22";
const errorsOf = (r: { ok: boolean; errors?: Record<string, string> }) => (r.ok ? [] : Object.keys(r.errors ?? {}).sort());

describe("the farmer's four answers", () => {
  const good = { skill: "hinge_joint", postcode: "2800", metres: "800", timing: "within_1_month" };
  it("takes them", () => {
    expect(checkJobPost(good)).toEqual({ ok: true, honeypot: false, value: { work: "fencing", notes: null, ...good, metres: 800 } });
  });
  it("not sure what fence, and no metres, are both fine", () => {
    expect(checkJobPost({ ...good, skill: NOT_SURE, metres: "" })).toMatchObject({ ok: true, value: { skill: null, metres: null } });
  });
  it("an empty form lists what's missing, and metres isn't one", () => {
    expect(errorsOf(checkJobPost({}))).toEqual(["postcode", "skill", "timing"]);
    expect(errorsOf(checkJobPost({ ...good, metres: "heaps", skill: "constructor" }))).toEqual(["metres", "skill"]);
  });
  it("flags a filled-in hidden field", () => {
    expect(checkJobPost({ ...good, website: "x" })).toMatchObject({ ok: true, honeypot: true });
  });
  it("offers the same times as the old request form", () => {
    expect(TIMING_CHOICES.map((t) => t.slug).sort()).toEqual(FENCE_TIMING_OPTIONS.map((t) => t.slug).sort());
  });
  it.each([
    ["800", 800],
    ["1,200 metres", 1200],
    ["about 1.2 km", 1200],
    ["0", null],
    ["-5", null],
    ["800 or so", null],
  ])("reads %j metres as %j", (typed, metres) => expect(parseMetres(typed)).toBe(metres));
  it.each([
    ["$12,500", 12500],
    ["12.5k", 12500],
    ["12.50", 12.5],
    ["free", null],
  ])("reads %j dollars as %j", (typed, cost) => expect(parseCost(typed)).toBe(cost));
});

describe("the fencer's answer", () => {
  it("a price needs an amount and what it's for", () => {
    expect(checkReply({ kind: "price", price: "$9,600", per: "job" }, TODAY)).toEqual({ ok: true, value: { kind: "price", price: 9600, per: "job" } });
    expect(errorsOf(checkReply({ kind: "price" }, TODAY))).toEqual(["per", "price"]);
  });
  it("a time to ring is one of the next seven days", () => {
    expect(callDays("2026-12-29").at(-1)).toBe("2027-01-04");
    expect(checkReply({ kind: "call", call_on: "2026-12-23", call_part: "evening" }, TODAY).ok).toBe(true);
    expect(errorsOf(checkReply({ kind: "call", call_on: "2026-12-21", call_part: "noonish" }, TODAY))).toEqual(["call_on", "call_part"]);
  });
  it("tapping I can do it alone isn't an answer", () => {
    expect(errorsOf(checkReply({}, TODAY))).toEqual(["kind"]);
  });
});

describe("how the job went", () => {
  it("done needs who did it; metres and cost can be skipped", () => {
    expect(checkOutcome({ outcome: "done", who: "2", metres: "800", cost: "$12,500" })).toEqual({
      ok: true,
      value: { outcome: "done", rank: 2, metres: 800, cost: 12500 },
    });
    expect(checkOutcome({ outcome: "done", who: SOMEONE_ELSE })).toMatchObject({ ok: true, value: { rank: null, metres: null, cost: null } });
    expect(errorsOf(checkOutcome({ outcome: "done", who: "9", metres: "x", cost: "y" }))).toEqual(["cost", "metres", "who"]);
  });
  it("not done never records numbers or a fencer", () => {
    expect(checkOutcome({ outcome: "not_yet", who: "1", metres: "800", cost: "1" })).toMatchObject({ value: { rank: null, metres: null, cost: null } });
  });
  it("counts each step once a job, and prices a metre only from jobs with both numbers", () => {
    const row = (r: Partial<JobRow>): JobRow => ({ texted: false, replied: false, outcome: null, outcome_metres: null, outcome_cost: null, ...r });
    expect(
      totalJobs([
        row({}),
        row({ texted: true }),
        row({ texted: true, replied: true, outcome: "done", outcome_metres: 800, outcome_cost: "9600.00" }),
        row({ texted: true, replied: true, outcome: "done", outcome_metres: 500 }),
        row({ outcome: "not_going_ahead", outcome_metres: 99 }),
      ])
    ).toEqual({ posted: 5, texted: 3, replied: 2, done: 2, metres: 1300, cost: 9600, perMetre: 12 });
  });
});

describe("mesh and pickets, and adding yourself", () => {
  it("Daryl needs a name, mobile, metres and a yes", () => {
    expect(checkMaterials({ name: "Sam", mobile: "0491570110", metres: "800", consent: "yes" })).toMatchObject({
      ok: true,
      value: { name: "Sam", metres: 800, mobile: { e164: "+61491570110" } },
    });
    expect(errorsOf(checkMaterials({}))).toEqual(["consent", "metres", "mobile", "name"]);
  });
  it("adding yourself needs skills, area, a mobile and a yes", () => {
    const good = { name: "Sam's Fencing", skills: ["hinge_joint", "made_up"], postcode: "2800", travel_km: "100", mobile: "0491 570 110", consent: "yes" };
    expect(checkNewFencer(good)).toMatchObject({ ok: true, value: { skills: ["hinge_joint"], travel_km: 100 } });
    expect(errorsOf(checkNewFencer({}))).toEqual(["consent", "mobile", "name", "postcode", "skills", "travel_km"]);
    expect(errorsOf(checkNewFencer({ ...good, mobile: "02 6361 0000" }))).toEqual(["mobile"]);
    expect(errorsOf(checkNewFencer({ ...good, name: "Cheap fences www.spam.com" }))).toEqual(["name"]);
  });
  it("details made up by someone poking at the form don't get through", () => {
    expect(errorsOf(checkDetails({ skills: ["toString"], travel_km: "5000" }))).toEqual(["skills", "travel_km"]);
  });
});

describe("the messages already written", () => {
  const job = { skill: "hinge_joint", postcode: "2800", metres: 800, timing: "within_1_month" };
  const link = "https://www.outbackconnections.com.au/j/AbCdEfGh1234";
  it("the farmer's text says the job, the place, the time and the link", () => {
    expect(farmerText(job, link)).toBe(
      `G'day, I'm after a fencer for about 800 m of stock fence near Orange 2800, in the next month. Can you do it? Tap here to say yes and give a price or a time to ring. No sign-in: ${link}`
    );
    expect(jobWork({ skill: null, metres: null })).toBe("fencing");
  });
  it("opens the messages app with the words in place, link last", () => {
    const href = smsHref("+61491570006", farmerText(job, link));
    expect(href.startsWith("sms:+61491570006?&body=G")).toBe(true);
    expect(decodeURIComponent(href.split("body=")[1])).toBe(farmerText(job, link));
    expect(href).not.toMatch(/[\s"<>]/);
  });
  it("the fencer's answer reads the way people talk", () => {
    expect(replyText(job, { kind: "price", price: 12.5, per: "metre" })).toBe("G'day, I can do the fencing near Orange 2800. My price is $12.50 a metre.");
    expect(replyText(job, { kind: "call", on: "2026-12-23", part: "evening" })).toBe("G'day, I can do the fencing near Orange 2800. I'll ring you Wednesday 23 December, in the evening.");
    expect(replyLine({ kind: "price", price: 9600, per: "job" })).toBe("$9,600 for the job");
    expect(finishedText(link)).toContain(link);
  });
  it("a new fencer's page only says what they told us", () => {
    expect(selfDescription({ skills: ["hinge_joint", "cattle_sheep_yards"], travel_km: 100, postcode: "2866" })).toBe(
      "Stock fence and yards and gates from Molong 2866. Travels up to 100 km. Added by the owner."
    );
  });
});

describe("whose number a text goes to", () => {
  it("finds the first mobile, whatever the source called it, and skips landlines", () => {
    expect(mobileFromRawPayloads([{ phone: "02 6361 0000" }, null, "x", { phone: "0491 570 006" }])?.e164).toBe("+61491570006");
    expect(mobileFromRawPayloads([{ phone: "1300 123 456" }, []])).toBeNull();
  });
});

describe("draft previews", () => {
  it("practise on previews, never in production", () => {
    expect(isPracticeMode({ VERCEL_ENV: "preview" })).toBe(true);
    expect(isPracticeMode({ VERCEL_ENV: "production", SAMPLE_FENCERS: "1" })).toBe(false);
    expect(isPracticeMode({})).toBe(false);
    expect(isPracticeMode({ SAMPLE_FENCERS: "1" })).toBe(true);
  });
  it("show only fiction-only numbers", () => {
    const job = { work: "fencing" as const, notes: null, skill: null, postcode: "2800", metres: null, timing: "flexible_planning" as const };
    const v = practiceFarmerView(job, "practice-farmer", "http://localhost/j/practice-fencer", TODAY);
    expect(v.matches).toHaveLength(3);
    for (const m of v.matches) expect(m.mobile?.display).toMatch(/^0491 570 (006|156|157|158|159)$/);
    expect(practiceFencerView(job, "practice-fencer").mobile).toBe("0491 570 159");
  });
});

describe("links and what's gone", () => {
  it("post-a-job links carry the postcode", () => {
    expect(postFencingJobHref()).toBe("/post/fencing-job");
    expect(postFencingJobHref("2800")).toBe("/post/fencing-job?postcode=2800");
    expect(requestFormHref("2800")).toBe("/post/service/request?category=fencing-contractor&postcode=2800");
  });
  it("nothing here can send a text, and the calling screen is gone", () => {
    for (const f of ["lib/sms.ts", "app/dashboard/fencers/page.tsx", "app/api/cron/fencing-job-followups/route.ts"]) expect(existsSync(f), f).toBe(false);
    expect(readFileSync("vercel.json", "utf8")).not.toContain("fencing-job");
    expect(readFileSync(".env.example", "utf8")).not.toMatch(/twilio/i);
  });
});
