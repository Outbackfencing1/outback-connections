import { describe, expect, it } from "vitest";
import {
  checkJobPost,
  checkOutcome,
  cleanCode,
  parseCost,
  parseMetres,
  totalJobs,
  type JobRow,
} from "@/lib/fencing-job-intake";
import { isPracticeMode } from "@/lib/practice-mode";
import { codeText, DAILY_CAP, followupText, jobToFencerText, maskCode, mayText, smsMode, testNumbers } from "@/lib/sms-policy";

const TEST = "+61491570006";
const OTHER = "+61491570156";

describe("texts are off unless told otherwise", () => {
  it.each([undefined, "", "off", "live", "on", "true", "TEST", " test"])("SMS_MODE=%s means off", (v) => {
    expect(smsMode({ SMS_MODE: v })).toBe("off");
    expect(mayText(TEST, 0, { SMS_MODE: v, SMS_TEST_NUMBERS: TEST })).toBe("off");
  });
  it("test mode only reaches listed numbers, in any format", () => {
    const env = { SMS_MODE: "test", SMS_TEST_NUMBERS: "0491 570 006, not-a-number; 02 6361 0000" };
    expect([...testNumbers(env)]).toEqual([TEST]);
    expect(mayText("0491570006", 0, env)).toBe("send");
    expect(mayText(OTHER, 0, env)).toBe("blocked_not_test");
    expect(mayText("rubbish", 0, env)).toBe("blocked_not_test");
  });
  it("an empty list reaches nobody", () => {
    expect(mayText(TEST, 0, { SMS_MODE: "test" })).toBe("blocked_not_test");
  });
  it("a preview never sends, whatever its settings say", () => {
    expect(mayText(TEST, 0, { VERCEL_ENV: "preview", SMS_MODE: "test", SMS_TEST_NUMBERS: TEST })).toBe("off");
  });
  it("stops at the daily limit, and when the count failed", () => {
    const env = { SMS_MODE: "test", SMS_TEST_NUMBERS: TEST };
    expect(mayText(TEST, DAILY_CAP, env)).toBe("blocked_cap");
    expect(mayText(TEST, Number.POSITIVE_INFINITY, env)).toBe("blocked_cap");
  });
  it("practice mode is for previews, never production", () => {
    expect(isPracticeMode({ VERCEL_ENV: "preview" })).toBe(true);
    expect(isPracticeMode({ VERCEL_ENV: "production", SAMPLE_FENCERS: "1" })).toBe(false);
    expect(isPracticeMode({})).toBe(false);
  });
});

describe("the words", () => {
  const args = {
    skill: "hinge_joint",
    details: "800m along the creek \u2014 it\u2019s steep \ud83d\ude80",
    postcode: "2800",
    distanceKm: 42,
    farmerMobile: OTHER,
    reference: "JOB-ABCD2345",
    stopUrl: "https://www.outbackconnections.com.au/s/abcdefghijkl",
  };
  it("tells the fencer who we are, where, how far, who to ring and how to stop", () => {
    const t = jobToFencerText(args);
    expect(t).toContain("Outback Connections:");
    expect(t).toContain("Orange 2800, about 40 km from you");
    expect(t).toContain("Stock fences (hinge joint)");
    expect(t).toContain("0491 570 156");
    expect(t).toContain("Stop these texts: https://");
    expect(t).toMatch(/^[\x20-\x7E]+$/);
    expect(t).toContain("it's steep");
  });
  it("keeps long descriptions short, and copes with none", () => {
    expect(jobToFencerText({ ...args, details: "x".repeat(300) }).length).toBeLessThan(460);
    expect(jobToFencerText({ ...args, details: null, skill: null })).toContain("Not sure what fence yet. Ring the farmer");
  });
  it("never logs a code", () => {
    expect(maskCode(codeText("482913"))).not.toContain("482913");
    expect(maskCode(codeText("482913"))).toContain("******");
  });
  it("asks for metres and cost", () => {
    expect(followupText({ reference: "JOB-1", url: "https://x.test/j/abc" })).toMatch(/get done.*metres.*cost.*https:\/\/x\.test\/j\/abc/);
  });
});

describe("the farmer's post", () => {
  const good = { skill: "hinge_joint", postcode: "2800", mobile: "0491 570 156", consent: "yes", details: "About 800m" };
  it("takes four answers and no account", () => {
    const r = checkJobPost(good);
    expect(r).toMatchObject({ ok: true, honeypot: false, value: { skill: "hinge_joint", postcode: "2800", details: "About 800m" } });
    if (r.ok) expect(r.value.mobile.e164).toBe(OTHER);
    expect(checkJobPost({ ...good, skill: "not_sure", details: "" })).toMatchObject({ ok: true, value: { skill: null, details: null } });
  });
  it("says what's missing in plain words", () => {
    const r = checkJobPost({});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["consent", "mobile", "postcode", "skill"]);
  });
  it("refuses landlines, half postcodes, made-up skills and web links", () => {
    expect(checkJobPost({ ...good, mobile: "02 6361 0000" }).ok).toBe(false);
    expect(checkJobPost({ ...good, postcode: "28" }).ok).toBe(false);
    expect(checkJobPost({ ...good, skill: "toString" }).ok).toBe(false);
    for (const d of ["see https://evil.test/x", "go to www.evil.test", "win at prizes.com now", "evil.xyz"]) {
      expect(checkJobPost({ ...good, details: d }).ok, d).toBe(false);
    }
    expect(checkJobPost({ ...good, details: "Fix 3 strainers.Then clear the line." }).ok).toBe(true);
  });
  it("spots the hidden field bots fill in", () => {
    expect(checkJobPost({ ...good, website: "x" })).toMatchObject({ ok: true, honeypot: true });
  });
  it("reads a code however it's typed", () => {
    expect(cleanCode(" 123 456 ")).toBe("123456");
    expect(cleanCode("12345")).toBeNull();
    expect(cleanCode("12345a")).toBeNull();
  });
});

describe("did it get done?", () => {
  it.each([["800", 800], ["800m", 800], ["1,200 metres", 1200], ["1.2 km", 1200], ["about 500 m", 500], ["2km", 2000], ["lots", null], ["0", null], ["-5", null], ["800 or 900", null]])("metres %s", (s, v) => {
    expect(parseMetres(s)).toBe(v);
  });
  it.each([["$12,500", 12500], ["12500", 12500], ["12.5k", 12500], ["$ 900.50", 900.5], ["too much", null], ["0", null]])("cost %s", (s, v) => {
    expect(parseCost(s)).toBe(v);
  });
  it("lets a farmer skip a number, but not write nonsense", () => {
    expect(checkOutcome({ outcome: "done", metres: "", cost: "" })).toEqual({ ok: true, value: { outcome: "done", metres: null, cost: null } });
    expect(checkOutcome({ outcome: "done", metres: "heaps" }).ok).toBe(false);
    expect(checkOutcome({ outcome: "not_yet", metres: "800", cost: "1" })).toEqual({ ok: true, value: { outcome: "not_yet", metres: null, cost: null } });
    expect(checkOutcome({}).ok).toBe(false);
  });
});

describe("the dashboard totals", () => {
  const row = (r: Partial<JobRow>): JobRow => ({ status: "matched", followup_sent_at: null, outcome: null, outcome_metres: null, outcome_cost: null, ...r });
  it("adds up only what farmers told us", () => {
    const t = totalJobs([
      row({ status: "awaiting_code" }),
      row({ status: "needs_help" }),
      row({ status: "verified" }),
      row({ outcome: "done", outcome_metres: 1000, outcome_cost: "13000.00", followup_sent_at: "x" }),
      row({ outcome: "done", outcome_metres: 500, outcome_cost: null, followup_sent_at: "x" }),
      row({ outcome: "not_yet", followup_sent_at: "x" }),
      row({ followup_sent_at: "x" }),
    ]);
    expect(t).toEqual({ posted: 6, matched: 4, needsHelp: 2, asked: 4, answered: 3, done: 2, metres: 1500, cost: 13000, perMetre: 13 });
  });
  it("shows no dollars a metre until there's a real answer", () => {
    expect(totalJobs([]).perMetre).toBeNull();
  });
});
