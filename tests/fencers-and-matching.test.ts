import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FENCE_TYPE_OPTIONS } from "@/lib/fencing-job";
import {
  confirmedLine,
  headStartKm,
  jobsDoneLine,
  orderCards,
  plainDate,
  rankFencers,
  SKILL_OPTIONS,
  sydneyDate,
  type FencerCard,
  type MatchCandidate,
} from "@/lib/fencers";
import { distanceLabel, knownPostcode, postcodesWithin, roadKm, townFor } from "@/lib/postcode-coords";
import { oncePerFencer } from "@/lib/fencer-duplicates";
import { SAMPLE_FENCERS } from "@/lib/sample-fencers";

const TODAY = "2026-12-22";
let n = 0;
const fencer = (over: Partial<MatchCandidate> = {}): MatchCandidate => ({
  listing_id: `f${String(++n).padStart(3, "0")}`,
  confirmed: true,
  skills: ["hinge_joint"],
  base_postcode: "2800",
  travel_km: 100,
  jobs_done: 0,
  last_active_on: null,
  unanswered: 0,
  ...over,
});
/** Someone we only know from public information. */
const unknown = (over: Partial<MatchCandidate> = {}) => fencer({ confirmed: false, skills: [], travel_km: null, ...over });
const ids = (fs: { listing_id: string }[]) => fs.map((f) => f.listing_id);

describe("distances", () => {
  // Real road distances, near enough. The estimate only has to be fair.
  it.each([
    ["2800", "2795", 55],
    ["2800", "2830", 150],
    ["2800", "2794", 95],
    ["2800", "2870", 100],
    ["2800", "2871", 125],
    ["2800", "2790", 117],
    ["2800", "2866", 35],
    ["2795", "2790", 62],
    ["2830", "2820", 50],
    ["2870", "2871", 34],
    ["2794", "2594", 70],
  ])("%s to %s is about %i km", (a, b, km) => {
    const got = roadKm(a, b)!;
    expect(Math.abs(got - km)).toBeLessThanOrEqual(Math.max(8, km * 0.15));
    expect(roadKm(b, a)).toBe(got);
  });

  it("says nothing about postcodes it doesn't know", () => {
    expect(roadKm("2800", "4870")).toBeNull();
    expect(roadKm("constructor", "2800")).toBeNull();
    expect(roadKm("", "2800")).toBeNull();
    expect(knownPostcode("toString")).toBe(false);
    expect(townFor("9999")).toBeNull();
    expect(distanceLabel(null)).toBeNull();
  });

  it("keeps every town in country NSW, and within reach of Orange", () => {
    const src = readFileSync("lib/postcode-coords.ts", "utf8");
    const codes = [...src.matchAll(/^ {2}"(\d{4})": \[/gm)].map((m) => m[1]);
    expect(codes.length).toBeGreaterThan(90);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) expect(roadKm("2800", c)!, c).toBeLessThan(360);
  });

  it("words a distance as an estimate", () => {
    expect(distanceLabel(0)).toBe("close by");
    expect(distanceLabel(57)).toBe("about 55 km away");
  });

  it("lists the postcodes near a job, and none for one it doesn't know", () => {
    expect(postcodesWithin("2800", 60)).toEqual(expect.arrayContaining(["2800", "2795", "2866"]));
    expect(postcodesWithin("2800", 60)).not.toContain("2830");
    expect(postcodesWithin("4870", 300)).toEqual([]);
  });
});

describe("words and dates", () => {
  it("has a short name for every fence type", () => {
    expect(SKILL_OPTIONS.map((s) => s.slug)).toEqual(FENCE_TYPE_OPTIONS.map((s) => s.slug));
    expect(SKILL_OPTIONS.every((s) => s.label.length > 3 && s.label.length < 32)).toBe(true);
  });
  it("uses the same skills as the database", () => {
    for (const f of ["20261222025750_confirmed_fencers", "20261222030959_fencing_jobs"]) {
      const sql = readFileSync(`supabase/migrations/${f}.sql`, "utf8");
      for (const s of SKILL_OPTIONS) expect(sql, `${f} ${s.slug}`).toContain(`'${s.slug}'`);
    }
  });
  it("uses the date in Orange, not the server's", () => {
    expect(sydneyDate(new Date("2026-12-21T14:00:00Z"))).toBe("2026-12-22");
    expect(plainDate("2026-12-03")).toBe("3 December 2026");
  });
  it("says who confirmed what", () => {
    expect(confirmedLine({ confirmed_on: TODAY })).toBe("✓ Confirmed by the fencer, 22 December 2026");
    expect(jobsDoneLine(0)).toBeNull();
    expect(jobsDoneLine(1)).toBe("1 finished job, confirmed by the farmer");
    expect(jobsDoneLine(4)).toBe("4 finished jobs, confirmed by the farmers");
  });
});

describe("who's best for a job", () => {
  const job = { skill: "hinge_joint", postcode: "2800" };
  const order = (cs: MatchCandidate[], j: { skill: string | null; postcode: string } = job) => ids(rankFencers(j, cs, TODAY).map((m) => m.fencer));

  it("nearest first when nothing else is known", () => {
    const cowra = fencer({ base_postcode: "2794" });
    const orange = fencer();
    const bathurst = fencer({ base_postcode: "2795" });
    const molong = fencer({ base_postcode: "2866" });
    expect(order([cowra, bathurst, orange, molong])).toEqual(ids([orange, molong, bathurst, cowra]));
  });

  it("someone who told us they do this fence comes before a closer unknown", () => {
    const near = unknown();
    const far = fencer({ base_postcode: "2795" });
    expect(order([near, far])).toEqual(ids([far, near]));
  });

  it("unknowns still fill the three, and nobody's skills are guessed", () => {
    expect(rankFencers(job, [unknown(), unknown(), fencer()], TODAY)).toHaveLength(3);
  });

  it.each([
    ["told us their skills and this isn't one", { skills: ["cattle_sheep_yards"] }],
    ["too far for them", { base_postcode: "2830", travel_km: 50 }],
    ["unknown base postcode", { base_postcode: "4870" }],
    ["hasn't said how far, and it's over two hours", { base_postcode: "2880", travel_km: null }],
  ])("leaves out: %s", (_why, over) => {
    const out = fencer(over);
    expect(order([fencer(), out])).not.toContain(out.listing_id);
  });

  it("not sure matches any skill; a postcode with no distance matches nobody", () => {
    expect(order([fencer(), fencer({ skills: ["boundary_repairs"] })], { skill: null, postcode: "2800" })).toHaveLength(2);
    expect(order([fencer()], { skill: null, postcode: "4870" })).toEqual([]);
  });

  it("finished jobs and being active move someone up; ignoring farmers moves them down", () => {
    const orange = fencer();
    const molong = fencer({ base_postcode: "2866", jobs_done: 4 });
    expect(order([orange, molong])).toEqual(ids([molong, orange]));
    const quiet = fencer({ unanswered: 3 });
    const next = fencer({ base_postcode: "2866" });
    expect(order([quiet, next])).toEqual(ids([next, quiet]));
  });

  it("activity has a limit, so a far-off fencer can't take over a district", () => {
    expect(headStartKm({ jobs_done: 500, last_active_on: TODAY }, TODAY)).toBe(60);
    expect(headStartKm({ jobs_done: 0, last_active_on: "2026-06-01", unanswered: 50 }, TODAY)).toBe(-45);
  });
});

describe("one fencer listed twice", () => {
  const row = (id: string, title: string, over: object = {}) => ({
    id,
    title,
    postcode: "2800",
    kind: "service_offering",
    category: { slug: "fencing-contractor" },
    ...over,
  });
  const twice = [
    row("a", "Fixture Bros Fencing"),
    row("b", "Fixture Bros Contracting", { source_url: "https://fixture.example/" }),
    row("c", "Somebody Else Fencing"),
  ];
  const ids = (confirmed: string[]) => oncePerFencer(twice, new Set(confirmed)).map((r) => r.id);
  it("shows the stronger listing once", () => {
    expect(ids([])).toEqual(["b", "c"]);
  });
  it("keeps the confirmed one, even when the copy looks stronger", () => {
    expect(ids(["a"])).toEqual(["a", "c"]);
  });
  it("never joins farmers' job requests", () => {
    const jobs = [row("j1", "New boundary fence", { kind: "service_request" }), row("j2", "New boundary fence", { kind: "service_request" })];
    expect(oncePerFencer(jobs, new Set())).toHaveLength(2);
  });
});

describe("ordering the cards", () => {
  const cards = [...SAMPLE_FENCERS] as FencerCard[];
  it("four finished jobs put Molong ahead of Orange, then nearest first", () => {
    const r = orderCards(cards, "2800", TODAY, false);
    expect(r.cards.map((c) => c.suburb)).toEqual(["Molong", "Orange", "Bathurst", "Cowra"]);
    expect(r.tooFar).toBe(0);
  });
  it("with a postcode typed in, shows only fencers who go that far and counts the rest", () => {
    const r = orderCards(cards, "2830", TODAY, true);
    expect(r.cards.map((c) => c.suburb)).toEqual(["Molong"]);
    expect(r.tooFar).toBe(3);
  });
  it("samples are marked, use fiction-only numbers and our own pictures", () => {
    for (const c of cards) {
      expect(c.sample).toBe(true);
      expect(c.title).toMatch(/^Sample /);
      if (c.public_phone) expect(c.public_phone).toMatch(/^0491 570 (006|156|157|158)$/);
      for (const p of c.photo_urls) expect(readFileSync(`public${p}`, "utf8")).toContain("SAMPLE PICTURE");
    }
  });
});
