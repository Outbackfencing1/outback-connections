import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FENCE_TYPE_OPTIONS } from "@/lib/fencing-job";
import {
  availabilityLine,
  orderCards,
  pickFencers,
  plainDate,
  SKILL_OPTIONS,
  sydneyDate,
  type FencerCard,
  type MatchCandidate,
} from "@/lib/fencers";
import { distanceLabel, knownPostcode, roadKm, townFor } from "@/lib/postcode-coords";
import { SAMPLE_FENCERS } from "@/lib/sample-fencers";

const TODAY = "2026-12-22";
let n = 0;
const fencer = (over: Partial<MatchCandidate> = {}): MatchCandidate => ({
  listing_id: `f${String(++n).padStart(3, "0")}`,
  title: `Fencer ${n}`,
  confirmed_on: "2026-12-01",
  skills: ["hinge_joint"],
  base_postcode: "2800",
  travel_km: 100,
  taking_work: true,
  booked_until: null,
  public_phone: null,
  photo_urls: [],
  live: true,
  agreed_to_texts: true,
  recent_jobs: 0,
  ...over,
});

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
});

describe("words and dates", () => {
  it("has a short name for every fence type", () => {
    expect(SKILL_OPTIONS.map((s) => s.slug)).toEqual(FENCE_TYPE_OPTIONS.map((s) => s.slug));
    expect(SKILL_OPTIONS.every((s) => s.label.length > 3 && s.label.length < 32)).toBe(true);
  });
  it("uses the same skills as the database draft", () => {
    for (const f of ["confirmed_fencers", "fencing_jobs_and_texts"]) {
      const sql = readFileSync(`supabase/migrations/_drafts/${f}.sql`, "utf8");
      for (const s of SKILL_OPTIONS) expect(sql, `${f} ${s.slug}`).toContain(`'${s.slug}'`);
    }
  });
  it("uses the date in Orange, not the server's", () => {
    expect(sydneyDate(new Date("2026-12-21T14:00:00Z"))).toBe("2026-12-22");
    expect(plainDate("2026-12-03")).toBe("3 December 2026");
  });
  it("is honest about availability", () => {
    expect(availabilityLine({ taking_work: true, booked_until: null }, TODAY).ok).toBe(true);
    expect(availabilityLine({ taking_work: true, booked_until: "2027-02-01" }, TODAY)).toEqual({ ok: false, text: "Booked up until 1 February 2027" });
    expect(availabilityLine({ taking_work: true, booked_until: "2026-12-01" }, TODAY).ok).toBe(true);
    expect(availabilityLine({ taking_work: false, booked_until: null }, TODAY).ok).toBe(false);
  });
});

describe("picking three fencers", () => {
  const job = { skill: "hinge_joint", postcode: "2800" };

  it("picks the nearest three, never more", () => {
    const cowra = fencer({ base_postcode: "2794" });
    const orange = fencer();
    const bathurst = fencer({ base_postcode: "2795" });
    const molong = fencer({ base_postcode: "2866" });
    const r = pickFencers(job, [cowra, bathurst, orange, molong], TODAY);
    expect(r.enough).toBe(true);
    expect(r.fits).toBe(4);
    expect(r.chosen.map((c) => c.fencer.listing_id)).toEqual([orange, molong, bathurst].map((f) => f.listing_id));
  });

  it("chooses nobody when only two fit", () => {
    expect(pickFencers(job, [fencer(), fencer()], TODAY)).toEqual({ enough: false, chosen: [], fits: 2 });
  });

  it.each([
    ["wrong skill", { skills: ["cattle_sheep_yards"] }],
    ["too far", { base_postcode: "2830", travel_km: 50 }],
    ["unknown base postcode", { base_postcode: "4870" }],
    ["not taking work", { taking_work: false }],
    ["booked up", { booked_until: "2027-01-10" }],
    ["no yes to texts, or said stop", { agreed_to_texts: false }],
    ["listing is down", { live: false }],
  ])("leaves out: %s", (_why, over) => {
    const out = fencer(over);
    const r = pickFencers(job, [fencer(), fencer(), fencer(), out], TODAY);
    expect(r.fits).toBe(3);
    expect(r.chosen.some((c) => c.fencer.listing_id === out.listing_id)).toBe(false);
  });

  it("not sure matches any skill", () => {
    const r = pickFencers({ skill: null, postcode: "2800" }, [fencer(), fencer({ skills: ["boundary_repairs"] }), fencer({ skills: ["electric_subdivision"] })], TODAY);
    expect(r.enough).toBe(true);
  });

  it("can't match a postcode we have no distance for", () => {
    expect(pickFencers({ skill: null, postcode: "4870" }, [fencer(), fencer(), fencer()], TODAY).enough).toBe(false);
  });

  it("shares the work between fencers who are about as close", () => {
    const busy = fencer({ recent_jobs: 5 });
    const quiet = [fencer({ recent_jobs: 0 }), fencer({ recent_jobs: 1 }), fencer({ recent_jobs: 1 })];
    const r = pickFencers(job, [busy, ...quiet], TODAY);
    expect(r.chosen.map((c) => c.fencer.listing_id)).toEqual(quiet.map((f) => f.listing_id));
  });
});

describe("ordering the cards", () => {
  const cards = [...SAMPLE_FENCERS] as FencerCard[];
  it("nearest first, booked-up ones last", () => {
    const r = orderCards(cards, "2800", TODAY, false);
    expect(r.cards.map((c) => c.suburb)).toEqual(["Orange", "Molong", "Bathurst", "Cowra"]);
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
